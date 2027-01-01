import type { BrowserContext, Page } from '@playwright/test';
import { expect, test } from '../help/test.ts';
import { openByKey } from '../help/key.ts';
import { HEADERS, libraryWith, makeSeries, pretendManga } from '../help/manga.ts';
import { picture } from '../help/picture.ts';
import { API, OUT, WEB } from '../stack/places.ts';

/*
 * A site that stops sending a series' pages, on a phone: the app opens, reads on and looks elsewhere by
 * itself, and when no site sends a chapter, Next copy goes round them all till one does.
 */

const TITLE = 'Shining Land';
const NAMES = { keys: ['shiningland'], stems: [], people: [], edition: null };
const CHAPTERS = [1, 2, 3, 4, 5, 6];
const LONG = 'The Kingdom of Winter Light and Spring by the Lake';

interface Site {
  id: string;
  name: string;
  width: number;
  /** It sends pages and says how many a chapter has. */
  up: boolean;
  /** A search finds the series there. */
  listed: boolean;
}

const makeSites = (): Site[] => [
  { id: 'sw:1:one', name: 'Best Site', width: 1600, up: true, listed: true },
  { id: 'sw:2:two', name: 'Next Site', width: 1200, up: true, listed: true },
  { id: 'sw:3:three', name: 'Last Site', width: 800, up: true, listed: true },
];

const cardOf = (s: Site) => ({ id: s.id, title: TITLE, cover: null, status: 'ongoing', adult: false, side: false, kind: 'manga', readIn: 'en' });

/** The sites' answers, as they are at each ask; gives the chapters' addresses asked for, in turn. */
async function pretend(context: BrowserContext, sites: Site[]): Promise<string[]> {
  const asked: string[] = [];
  await pretendManga(context, makeSeries(TITLE, 1, 1));
  await context.route((url) => url.origin === API && url.pathname === '/v1/extensions', (r) => r.fulfill({
    headers: HEADERS, json: { core: [], off: [], approved: [], mine: [], asked: [], askedLangs: [] },
  }));
  await context.route((url) => url.origin === API && /^\/v1\/manga\/(search$|source\/)/.test(url.pathname), async (r) => {
    const path = decodeURIComponent(new URL(r.request().url()).pathname).replace('/v1/manga/', '');
    const say = (json: unknown) => r.fulfill({ headers: HEADERS, json });
    if (path === 'search') {
      const items = sites.filter((s) => s.listed).map((s) => ({ kind: 'source', source: s.name, card: cardOf(s), ...NAMES }));
      return say({ items, next: null });
    }
    const site = sites.find((s) => path.includes(s.id));
    if (!site) return r.fulfill({ status: 404, headers: HEADERS, json: { code: 'manga_not_found', message: 'Not here.' } });
    if (path.startsWith('source/chapter/')) {
      asked.push(path);
      if (!site.up) return r.fulfill({ status: 503, headers: HEADERS, json: { code: 'manga_source_down', message: 'That source isn’t answering just now.' } });
      const page = /\/(\d+)$/.exec(path);
      if (page) return r.fulfill({ headers: HEADERS, contentType: 'image/png', body: picture(400, 600, Number(page[1])) });
      return say({ pages: 3 });
    }
    if (path.endsWith('/places')) return say({ saved: null });
    if (path.endsWith('/chapters')) {
      return say({ lang: 'en', chapters: CHAPTERS.map((n) => ({ id: `${site.id}:c${n}`, chapter: String(n), volume: null, title: LONG, pages: 3, external: null, groups: [], at: n })) });
    }
    if (path.endsWith('/copies')) return say({ chapters: CHAPTERS.length, copies: [{ group: null, chapters: CHAPTERS.length, width: site.width, height: 2000 }] });
    return say({ ...cardOf(site), source: site.name, authors: [], description: '', genres: [], link: null });
  });
  return asked;
}

test.use({ viewport: { width: 390, height: 844 } });

/** A library with the series in it, read from these sites, open on this phone at the series' page. */
async function atSeries(page: Page, from: Site[]) {
  const { key, bookId } = await libraryWith(page, makeSeries(TITLE, 1, 1), from.map((s) => s.id).join('|'));
  await openByKey(page, key);
  await page.goto(`/#/manga/${encodeURIComponent(from[0].id)}`);
  await expect(seriesPage(page)).toBeVisible();
  await expect(rows(page)).toHaveCount(CHAPTERS.length);
  return bookId;
}
const seriesPage = (page: Page) => page.getByRole('main', { name: TITLE });
const rows = (page: Page) => seriesPage(page).locator('.mds-ch');
const settled = (page: Page) => expect(seriesPage(page).getByText('Finding copies…')).toHaveCount(0);
const openChapter = (page: Page, n: number) => seriesPage(page).getByRole('button', { name: new RegExp(`Ch\\. ${n}\\b`) }).first().click();
/** The reader, open at a chapter with one of its pages in. */
async function reading(page: Page, n: number) {
  await expect(page.getByRole('button', { name: new RegExp(`^Contents\\. Ch\\. ${n}\\b`) })).toBeVisible({ timeout: 15_000 });
  await expect.poll(() => page.locator('main img[alt^="Page "]').first().evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
}
const nextCopy = (page: Page) => page.getByRole('button', { name: 'Next copy' });

test('a chapter its site won’t send opens from the next one by itself', async ({ page, context }) => {
  const sites = makeSites();
  sites[0].up = false;
  await pretend(context, sites);
  await atSeries(page, sites);
  await settled(page);
  await openChapter(page, 4);
  await reading(page, 4);
  await expect(nextCopy(page)).toHaveCount(0);
});

test('Next copy goes round every site till one sends the chapter, with no more taps', async ({ page, context }) => {
  const sites = makeSites();
  for (const s of sites) s.up = false;
  const asked = await pretend(context, sites);
  await atSeries(page, sites);
  await settled(page);
  await openChapter(page, 4);
  await expect(page.getByText('No site is sending this chapter just now.')).toBeVisible();
  for (const s of sites) expect(asked.some((a) => a.includes(`${s.id}:c4`))).toBe(true);

  asked.length = 0;
  await nextCopy(page).click();
  // Each is asked again, at once, in the reader it opened.
  await expect.poll(() => sites.filter((s) => asked.some((a) => a.includes(`${s.id}:c4`))).length).toBe(3);
  await expect(seriesPage(page)).toBeHidden();
  sites[2].up = true;
  await reading(page, 4);
  // The note saying none did goes with it.
  await expect(nextCopy(page)).toHaveCount(0);
  await page.goBack();
  await expect(seriesPage(page)).toBeVisible();
});

test('pressed again while it’s still trying, Next copy tries them at once', async ({ page, context }) => {
  const sites = makeSites();
  for (const s of sites) s.up = false;
  const asked = await pretend(context, sites);
  await atSeries(page, sites);
  await settled(page);
  await openChapter(page, 2);
  for (let i = 0; i < 3; i++) {
    await expect(nextCopy(page)).toHaveCount(1);
    asked.length = 0;
    await nextCopy(page).click();
    // Sooner than it would by itself, which is 2 seconds after the last.
    await expect.poll(() => asked.length, { timeout: 1500 }).toBeGreaterThanOrEqual(sites.length);
  }
  // Nothing more to press once one is back.
  sites[1].up = true;
  await reading(page, 2);
});

test('a series whose only site is down is found elsewhere as it opens', async ({ page, context }) => {
  const sites = makeSites();
  for (const s of sites) s.listed = false;
  await pretend(context, sites);
  await atSeries(page, [sites[0]]);
  await settled(page);
  sites[0].up = false;
  sites[1].listed = true;
  await openChapter(page, 4);
  await reading(page, 4);
  await expect(page.getByText('Best Site isn’t responding, switched to Next Site')).toBeVisible();
});

/** Where a series is read from, as the library the page has open is kept on the server. */
async function urlOf(page: Page, bookId: string): Promise<string | undefined> {
  const pulled = await page.context().request.get(`${API}/v1/sync/pull?since=0`, { headers: { origin: WEB } });
  const { books } = await pulled.json() as { books: Array<{ id: string; url?: string }> };
  return books.find((b) => b.id === bookId)?.url;
}

test('a copy found elsewhere is kept in the library, and the next chapter opens from it too', async ({ page, context }) => {
  // As many copies as a series' page gives it, so the two found need room made for them.
  const known = Array.from({ length: 7 }, (_, n): Site => ({ id: `sw:${n + 1}:known`, name: `Site ${n + 1}`, width: 900, up: true, listed: true }));
  const found: Site = { id: 'sw:9:found', name: 'Found Site', width: 800, up: true, listed: false };
  const alsoFound: Site = { id: 'sw:10:also', name: 'Also Found', width: 700, up: true, listed: false };
  await pretend(context, [...known, found, alsoFound]);
  const bookId = await atSeries(page, known);
  await settled(page);
  for (const s of known) {
    s.up = false;
    s.listed = false;
  }
  found.listed = true;
  alsoFound.listed = true;
  await openChapter(page, 4);
  await reading(page, 4);
  await expect.poll(() => urlOf(page, bookId), { timeout: 15_000 }).toContain(found.id);
  await page.goBack();
  await openChapter(page, 5);
  await reading(page, 5);
});

test('a series whose only site stops as it’s read goes on from one found elsewhere, in place', async ({ page, context }) => {
  const sites = makeSites();
  for (const s of sites) s.listed = false;
  const asked = await pretend(context, sites);
  await atSeries(page, [sites[0]]);
  await settled(page);
  await openChapter(page, 1);
  await reading(page, 1);
  sites[0].up = false;
  sites[1].listed = true;
  await page.mouse.move(200, 400);
  await expect(async () => {
    await page.mouse.wheel(0, 900);
    await expect(page.getByText('Best Site isn’t responding, switched to Next Site')).toBeVisible({ timeout: 300 });
  }).toPass({ timeout: 15_000 });
  await expect.poll(() => asked.some((a) => a.includes(sites[1].id) && /\/\d+$/.test(a))).toBe(true);
  await expect(seriesPage(page)).toBeHidden();
});

test('a chapter on its way shows its ring round the stop square, and titles whole', async ({ page, context }) => {
  const sites = makeSites();
  await pretend(context, sites);
  await atSeries(page, sites);
  await settled(page);
  // Its pages never come, so it stays on its way.
  await context.route((url) => url.origin === API && /\/source\/chapter\/.+\/\d+$/.test(url.pathname), () => {});
  await seriesPage(page).getByRole('button', { name: /^Download Ch\. 1$/ }).click();
  const ring = seriesPage(page).locator('.mds-dl-ring').first();
  await expect(ring).toBeVisible();
  await page.screenshot({ path: `${OUT}/rows-${test.info().project.name}.png` });
  const off = await ring.evaluate((el) => {
    const middle = (e: Element) => {
      const r = e.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, width: r.width };
    };
    const button = middle(el.closest('button')!);
    const stop = middle(el.parentElement!.querySelector('.mds-dl-stop')!);
    const own = middle(el);
    return { x: own.x - stop.x, y: own.y - stop.y, inX: own.x - button.x, width: own.width };
  });
  expect(Math.abs(off.x)).toBeLessThan(0.6);
  expect(Math.abs(off.y)).toBeLessThan(0.6);
  expect(Math.abs(off.inX)).toBeLessThan(0.6);
  expect(off.width).toBeCloseTo(24, 0);
  // Every letter's top and tail is inside the line that cuts off what's over it.
  const cut = await rows(page).first().locator('.mds-ch-t').evaluate((el) => {
    const style = getComputedStyle(el);
    const pen = document.createElement('canvas').getContext('2d')!;
    pen.font = `${style.fontSize} ${style.fontFamily}`;
    const m = pen.measureText(el.textContent ?? '');
    return m.fontBoundingBoxAscent + m.fontBoundingBoxDescent - el.getBoundingClientRect().height;
  });
  expect(cut).toBeLessThanOrEqual(0.5);
});
