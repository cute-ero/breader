import { devices } from '@playwright/test';
import { chapterWords } from '../help/book.ts';
import { addBook, firstWord, lastRead, openBook } from '../help/reader.ts';
import { expect, test, type BrowserContext, type Page } from '../help/test.ts';
import { API } from '../stack/places.ts';
import { breakSound, hearVoice, pretendVoice, saidHere, wentOnAt, type Answer, type PretendVoice } from '../help/voice.ts';

/*
 * Immersive with a voice, on a phone, while things go wrong under it: each sentence is said once, in
 * the book's order, and it never stays stuck.
 */

const { userAgent, viewport, deviceScaleFactor, isMobile, hasTouch } = devices['iPhone 13'];
test.use({ userAgent, viewport, deviceScaleFactor, isMobile, hasTouch });
test.describe.configure({ mode: 'default', timeout: 150_000 });

/** The first chapter's sentences, by the word each starts with. */
const LINES = chapterWords(1).slice(1).flatMap((paragraph) => paragraph.match(/c\d+p\d+s\d+/g)!);

/** Safari's engine on a computer says it has a mouse whatever the page is told: here it's a phone, as asked. */
async function asPhone(context: BrowserContext) {
  await context.addInitScript(() => {
    const real = window.matchMedia.bind(window);
    window.matchMedia = (query: string) => real(query === '(hover: none) and (pointer: coarse)' ? 'all' : query);
  });
}

async function openImmersive(page: Page, layout: 'pages' | 'scroll' = 'pages') {
  await addBook(page);
  await openBook(page);
  const book = page.url().split('/').at(-1)!;
  await page.evaluate(([id, style]) => {
    localStorage.setItem('breader.reader.v1', JSON.stringify({ v: 6, style }));
    localStorage.setItem('breader.voice.v5', JSON.stringify({ mode: 'immersive', count: { normal: 1, immersive: 1 }, pace: 600 }));
    localStorage.setItem('breader.bookLang.v2', JSON.stringify({ [id]: 'en' }));
  }, [book, layout === 'pages' ? 'book' : 'modern']);
  await page.reload();
  await expect.poll(() => firstWord(page)).not.toBeNull();
}

/** Begins, from the top of the page. Safari asks before a voice is downloaded to the device. */
async function begin(page: Page) {
  await page.getByRole('button', { name: 'Begin', exact: true }).click();
  await page.getByRole('button', { name: 'From the top' }).click();
  const download = page.getByRole('dialog', { name: 'Voices and modes' }).getByRole('button', { name: /^Download/ });
  const going = page.locator('.rd.is-aloud');
  await expect(download.or(going)).toBeVisible();
  if (await download.isVisible()) await download.click();
}

/** Waits until all that was made ahead is said, and nothing more comes. */
async function quiet(page: Page, voice: PretendVoice) {
  let before = -1;
  await expect.poll(async () => {
    const now = (await voice.said(page)).length;
    const still = now === before;
    before = now;
    return still;
  }, { intervals: [3000], timeout: 40_000 }).toBe(true);
}

/** Presses play, or pause and then play, as a reader does who thinks it's stuck. */
async function playAgain(page: Page) {
  const pause = page.getByRole('button', { name: /^Pause/ });
  if (await pause.isVisible()) await pause.click({ force: true });
  await page.getByRole('button', { name: 'Continue', exact: true }).first().click({ force: true });
  const where = page.getByRole('group', { name: 'Where to begin' });
  if (await where.isVisible()) await where.getByRole('button', { name: 'Continue', exact: true }).click({ force: true });
}

/** The phone is locked, or unlocked again. */
const lock = (page: Page, locked: boolean) => page.evaluate((hidden) => {
  Object.defineProperty(document, 'hidden', { value: hidden, configurable: true });
  Object.defineProperty(document, 'visibilityState', { value: hidden ? 'hidden' : 'visible', configurable: true });
  document.dispatchEvent(new Event('visibilitychange'));
}, locked);

/** The page is about to be killed for want of memory: it gets no word of it. */
const killed = (page: Page) => page.evaluate(() => { window.addEventListener('pagehide', (e) => e.stopImmediatePropagation(), true); });

/** When the page that's open came, and the one before it was gone. */
const loadedAt = (page: Page) => page.evaluate(() => {
  const [came] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
  return performance.timeOrigin + came.responseEnd;
});

/** The book opens at this word, and goes nowhere else after. */
async function staysAt(page: Page, word: string | null) {
  await expect.poll(() => firstWord(page)).toBe(word);
  const seen = new Set<string | null>();
  for (let look = 0; look < 30; look++) {
    seen.add(await firstWord(page));
    await page.waitForTimeout(50);
  }
  expect([...seen]).toEqual([word]);
}

const lines = (said: string[]) => said.flatMap((words) => words.match(/c\d+p\d+s\d+/) ?? []);
/** Nothing twice, nothing missing, nothing out of order. */
const once = (said: string[]) => expect(lines(said)).toEqual(LINES.slice(0, lines(said).length));

test.describe('the server’s voice', () => {
  const TROUBLE: Answer[] = ['home away', 'engine off', 'gateway', 'no answer', 'slow'];
  for (const trouble of TROUBLE) {
    test(`goes on by itself after ${trouble}, each sentence said once`, async ({ page, context }) => {
      await asPhone(context);
      const voice = await pretendVoice(context);
      await openImmersive(page);
      await begin(page);
      await expect.poll(async () => lines(await voice.said(page)).length, { timeout: 30_000 }).toBeGreaterThan(5);
      voice.answers(trouble);
      // Longer than the sound made ahead lasts.
      await expect.poll(() => voice.troubled(), { timeout: 30_000 }).toBeGreaterThan(0);
      if (trouble === 'slow') await page.waitForTimeout(15_000);
      else await quiet(page, voice);
      once(await voice.said(page));
      voice.answers('ok');
      const before = lines(await voice.said(page)).length;
      await expect.poll(async () => lines(await voice.said(page)).length, { timeout: 60_000 }).toBeGreaterThan(before + 8);
      once(await voice.said(page));
    });
  }

  test('says nothing twice however often the reader presses play while it’s away', async ({ page, context }) => {
    await asPhone(context);
    const voice = await pretendVoice(context);
    await openImmersive(page);
    await begin(page);
    await expect.poll(async () => lines(await voice.said(page)).length, { timeout: 30_000 }).toBeGreaterThan(5);
    voice.answers('home away');
    await expect.poll(() => voice.troubled(), { timeout: 30_000 }).toBeGreaterThan(0);
    await quiet(page, voice);
    for (let press = 1; press <= 3; press++) {
      await playAgain(page);
      await page.waitForTimeout(2500);
    }
    once(await voice.said(page));
    voice.answers('ok');
    const before = lines(await voice.said(page)).length;
    await expect.poll(async () => lines(await voice.said(page)).length, { timeout: 60_000 }).toBeGreaterThan(before + 5);
    once(await voice.said(page));
  });

  test('goes on from where it was when the phone’s sound breaks off', async ({ page, context }) => {
    await asPhone(context);
    const voice = await pretendVoice(context, 3);
    await openImmersive(page);
    await begin(page);
    const brokeOff: number[] = [];
    for (const line of [1, 2, 3]) {
      await expect.poll(async () => lines(await voice.said(page)).length, { timeout: 30_000 }).toBeGreaterThan(line);
      await page.waitForTimeout(1000);
      brokeOff.push(await breakSound(page));
    }
    await expect.poll(async () => lines(await voice.said(page)).length, { timeout: 30_000 }).toBeGreaterThan(5);
    once(await voice.said(page));
    const wentOn = await wentOnAt(page);
    expect(wentOn).toHaveLength(3);
    for (const [i, at] of brokeOff.entries()) expect(wentOn[i]).toBeCloseTo(at, 0);
  });

  for (const then of ['pauses', 'closes the book'] as const) {
    test(`stays quiet, and asks no more, once the reader ${then} while it’s away`, async ({ page, context }) => {
      await asPhone(context);
      const voice = await pretendVoice(context);
      await openImmersive(page);
      await begin(page);
      await expect.poll(async () => lines(await voice.said(page)).length, { timeout: 30_000 }).toBeGreaterThan(5);
      voice.answers('home away');
      await expect.poll(() => voice.troubled(), { timeout: 30_000 }).toBeGreaterThan(0);
      await quiet(page, voice);
      if (then === 'pauses') await page.getByRole('button', { name: /^Pause/ }).click({ force: true });
      else await page.getByRole('button', { name: 'Back to library' }).click({ force: true });
      // An ask on its way, and the wait after it, end first: up to five seconds.
      await page.waitForTimeout(7000);
      const before = { said: await voice.said(page), asked: voice.troubled() };
      voice.answers('ok');
      await page.waitForTimeout(8000);
      expect({ said: await voice.said(page), asked: voice.troubled() }).toEqual(before);
    });
  }

  for (const layout of ['pages', 'scroll'] as const) {
    test(`says nothing twice as the phone is turned sideways and back, in ${layout}`, async ({ page, context }) => {
      await asPhone(context);
      const voice = await pretendVoice(context, 0.8);
      await openImmersive(page, layout);
      await begin(page);
      for (let turn = 1; turn <= 4; turn++) {
        await expect.poll(async () => lines(await voice.said(page)).length, { timeout: 30_000 }).toBeGreaterThan(turn * 4);
        await page.setViewportSize(turn % 2 ? { width: viewport.height, height: viewport.width } : viewport);
      }
      await expect.poll(async () => lines(await voice.said(page)).length, { timeout: 40_000 }).toBeGreaterThan(24);
      once(await voice.said(page));
    });
  }

  test('misses nothing when the phone is slow to turn a page', async ({ page, context }) => {
    await asPhone(context);
    // Its picture of the old page takes longer than a few words do.
    await context.addInitScript(() => {
      document.startViewTransition = ((update: () => void) => {
        const finished = new Promise<void>((done) => { setTimeout(() => { update(); done(); }, 900); });
        return { ready: finished, finished, updateCallbackDone: finished, skipTransition: () => {} };
      }) as unknown as typeof document.startViewTransition;
    });
    const voice = await pretendVoice(context, 2.5);
    await openImmersive(page);
    await begin(page);
    await expect.poll(async () => lines(await voice.said(page)).length, { timeout: 60_000 }).toBeGreaterThan(18);
    once(await voice.said(page));
  });

  for (const layout of ['pages', 'scroll'] as const) {
    test(`goes on from its sentence when the phone, locked, loads the page again pages later, in ${layout}`, async ({ page, context }) => {
      await asPhone(context);
      const voice = await pretendVoice(context);
      await openImmersive(page, layout);
      await begin(page);
      await expect.poll(async () => lines(await voice.said(page)).length, { timeout: 30_000 }).toBeGreaterThan(2);
      const top = await firstWord(page);
      await lock(page, true);
      // Pages on, by the voice alone: the page stays where it was.
      await expect.poll(async () => lines(await voice.said(page)).length, { timeout: 60_000 }).toBeGreaterThan(24);
      expect(await firstWord(page)).toBe(top);
      await killed(page);
      const [last] = lines(await voice.said(page)).slice(-1);
      await page.reload();
      await expect.poll(() => firstWord(page)).not.toBeNull();
      await page.getByRole('button', { name: 'Continue', exact: true }).click();
      // Read before the page went, not now: a place read since on another device still wins. It's saved in a moment.
      await page.waitForTimeout(1000);
      expect(await lastRead(page)).toBeLessThan(await loadedAt(page));
      await page.getByRole('group', { name: 'Where to begin' }).getByRole('button', { name: 'Continue', exact: true }).click();
      await expect.poll(async () => lines(await voice.said(page)).length).toBeGreaterThan(0);
      const [first] = lines(await voice.said(page));
      // Its place is noted each second, in which three as short as these are said; and one or two between the look and the reload.
      const missed = LINES.indexOf(first) - LINES.indexOf(last);
      expect(missed).toBeGreaterThanOrEqual(-3);
      expect(missed).toBeLessThanOrEqual(2);
    });
  }

  test('opens at the page turned to since, once the phone was unlocked', async ({ page, context }) => {
    await asPhone(context);
    const voice = await pretendVoice(context);
    await openImmersive(page);
    await begin(page);
    await expect.poll(async () => lines(await voice.said(page)).length, { timeout: 30_000 }).toBeGreaterThan(2);
    const top = await firstWord(page);
    await lock(page, true);
    await expect.poll(async () => lines(await voice.said(page)).length, { timeout: 60_000 }).toBeGreaterThan(24);
    // Paused as it's locked, and seen again: the page comes to the voice.
    await page.evaluate(() => document.querySelector<HTMLElement>('button[aria-label^="Pause"]')!.click());
    await page.waitForTimeout(500);
    await lock(page, false);
    await expect.poll(() => firstWord(page)).not.toBe(top);
    const there = await firstWord(page);
    await page.keyboard.press('Escape');
    await page.keyboard.press('PageUp');
    await expect.poll(() => firstWord(page)).not.toBe(there);
    const turned = await firstWord(page);
    await page.waitForTimeout(1000);
    await killed(page);
    await page.reload();
    await staysAt(page, turned);
  });

  test('opens at the page it was left at, though the sentence it stopped in began on the one before', async ({ page, context }) => {
    await asPhone(context);
    const voice = await pretendVoice(context);
    await openImmersive(page);
    await begin(page);
    await expect.poll(async () => lines(await voice.said(page)).length, { timeout: 30_000 }).toBeGreaterThan(2);
    await page.getByRole('button', { name: /^Pause/ }).click({ force: true });
    await page.keyboard.press('Escape');
    const top = await firstWord(page);
    await page.keyboard.press('PageDown');
    await expect.poll(() => firstWord(page)).not.toBe(top);
    const left = await firstWord(page);
    await page.waitForTimeout(1000);
    // Kept as the book closes, on a page the reader sees.
    await page.evaluate(() => {
      const stops = JSON.parse(localStorage.getItem('breader.stops.v1')!) as Record<string, { t: number }>;
      for (const stop of Object.values(stops)) stop.t = Date.now();
      localStorage.setItem('breader.stops.v1', JSON.stringify(stops));
    });
    await killed(page);
    await page.reload();
    await staysAt(page, left);
  });

  test('asks for no download when Begin is pressed before the server has said its voice is open', async ({ page, context }) => {
    await asPhone(context);
    const voice = await pretendVoice(context);
    await context.route(`${API}/v1/speech`, async (route) => {
      await new Promise((done) => { setTimeout(done, 2000); });
      await route.fallback();
    });
    await openImmersive(page);
    await page.getByRole('button', { name: 'Begin', exact: true }).click();
    await page.getByRole('button', { name: 'From the top' }).click();
    await expect.poll(async () => lines(await voice.said(page)).length).toBeGreaterThan(3);
    await expect(page.getByRole('dialog', { name: 'Voices and modes' })).toBeHidden();
    once(await voice.said(page));
  });

  test('goes on from its sentence when the phone loads the page again', async ({ page, context }) => {
    await asPhone(context);
    const voice = await pretendVoice(context, 1);
    await openImmersive(page);
    await begin(page);
    // Well down the first page, whose top is where it would start again.
    await expect.poll(async () => lines(await voice.said(page)).length, { timeout: 30_000 }).toBeGreaterThan(4);
    const [last] = lines(await voice.said(page)).slice(-1);
    await killed(page);
    await page.reload();
    await expect.poll(() => firstWord(page)).not.toBeNull();
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await page.getByRole('group', { name: 'Where to begin' }).getByRole('button', { name: 'Continue', exact: true }).click();
    await expect.poll(async () => lines(await voice.said(page)).length).toBeGreaterThan(0);
    const [first] = lines(await voice.said(page));
    // Its place is noted each second, so it may be in the one before or after by then: never the top of the page.
    expect(Math.abs(LINES.indexOf(first) - LINES.indexOf(last))).toBeLessThanOrEqual(1);
  });
});

test('Immersive’s light, with no voice, goes over nothing twice as the phone is turned sideways and back', async ({ page, context }) => {
  await asPhone(context);
  await context.addInitScript(() => {
    // A phone with no sound to play: Begin is the light alone.
    Object.assign(window, { Audio: undefined, lit: [] });
    const { lit } = window as unknown as { lit: string[] };
    setInterval(() => {
      const [range] = (CSS as unknown as { highlights: Map<string, Iterable<Range>> }).highlights.get('narrate') ?? [];
      const word = range?.toString().trim().split(' ')[0];
      if (word && word !== lit.at(-1)) lit.push(word);
    }, 50);
  });
  await openImmersive(page);
  await page.getByRole('button', { name: 'Begin', exact: true }).click();
  await page.getByRole('button', { name: 'From the top' }).click();
  const lit = () => page.evaluate(() => (window as unknown as { lit: string[] }).lit);
  for (let turn = 1; turn <= 4; turn++) {
    await expect.poll(async () => lines(await lit()).length, { timeout: 40_000 }).toBeGreaterThan(turn * 4);
    await page.setViewportSize(turn % 2 ? { width: viewport.height, height: viewport.width } : viewport);
  }
  await expect.poll(async () => lines(await lit()).length, { timeout: 60_000 }).toBeGreaterThan(22);
  once(await lit());
});

test('this phone’s own voice goes on after its engine dies, each sentence said once', async ({ page, context }) => {
  await asPhone(context);
  await hearVoice(context);
  await context.addInitScript(() => {
    const engines: Worker[] = [];
    Object.assign(window, { engines });
    const send = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function told(this: Worker, message: { type?: string }, ...rest: unknown[]) {
      if (message?.type === 'say' && !engines.includes(this)) engines.push(this);
      Reflect.apply(send, this, [message, ...rest]);
    };
  });
  await openImmersive(page);
  await begin(page);
  await expect.poll(async () => lines(await saidHere(page)).length, { timeout: 60_000 }).toBeGreaterThan(1);
  await page.evaluate(() => {
    const [engine] = (window as unknown as { engines: Worker[] }).engines;
    // Not ended first: Safari tells an ended worker's page nothing. The app ends it.
    engine.dispatchEvent(new ErrorEvent('error', { message: 'Out of memory.' }));
  });
  await expect.poll(async () => lines(await saidHere(page)).length, { timeout: 100_000 }).toBeGreaterThan(9);
  once(await saidHere(page));
  expect(await page.evaluate(() => (window as unknown as { engines: Worker[] }).engines.length)).toBeGreaterThan(1);
});

