import { readOf as readOnList } from '../../frontend/src/features/lists/place.ts';
import { PLACE_PER, placeKey } from '../../shared/src/manga.ts';
import { expect, test, type Page } from '../help/test.ts';
import { openByKey } from '../help/key.ts';
import { libraryWith, makeSeries, makeSourceSeries, pretendManga, pretendPanels, readOf, statusOf, type Series } from '../help/manga.ts';
import { later, withClock } from '../help/reader.ts';

/*
 * A series read at a reader's own pace is as many chapters read on their lists as they'd say
 * themselves: what the server counts from the mark (trackers/run.ts), whatever the series' chapters.
 */

// Too narrow for two pages side by side: each turn is a page.
test.use({ viewport: { width: 640, height: 760 } });

const TITLE = 'Far Series';
/** How long a reader stays on a page, in seconds. */
const A_PAGE = 5;

async function openLibrary(page: Page, key: string) {
  await withClock(page);
  await openByKey(page, key);
  await page.getByRole('radio', { name: 'Manga' }).click();
}
const openCard = (page: Page) => page.getByRole('button', { name: new RegExp(`^${TITLE}, `) }).click();

/** Picks a chapter from the series' own page. */
async function pickChapter(page: Page, s: Series, n: number) {
  await page.goto(`/#/manga/${encodeURIComponent(s.id)}`);
  await page.getByRole('main', { name: TITLE }).getByRole('button', { name: new RegExp(`^Ch\\. ${n}\\b`) }).click();
  await expect(page.getByRole('button', { name: new RegExp(`^Contents\\. Ch\\. ${n}\\b`) })).toBeVisible();
}

async function pickLayout(page: Page, name: string) {
  await page.getByRole('button', { name: 'Appearance' }).click();
  await page.getByRole('radio', { name, exact: true }).click();
  await page.keyboard.press('Escape');
}

/** What's on the screen: the page's picture, and the part of it shown. Null while it's on its way. */
const shown = (page: Page) => page.evaluate(() => {
  const img = document.querySelector<HTMLImageElement>('.mg-panels > img, .mg-spread img');
  if (!img) return null;
  return img.src + img.style.clipPath;
});

/** Reads this many pages (or panels) and turns to the one after, `seconds` on each. */
async function read(page: Page, count: number, seconds = A_PAGE) {
  for (let i = 0; i < count; i += 1) {
    await expect.poll(() => shown(page), { intervals: [20] }).not.toBeNull();
    const before = await shown(page);
    await later(page, seconds);
    await page.keyboard.press('ArrowRight');
    await expect.poll(async () => {
      const now = await shown(page);
      return now !== null && now !== before;
    }, { intervals: [20] }).toBe(true);
  }
}

/** Reads a chapter of this many pages to its last, and closes it there. */
async function finish(page: Page, pages: number, seconds = A_PAGE) {
  await read(page, pages - 1, seconds);
  await later(page, seconds);
  await page.goBack();
  await expect(page.getByRole('button', { name: /^Contents\./ })).toBeHidden();
}

/** The chapter it's open at, and the chapters read, as the server tells the lists. */
const expectRead = (page: Page, bookId: string, at: number | null, told: number) =>
  expect.poll(() => readOf(page, bookId), { timeout: 8000 }).toMatchObject({ at, told });

test('chapters 1 to 10 read one after another in Panels all count, the first far longer than the rest', async ({ page, context }) => {
  test.setTimeout(90_000);
  const pages = [60, 19, 17, 21, 18, 20, 17, 19, 21, 18];
  const series = makeSourceSeries(TITLE, [...pages, 19, 20]);
  await pretendManga(context, series);
  const { key, bookId } = await libraryWith(page, series);
  await openLibrary(page, key);
  await openCard(page);
  await pickLayout(page, 'Panels');
  for (const count of pages.slice(0, 9)) await read(page, count, 3.5);
  await finish(page, pages[9], 3.5);
  await expectRead(page, bookId, 10, 10);
});

test('short chapters after a long one count in Pages', async ({ page, context }) => {
  const series = makeSourceSeries(TITLE, [20, 4, 3, 4, 3, 10]);
  await pretendManga(context, series);
  const { key, bookId } = await libraryWith(page, series);
  await openLibrary(page, key);
  await openCard(page);
  await pickLayout(page, 'Pages');
  await read(page, 20 + 4 + 3 + 4 + 3);
  await expectRead(page, bookId, 6, 5);
});

test('a page read a panel at a time counts as it’s left', async ({ page, context }) => {
  const series = makeSeries(TITLE, 3, 4);
  await pretendManga(context, series);
  await pretendPanels(context, 3);
  const { key, bookId } = await libraryWith(page, series);
  await openLibrary(page, key);
  await openCard(page);
  await pickLayout(page, 'Panels');
  await read(page, 4 * 3, 2);
  await expectRead(page, bookId, 2, 1);
});

test('a chapter read to its last page counts with no page turned after it', async ({ page, context }) => {
  const series = makeSeries(TITLE, 3, 8);
  await pretendManga(context, series);
  const { key, bookId } = await libraryWith(page, series);
  await openLibrary(page, key);
  await openCard(page);
  await pickLayout(page, 'Panels');
  await finish(page, 8);
  await expectRead(page, bookId, 1, 1);
});

for (const { name, series } of [
  { name: 'as long as the rest', series: () => makeSeries(TITLE, 12, 8) },
  { name: 'of a source, shorter than the rest', series: () => makeSourceSeries(TITLE, [8, 20, 20, 20, 20, 20, 20, 20, 20, 5, 20]) },
]) {
  test(`chapter 1 read, then chapter 10 picked and read, is 10: one ${name}`, async ({ page, context }) => {
    const made = series();
    await pretendManga(context, made);
    const { key, bookId } = await libraryWith(page, made);
    await openLibrary(page, key);
    await pickChapter(page, made, 1);
    await pickLayout(page, 'Panels');
    await finish(page, 8);
    await pickChapter(page, made, 10);
    await finish(page, made.chapters[9].pages);
    await expectRead(page, bookId, 10, 10);
  });
}

test('a chapter further on only looked at doesn’t count', async ({ page, context }) => {
  const series = makeSeries(TITLE, 12, 8);
  await pretendManga(context, series);
  const { key, bookId } = await libraryWith(page, series);
  await openLibrary(page, key);
  await pickChapter(page, series, 1);
  await pickLayout(page, 'Panels');
  await finish(page, 8);
  await pickChapter(page, series, 10);
  await read(page, 2);
  await page.goBack();
  await expectRead(page, bookId, 10, 1);
});

test('chapters count on through those opened as it’s read, and from another copy once its own is down', async ({ page, context }) => {
  const pages = Array.from({ length: 12 }, () => 3);
  const first = makeSourceSeries(TITLE, pages, 'First Site');
  const next = makeSourceSeries(TITLE, pages, 'Next Site');
  await pretendManga(context, first, next);
  const { key, bookId } = await libraryWith(page, first, `${first.id}|${next.id}`);
  await openLibrary(page, key);
  await openCard(page);
  await pickLayout(page, 'Panels');
  await read(page, 4 * 3);
  first.up = false;
  await read(page, 7 * 3);
  await expectRead(page, bookId, 12, 11);
});

test('an extra counts the chapters before it', async ({ page, context }) => {
  const series = makeSourceSeries(TITLE, [4, 4, 4, 4, 4]);
  series.chapters[2].number = '2.5';
  series.chapters[3].number = '3';
  series.chapters[4].number = null;
  series.chapters[4].title = 'Beach Day';
  await pretendManga(context, series);
  const { key, bookId } = await libraryWith(page, series);
  await openLibrary(page, key);
  await openCard(page);
  await pickLayout(page, 'Panels');
  await read(page, 9);
  await expectRead(page, bookId, 2.5, 2);
  await read(page, 8);
  await expectRead(page, bookId, null, 3);
});

test('a series brought in from a list counts on from it', async ({ page, context }) => {
  const series = makeSourceSeries(TITLE, [8, 8, 8, 8, 8, 8]);
  await pretendManga(context, series);
  const listed = readOnList({ status: 'reading', chapters: 3, of: null, at: null }, Date.now())!;
  const { key, bookId } = await libraryWith(page, series, undefined, listed);
  await openLibrary(page, key);
  await openCard(page);
  await pickLayout(page, 'Panels');
  await read(page, 8);
  await expectRead(page, bookId, 5, 4);
});

/** The start of a chapter, as a place. */
const startOf = (n: number) => ({ section: 0, block: (placeKey(n) + 1) * PLACE_PER, offset: 0 });
for (const { name, mark } of [
  { name: 'far behind', mark: { pos: startOf(1), progress: 0, line: '' } },
  { name: 'never made', mark: undefined },
]) {
  test(`a series open at chapter 5 with its mark ${name} catches up as it’s read`, async ({ page, context }) => {
    const series = makeSourceSeries(TITLE, [8, 8, 8, 8, 8, 8]);
    await pretendManga(context, series);
    const was = { pos: startOf(5), progress: 4 / 6, line: 'Ch. 5', lastOpened: Date.now() - 60_000, mark };
    const { key, bookId } = await libraryWith(page, series, undefined, was);
    await openLibrary(page, key);
    await openCard(page);
    // Its offer to go back to the mark, over the controls.
    if (mark) await page.getByRole('button', { name: 'Close', exact: true }).click();
    await pickLayout(page, 'Panels');
    await finish(page, 8);
    await expectRead(page, bookId, 5, 5);
  });
}

// Its lists are told every chapter there is (server/test/trackers.test.ts): the app keeps the place it was read to, for taking it back.
test('a series marked finished partway is completed, at the chapter it was read to', async ({ page, context }) => {
  const series = makeSourceSeries(TITLE, [8, 8, 8, 8, 8, 8]);
  await pretendManga(context, series);
  const { key, bookId } = await libraryWith(page, series);
  await openLibrary(page, key);
  await openCard(page);
  await pickLayout(page, 'Panels');
  await read(page, 2 * 8 + 1);
  await page.goBack();
  await expectRead(page, bookId, 3, 2);
  await page.getByRole('button', { name: `Edit ${TITLE}` }).first().click();
  await page.getByRole('button', { name: 'Mark as finished' }).click();
  await expect.poll(() => statusOf(page, bookId)).toBe('completed');
  const { told, finished } = await readOf(page, bookId);
  expect({ told, finished }).toEqual({ told: 3, finished: true });
});
