import type { Browser, BrowserContextOptions } from '@playwright/test';
import pg from 'pg';
import { printOf, type AiFile } from '../../shared/src/ai.ts';
import { chapterWords } from '../help/book.ts';
import { openByKey } from '../help/key.ts';
import { addBook, addBooks, firstWord, later, settled, toLibrary, turned, withClock } from '../help/reader.ts';
import { expect, test, type Page } from '../help/test.ts';
import { DATABASE_URL } from '../stack/places.ts';

/*
 * Each person in a book keeps their colour: as the reader reads on and others say more, when it's opened
 * again, on another device, and in the next volume. So does a voice picked by hand, swapped or reshuffled.
 * The AI's marks go into the test's own database, and the real API answers from them.
 */

/** [chapter, paragraph, line]: a sentence of the test's book someone says. */
type Line = [number, number, number];
type Lines = Record<string, Line[]>;

const CHAPTERS = 2;
/** The voices the AI picked for them, in turn. */
const VOICES = ['everly', 'hadley', 'delia'];
/** A paragraph's four sentences. */
const all = (chapter: number, paragraph: number): Line[] => [1, 2, 3, 4].map((n) => [chapter, paragraph, n]);

/** Ann says most on the first page and Bob by the third; Cat says most in all, but only in chapter 2. */
const SAID: Lines = {
  Ann: [[1, 1, 1], [1, 1, 3], [1, 2, 1]],
  Bob: [[1, 2, 3], ...all(1, 5), ...all(1, 6), ...all(1, 7), ...all(1, 8)],
  Cat: [1, 2, 3, 4, 5, 6, 7, 8].flatMap((p) => all(2, p)),
};

/** The AI's file for the test's book, as the marker would write it. */
function aiFile(sha256: string, said: Lines): AiFile {
  const chapters = Array.from({ length: CHAPTERS }, (_, i) => chapterWords(i + 1));
  const spans: AiFile['voices']['spans'] = [];
  for (const [who, lines] of Object.values(said).entries()) {
    for (const [chapter, paragraph, n] of lines) {
      const words = chapters[chapter - 1][paragraph];
      const start = words.indexOf(`c${chapter}p${paragraph}s${n} `);
      spans.push([chapter - 1, paragraph, start, words.indexOf('.', start) + 1, 'F', who, 0]);
    }
  }
  spans.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
  return {
    v: 1,
    sha256,
    title: 'The Slow River',
    author: 'A Writer',
    format: 'EPUB',
    words: 1000,
    made: '2026-12-30T00:00:00.000Z',
    by: 'marks by a test; notes by a test',
    sections: chapters.map((words) => printOf(words)),
    revisit: { people: [], places: [], terms: [] },
    voices: { cast: Object.keys(said).map((name, i) => ({ id: name.toLowerCase(), name, g: 'F' as const, voice: { phonon: VOICES[i] } })), narration: [[0, 0, -1, -1]], spans },
  };
}

/** Switches the AI on for a book, and marks its file: which one it is, by the library's newest ask. */
async function mark(page: Page, title: string, said: Lines) {
  const asked = page.waitForResponse(/\/v1\/books\/[^/]+\/ai$/);
  await page.getByRole('button', { name: new RegExp(`^Edit ${title}`) }).click();
  await page.getByRole('switch', { name: 'Let an AI read along' }).click();
  const id = decodeURIComponent(new URL((await asked).url()).pathname.split('/')[3]);
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  const db = new pg.Client({ connectionString: DATABASE_URL });
  await db.connect();
  try {
    let sha256 = '';
    await expect.poll(async () => {
      const { rows } = await db.query<{ sha256: string }>(
        `SELECT b.sha256 FROM library_items i JOIN blobs b ON b.id = i.file_id AND b.status = 'ready' WHERE i.book_id = $1 AND i.ai`,
        [id],
      );
      sha256 = rows[0]?.sha256 ?? '';
      return sha256;
    }).not.toBe('');
    const file = aiFile(sha256, said);
    // Chrome and Safari read the same file, and so do the tests that add the same book: they mark it the same.
    await db.query('INSERT INTO ai_notes (sha256, data, made, by) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING', [sha256, JSON.stringify(file), file.made, file.by]);
  } finally {
    await db.end();
  }
  return id;
}

/** Character voices picked on this device before, and the language the test's server can't tell. */
async function withCharacters(page: Page, books: string[]) {
  await page.evaluate((ids) => {
    localStorage.setItem('breader.voice.v5', JSON.stringify({ mode: 'normal', count: { normal: 2, immersive: 2 } }));
    localStorage.setItem('breader.cast.v3', JSON.stringify({ on: true }));
    localStorage.setItem('breader.bookLang.v2', JSON.stringify(Object.fromEntries(ids.map((id) => [id, 'en']))));
  }, books);
}

const sheet = (page: Page) => page.getByRole('dialog', { name: 'Voices and modes' });
const faces = (page: Page) => sheet(page).locator('.cs-face-b');

async function open(page: Page, title: string) {
  // The book closed before is on its way back into its card for a moment.
  await expect(page.locator('.rd')).toHaveCount(0);
  await page.getByRole('button', { name: new RegExp(`^${title}, `) }).click();
  await expect.poll(() => firstWord(page)).not.toBeNull();
  await settled(page);
}

/** Who's in the voices' sheet, the most to say first, each in their colour. */
async function cast(page: Page, names: string[]): Promise<Record<string, string>> {
  await page.getByRole('button', { name: /^Voices and modes/ }).click();
  await expect(faces(page).locator('.cs-face-n')).toHaveText(names);
  const colours = await faces(page).locator('.cs-face').evaluateAll((all) => all.map((face) => (face as HTMLElement).style.getPropertyValue('--k')));
  await page.keyboard.press('Escape');
  await expect(sheet(page)).toBeHidden();
  return Object.fromEntries(names.map((name, i) => [name, colours[i]]));
}

/** Who reads each of them, by the voices' sheet, after `change` is made in it. */
async function voices(page: Page, names: string[], change = async () => {}): Promise<Record<string, string>> {
  await page.getByRole('button', { name: /^Voices and modes/ }).click();
  await expect(faces(page).locator('.cs-face-n')).toHaveText(names);
  await change();
  const all = await faces(page).locator('.cs-face-v').allTextContents();
  await page.keyboard.press('Escape');
  await expect(sheet(page)).toBeHidden();
  return Object.fromEntries(names.map((name, i) => [name, all[i]]));
}

/** Puts books in a series by hand, from their cards. */
async function inSeries(page: Page, titles: string[], series: string) {
  for (const title of titles) {
    await page.getByRole('button', { name: new RegExp(`^Edit ${title}`) }).click();
    await page.getByLabel('Series', { exact: true }).fill(series);
    await page.keyboard.press('Tab');
    await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
    await expect(page.getByRole('dialog')).toBeHidden();
  }
}

async function readPages(page: Page, pages: number) {
  for (let i = 0; i < pages; i += 1) {
    await later(page, 60);
    await turned(page, () => page.keyboard.press('ArrowRight'));
  }
}

/** Picks a colour by hand for someone, in the voices' sheet. */
async function lightInMoss(page: Page, name: string) {
  await page.getByRole('button', { name: /^Voices and modes/ }).click();
  await faces(page).filter({ hasText: name }).click();
  await sheet(page).getByRole('button', { name: `Light ${name} in Moss` }).click();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(sheet(page)).toBeHidden();
}

/** The library `page` shows, opened by its key in a browser of its own. */
async function onAnotherDevice(page: Page, browser: Browser, options: BrowserContextOptions, books: string[]) {
  await page.getByRole('button', { name: /^Settings/ }).click();
  await page.getByRole('button', { name: 'Library key' }).click();
  const dialog = page.getByRole('dialog', { name: 'Library key' });
  const key = (await dialog.textContent())!.match(/BRDR(-[0-9A-Z]{4}){5}/)![0];
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  const other = await browser.newContext({ ...options, serviceWorkers: 'block', baseURL: test.info().project.use.baseURL });
  const there = await other.newPage();
  await openByKey(there, key);
  await withCharacters(there, books);
  await there.reload();
  return there;
}

test('everyone keeps their colour as others say more, in the book opened again and on another device', async ({ page, browser, contextOptions }) => {
  await withClock(page);
  await addBook(page, { chapters: CHAPTERS });
  const book = await mark(page, 'The Slow River', SAID);
  await withCharacters(page, [book]);
  await page.reload();
  await open(page, 'The Slow River');
  await readPages(page, 1);
  // Cat, who says most, is still to come: her colour is kept for her.
  const given = { Ann: 'var(--bc-plum)', Bob: 'var(--bc-teal)' };
  expect(await cast(page, ['Ann', 'Bob'])).toEqual(given);

  await readPages(page, 2);
  expect(await cast(page, ['Bob', 'Ann'])).toEqual(given);
  await toLibrary(page);
  await page.reload();
  await open(page, 'The Slow River');
  expect(await cast(page, ['Bob', 'Ann'])).toEqual(given);

  await lightInMoss(page, 'Ann');
  const picked = { Ann: 'var(--bc-moss)', Bob: 'var(--bc-teal)' };
  expect(await cast(page, ['Bob', 'Ann'])).toEqual(picked);
  await toLibrary(page);

  const there = await onAnotherDevice(page, browser, contextOptions, [book]);
  await open(there, 'The Slow River');
  expect(await cast(there, ['Bob', 'Ann'])).toEqual(picked);
  await there.context().close();
});

const VOLUME_1 = { Ann: all(1, 1), Bob: [[1, 2, 1]] } satisfies Lines;
const VOLUME_2 = { Dan: all(1, 1), Bob: [[1, 2, 1], [1, 2, 2]], Ann: [[1, 2, 4]] } satisfies Lines;

/** Adds two volumes with their marks, the first one open and its first page read. */
async function volumes(page: Page, [first, second]: string[]) {
  await withClock(page);
  await addBooks(page, [first, second]);
  const books = [await mark(page, first, VOLUME_1), await mark(page, second, VOLUME_2)];
  await withCharacters(page, books);
  await page.reload();
  await open(page, first);
  await readPages(page, 1);
  expect(await cast(page, ['Ann', 'Bob'])).toEqual({ Ann: 'var(--bc-ochre)', Bob: 'var(--bc-teal)' });
  return books;
}

test('everyone keeps their colour in the next volume, whoever says most there', async ({ page }) => {
  const titles = ['The Slow River Vol. 1', 'The Slow River Vol. 2'];
  await volumes(page, titles);
  await toLibrary(page);
  await open(page, titles[1]);
  await readPages(page, 1);
  expect(await cast(page, ['Dan', 'Bob', 'Ann'])).toEqual({ Dan: 'var(--bc-plum)', Bob: 'var(--bc-teal)', Ann: 'var(--bc-ochre)' });
});

test('everyone keeps their colour in the next volume, picked by hand too, though the first was read before they were a series', async ({ page, browser, contextOptions }) => {
  test.setTimeout(60_000);
  const titles = ['Dawn on the Water', 'Dusk on the Water'];
  const books = await volumes(page, titles);
  await lightInMoss(page, 'Bob');
  await toLibrary(page);
  await inSeries(page, titles, 'On the Water');
  const colours = { Ann: 'var(--bc-ochre)', Bob: 'var(--bc-moss)' };
  await open(page, titles[1]);
  await readPages(page, 1);
  expect(await cast(page, ['Dan', 'Bob', 'Ann'])).toEqual({ ...colours, Dan: 'var(--bc-plum)' });
  await toLibrary(page);
  await open(page, titles[0]);
  expect(await cast(page, ['Ann', 'Bob'])).toEqual(colours);
  await toLibrary(page);

  const there = await onAnotherDevice(page, browser, contextOptions, books);
  await open(there, titles[1]);
  expect(await cast(there, ['Dan', 'Bob', 'Ann'])).toEqual({ ...colours, Dan: 'var(--bc-plum)' });
  await there.context().close();
});

test('voices picked, swapped and reshuffled stay through the series and on another device, till the AI’s picks are back', async ({ page, browser, contextOptions }) => {
  test.setTimeout(120_000);
  const titles = ['Dawn on the Water', 'Dusk on the Water'];
  const books = await volumes(page, titles);
  const first = ['Ann', 'Bob'];
  const second = ['Dan', 'Bob', 'Ann'];
  const ai1 = { Ann: 'Everly', Bob: 'Hadley' };
  const ai2 = { Dan: 'Everly', Bob: 'Hadley', Ann: 'Delia' };
  const reshuffle = () => sheet(page).getByRole('button', { name: 'Reshuffle the voices' });
  const back = (on: Page) => sheet(on).getByRole('button', { name: 'Back to the AI’s picks' });

  expect(await voices(page, first)).toEqual(ai1);
  const shuffled = await voices(page, first, () => reshuffle().click());
  expect(shuffled).not.toEqual(ai1);
  const picked = await voices(page, first, async () => {
    await faces(page).filter({ hasText: 'Ann' }).click();
    await sheet(page).getByRole('button', { name: 'Read Ann in Delia', exact: true }).click();
    await sheet(page).getByRole('button', { name: `Swap voices with Bob, read by ${shuffled.Bob}` }).click();
    await page.keyboard.press('Escape');
  });
  expect(picked).toEqual({ Ann: shuffled.Bob, Bob: 'Delia' });
  await toLibrary(page);

  // Dan is only in the second volume, so he keeps the AI's voice.
  await inSeries(page, titles, 'On the Water');
  await open(page, titles[1]);
  await readPages(page, 1);
  expect(await voices(page, second)).toEqual({ ...picked, Dan: 'Everly' });
  await toLibrary(page);
  await open(page, titles[0]);
  expect(await voices(page, first)).toEqual(picked);
  await toLibrary(page);

  const there = await onAnotherDevice(page, browser, contextOptions, books);
  await open(there, titles[1]);
  expect(await voices(there, second)).toEqual({ ...picked, Dan: 'Everly' });
  expect(await voices(there, second, () => back(there).click())).toEqual(ai2);
  await toLibrary(there);
  await open(there, titles[0]);
  expect(await voices(there, first, () => expect(back(there)).toBeHidden())).toEqual(ai1);

  // The first device has them back too, in both volumes, and a new start brings nothing old again.
  for (const reload of [false, true]) {
    if (reload) await page.reload();
    await open(page, titles[0]);
    await expect.poll(() => voices(page, first)).toEqual(ai1);
    await toLibrary(page);
    await open(page, titles[1]);
    expect(await voices(page, second)).toEqual(ai2);
    await toLibrary(page);
  }
  await there.context().close();
});

test('a line read aloud is lit in its speaker’s colour, with the voices’ sheet never opened', async ({ page }) => {
  // The voice itself runs here.
  test.setTimeout(90_000);
  await addBook(page, { chapters: CHAPTERS });
  const book = await mark(page, 'The Slow River', SAID);
  await withCharacters(page, [book]);
  await page.reload();
  await open(page, 'The Slow River');
  await page.getByRole('button', { name: 'Read aloud' }).click();
  // Safari doesn't say what connection it's on, so there the voice's download is asked about.
  const download = page.getByRole('button', { name: /^Download .* and read$/ });
  await expect(download.or(page.getByRole('button', { name: 'Pause the voice' }))).toBeVisible();
  if (await download.isVisible()) await download.click();
  const lit = () => page.evaluate(() => {
    const { highlights } = CSS as unknown as { highlights: Map<string, Set<Range>> };
    return [...highlights].filter(([, ranges]) => ranges.size > 0).map(([name]) => name);
  });
  await expect.poll(lit, { timeout: 60_000 }).toContain('narrate-plum');
});
