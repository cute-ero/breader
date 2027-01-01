import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GONE_SOURCES } from '@breader/shared/extensions';
import { PLACE_PER, placeKey, type MangaChapter } from '@breader/shared/manga';
import type { BookRecord, MangaBook, RemoteChapter } from './types';

/*
 * A site that won't say how many pages a chapter has, or send one: the series opens, reads on and
 * downloads from its next best copy by itself (books/remote.ts, books/kept.ts). The real queue and
 * the real opening, with a store in memory and three pretend sites.
 */

const db = new Map<string, unknown>();
vi.mock('idb-keyval', () => ({
  createStore: () => ({}),
  get: async (k: string) => structuredClone(db.get(k)),
  set: async (k: string, v: unknown) => { db.set(k, v); },
  del: async (k: string) => { db.delete(k); },
  keys: async () => [...db.keys()],
}));

class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
class OfflineError extends Error {}
vi.mock('../lib/api', () => ({ ApiError, OfflineError }));
vi.mock('../lib/store', () => ({ store: { find: async () => undefined, get: async () => undefined, set: async () => {} } }));
vi.mock('../data/sync', () => ({ flush: async () => {} }));
vi.stubGlobal('window', new EventTarget());

const FIRE = 'sw:1:ZmlyZQ';
const WEEB = 'sw:2:d2VlYg';
const HUB = 'sw:3:aHVi';
/** On a source taken away from everyone. */
const GONE = `sw:${GONE_SOURCES[0].id}:Z29uZQ`;
const NAMES: Record<string, string> = { [FIRE]: 'MangaFire', [WEEB]: 'Weeb Central', [HUB]: 'MangaHub', [GONE]: 'Gone' };
const PAGES: Record<string, number> = { [FIRE]: 3, [WEEB]: 4, [HUB]: 5, [GONE]: 6 };
const siteOf = (chapter: string) => chapter.split(':').slice(0, 3).join(':');

/** The chapters every site has, and what each site fails of: a chapter's count, a page of it, or its list. */
let numbers: Array<number | null> = [];
let fails: Record<string, Error> = {};
let serverDown: string[] = [];
/** Every count and page asked of a site. */
let asked: string[] = [];

const answer = async <T,>(what: string, value: T): Promise<T> => {
  if (fails[what]) throw fails[what];
  return value;
};
const idOf = (site: string, n: number | null) => `${site}:c${n ?? 'x'}`;
/** A site that has the series with no chapters. */
let empty: string | null = null;
/** A chapter a site hasn't got, which its next copies fill in. */
let hasNot: { site: string; n: number } | null = null;
const chaptersAt = (site: string) => {
  if (site === empty) return [];
  return numbers.filter((n) => hasNot?.site !== site || n !== hasNot.n);
};
const listFor = (site: string): MangaChapter[] => chaptersAt(site).map((n) => ({
  id: idOf(site, n), chapter: n === null ? null : String(n), volume: null, title: null, pages: 0, external: null, groups: [{ id: 'g', name: 'G' }], at: n ?? 999,
}));

vi.mock('../lib/mangadex', () => ({
  readMangaPrefs: () => ({ saver: false }),
  mangadex: {},
  sources: {
    chapters: async (id: string) => answer(`list ${id}`, { chapters: listFor(id) }),
    series: async (id: string) => ({ source: NAMES[id], link: null, kind: 'manga', guess: null }),
    down: async () => ({ places: serverDown }),
    pages: async (chapter: string) => {
      asked.push(`count ${chapter}`);
      return answer(`count ${chapter}`, PAGES[siteOf(chapter)]);
    },
    page: async (chapter: string, n: number) => {
      asked.push(`page ${chapter} ${n}`);
      return answer(`page ${chapter} ${n}`, new Blob([`${chapter} ${n}`], { type: 'image/jpeg' }));
    },
  },
}));

const { NotBrought, openRemote } = await import('./remote');
const { canComeBack } = await import('../lib/keepTrying');
const { COPY_DOWN, downPlaces, forgetDown } = await import('./down');
const kept = await import('./kept');
const { chaptersOf } = await import('./exportManga');

const URL = [FIRE, WEEB, HUB].join('|');
const rec = (url = URL): BookRecord => ({
  id: 's', title: 'S', author: '', format: 'CBZ', source: 'remote', url, shared: false, addedAt: 1, words: 0, color: 'rose', progress: 0, line: '', lastOpened: 1,
});
const at = (n: number) => ({ section: 0, block: (placeKey(n) + 1) * PLACE_PER, offset: 0 });
const refused = () => new ApiError(503, 'manga_source_down', 'That source isn’t answering just now.');
const busy = () => new ApiError(503, 'manga_busy', 'busy');
/** The chapter a book opened at a place shows. */
const shows = (book: MangaBook, n: number) => book.where!(book.locate!(at(n))).chapter;
const askedOf = (site: string) => asked.filter((a) => a.includes(site));

beforeEach(async () => {
  // Through the app's own way first, as it remembers the CBZs it opened last.
  for (const site of [FIRE, WEEB, HUB, GONE]) await kept.letGo(site);
  db.clear();
  forgetDown();
  numbers = [13, 13.5, 14, 15, 16];
  fails = {};
  serverDown = [];
  empty = null;
  hasNot = null;
  asked = [];
});

describe('opening a chapter its site can’t bring', () => {
  it('opens it from the next best copy, naming the one it’s read instead of', async () => {
    fails[`count ${idOf(FIRE, 14)}`] = refused();
    const book = await openRemote(rec(), at(14));
    expect(shows(book, 14)).toBe(idOf(WEEB, 14));
    expect(book.remote?.name).toBe('Weeb Central');
    expect(book.remote?.instead).toBe('MangaFire');
  });

  it('never opens at the chapter before, when only that one came', async () => {
    fails[`count ${idOf(FIRE, 14)}`] = refused();
    const alone = openRemote(rec(FIRE), at(14));
    await expect(alone).rejects.toThrow('No site is sending');
  });

  it('passes over a copy that hasn’t come as far as the chapter, never opening at its first', async () => {
    fails[`count ${idOf(FIRE, 16)}`] = refused();
    hasNot = { site: WEEB, n: 16 };
    const alone = openRemote(rec([FIRE, WEEB].join('|')), at(16));
    await expect(alone).rejects.toThrow('No site is sending');
    const book = await openRemote(rec(), at(16));
    expect(shows(book, 16)).toBe(idOf(HUB, 16));
  });

  it('never opens its own copy at another chapter while the one it’s filled in from is down', async () => {
    hasNot = { site: FIRE, n: 16 };
    serverDown = [WEEB];
    fails[`count ${idOf(WEEB, 16)}`] = refused();
    const two = rec([FIRE, WEEB].join('|'));
    await expect(openRemote(two, at(16))).rejects.toThrow('No site is sending');
    // Back before the list says so, it fills in again.
    fails = {};
    forgetDown();
    expect(shows(await openRemote(two, at(16)), 16)).toBe(idOf(WEEB, 16));
  });

  it('opens its own copy at its last chapter when none has come as far', async () => {
    serverDown = [WEEB];
    const book = await openRemote(rec(), at(99));
    expect(shows(book, 16)).toBe(idOf(FIRE, 16));
    expect(book.remote?.next).toBeUndefined();
    expect(book.locate!({ ...at(99), section: 1_000_000 })).toBe(book.pages - 1);
  });

  it('asks nothing of a copy known to be down', async () => {
    serverDown = [FIRE];
    const book = await openRemote(rec(), at(14));
    expect(shows(book, 14)).toBe(idOf(WEEB, 14));
    expect(askedOf(FIRE)).toEqual([]);
  });

  it('goes on to the copy after when the next can’t bring it either', async () => {
    fails[`count ${idOf(FIRE, 14)}`] = refused();
    fails[`count ${idOf(WEEB, 14)}`] = refused();
    const book = await openRemote(rec(), at(14));
    expect(shows(book, 14)).toBe(idOf(HUB, 14));
  });

  it('asks each copy once, then says so, when none can bring it', async () => {
    for (const site of [FIRE, WEEB, HUB]) fails[`count ${idOf(site, 14)}`] = refused();
    await expect(openRemote(rec(), at(14))).rejects.toThrow('No site is sending');
    for (const site of [FIRE, WEEB, HUB]) expect(asked.filter((a) => a === `count ${idOf(site, 14)}`)).toHaveLength(1);
  });

  it('opens from the next copy when a site is only busy, which isn’t down for it', async () => {
    fails[`count ${idOf(FIRE, 14)}`] = busy();
    const book = await openRemote(rec(), at(14));
    expect(shows(book, 14)).toBe(idOf(WEEB, 14));
    expect((await downPlaces()).has(FIRE)).toBe(false);
  });

  it('opens from the next copy when its site won’t list its chapters', async () => {
    fails[`list ${FIRE}`] = refused();
    const book = await openRemote(rec(), at(14));
    expect(shows(book, 14)).toBe(idOf(WEEB, 14));
    expect((await downPlaces()).has(FIRE)).toBe(true);
  });

  it('passes over a copy with no chapters', async () => {
    serverDown = [FIRE];
    empty = WEEB;
    const book = await openRemote(rec(), at(14));
    expect(shows(book, 14)).toBe(idOf(HUB, 14));
  });

  it('tries those down last, as one may be back before the list says so', async () => {
    serverDown = [FIRE, WEEB, HUB];
    fails[`count ${idOf(FIRE, 14)}`] = refused();
    fails[`count ${idOf(WEEB, 14)}`] = refused();
    const book = await openRemote(rec(), at(14));
    expect(shows(book, 14)).toBe(idOf(HUB, 14));
    serverDown = [FIRE, WEEB];
    forgetDown();
    asked = [];
    await openRemote(rec(), at(14));
    expect(askedOf(FIRE)).toEqual([]);
  });

  it.each([
    ['gone from its site', new ApiError(404, 'manga_not_found', 'gone')],
    ['failing in some other way', new ApiError(500, 'error', 'oops')],
    ['sending what can’t be read', new TypeError('undefined is not an object')],
  ])('passes over a copy that’s %s', async (_what, e) => {
    for (const what of [`list ${FIRE}`, `count ${idOf(WEEB, 14)}`]) fails[what] = e;
    const book = await openRemote(rec(), at(14));
    expect(shows(book, 14)).toBe(idOf(HUB, 14));
  });

  it.each([
    ['this device is offline', new OfflineError('offline')],
    ['Breader is away', new ApiError(503, 'laptop_off', 'off')],
  ])('goes to no other copy while %s, and says what it is', async (_what, e) => {
    serverDown = [WEEB];
    fails[`count ${idOf(FIRE, 14)}`] = e;
    await expect(openRemote(rec(), at(14))).rejects.toBe(e);
    expect(asked.filter((a) => a.endsWith(':c14'))).toEqual([`count ${idOf(FIRE, 14)}`]);
  });

  it('can come later when any of its copies may', async () => {
    fails[`list ${FIRE}`] = new ApiError(404, 'manga_not_found', 'gone');
    fails[`count ${idOf(WEEB, 14)}`] = refused();
    const why = await openRemote(rec([FIRE, WEEB].join('|')), at(14)).catch((e: unknown) => e);
    expect(why).toBeInstanceOf(NotBrought);
    expect(canComeBack(why)).toBe(true);
    const gone = await openRemote(rec(FIRE), at(14)).catch((e: unknown) => e);
    expect(canComeBack(gone)).toBe(false);
  });

  it('keeps its own copy when it’s a chapter filled in that can’t be brought, taking it from the next', async () => {
    hasNot = { site: FIRE, n: 14 };
    fails[`count ${idOf(WEEB, 14)}`] = busy();
    const book = await openRemote(rec(), at(14));
    expect(shows(book, 14)).toBe(idOf(HUB, 14));
    expect(shows(book, 15)).toBe(idOf(FIRE, 15));
    expect(book.remote?.name).toBe('MangaFire');
  });

  it('keeps its own copy while that answers', async () => {
    const book = await openRemote(rec(), at(14));
    expect(shows(book, 14)).toBe(idOf(FIRE, 14));
    expect(book.remote?.instead).toBeUndefined();
  });
});

describe('reading on into a chapter its site can’t bring', () => {
  async function readOn(what: string, e: ApiError) {
    numbers = Array.from({ length: 12 }, (_, i) => i + 1);
    const book = await openRemote(rec(), at(1));
    fails[what] = e;
    const moved: string[] = [];
    const on = (ev: Event) => moved.push((ev as CustomEvent<{ key: string }>).detail.key);
    window.addEventListener(COPY_DOWN, on);
    const more = await book.more!();
    await new Promise((r) => setTimeout(r, 10));
    window.removeEventListener(COPY_DOWN, on);
    return { more, moved };
  }

  it('moves the series on to its next best copy', async () => {
    const { more, moved } = await readOn(`count ${idOf(FIRE, 3)}`, refused());
    expect(more).toBeNull();
    expect(moved).toEqual([FIRE]);
  });

  it('opens what comes before the one that fails, and stays where it is', async () => {
    const { more, moved } = await readOn(`count ${idOf(FIRE, 5)}`, refused());
    expect(more?.remote?.chapters.filter((c) => c.pages > 0).map((c) => c.number)).toEqual([1, 2, 3, 4]);
    expect(moved).toEqual([]);
  });

  it('stays where it is when the site is only busy', async () => {
    const { moved } = await readOn(`count ${idOf(FIRE, 3)}`, busy());
    expect(moved).toEqual([]);
  });
});

describe('downloading a chapter its site can’t bring', () => {
  const row = (n: number | null, site = FIRE): RemoteChapter => ({ id: idOf(site, n), label: n === null ? 'Extra' : `Ch. ${n}`, title: null, number: n, first: -1, pages: 0, external: null, groups: [] });
  async function download(...chapters: RemoteChapter[]) {
    kept.keepChapters(FIRE, chapters, URL);
    for (let i = 0; i < 400; i++) {
      const s = kept.keepingOf(FIRE);
      if (!s.now && !s.queued) break;
      await new Promise((r) => setTimeout(r, 5));
    }
    return kept.keptNote(FIRE);
  }
  /** What's in the store of a copy's chapters: its pages and CBZs, not the note. */
  const stored = (site: string) => [...db.keys()].filter((k) => !k.startsWith('series:') && k.includes(site));
  const text = async (b: Blob | undefined) => b?.text();

  it('takes it from the next best copy, and the row it was asked on is the one kept', async () => {
    fails[`count ${idOf(FIRE, 14)}`] = refused();
    const note = await download(row(14));
    expect(note[idOf(FIRE, 14)]).toMatchObject({ done: true, pages: PAGES[WEEB], number: 14 });
    expect(kept.keepingOf(FIRE).missed).not.toContain(idOf(FIRE, 14));
    // Under the id of the copy they're from, never another's.
    expect(await text(await kept.keptPage(idOf(WEEB, 14), 0))).toBe(`${idOf(WEEB, 14)} 0`);
    expect(await kept.keptPage(idOf(FIRE, 14), 0)).toBeUndefined();
  });

  it('starts over in the next copy when a page stops coming, leaving none of the first’s behind', async () => {
    fails[`page ${idOf(FIRE, 14)} 2`] = refused();
    const note = await download(row(14));
    expect(note[idOf(FIRE, 14)]).toMatchObject({ done: true, pages: PAGES[WEEB] });
    expect(stored(FIRE)).toEqual([]);
    expect(await text(await kept.keptPage(idOf(WEEB, 14), 2))).toBe(`${idOf(WEEB, 14)} 2`);
  });

  it('asks nothing of a copy known to be down', async () => {
    serverDown = [FIRE];
    await download(row(14), row(15));
    expect(askedOf(FIRE)).toEqual([]);
    expect(Object.values(await kept.keptNote(FIRE)).every((k) => k.done)).toBe(true);
  });

  it('marks it as not come only when no copy brings it', async () => {
    for (const site of [FIRE, WEEB, HUB]) fails[`count ${idOf(site, 14)}`] = refused();
    await download(row(14));
    expect(kept.keepingOf(FIRE).missed).toContain(idOf(FIRE, 14));
    for (const site of [FIRE, WEEB, HUB]) expect(asked.filter((a) => a === `count ${idOf(site, 14)}`)).toHaveLength(1);
  });

  it('never takes another extra for one with no number', async () => {
    numbers = [1, null];
    fails[`count ${idOf(FIRE, null)}`] = refused();
    await download(row(null));
    expect(kept.keepingOf(FIRE).missed).toContain(idOf(FIRE, null));
  });

  it('lets go of every page it took from the next copy', async () => {
    fails[`count ${idOf(FIRE, 14)}`] = refused();
    await download(row(14));
    expect(stored(WEEB)).not.toEqual([]);
    await kept.letGo(FIRE, [idOf(FIRE, 14)]);
    expect(stored(WEEB)).toEqual([]);
    expect(await kept.keptNote(FIRE)).toEqual({});
  });

  it('reads it from the device, asking no site, whichever copy the series is read from', async () => {
    fails[`count ${idOf(FIRE, 14)}`] = refused();
    await download(row(14));
    for (const down of [[], [FIRE], [FIRE, WEEB]]) {
      forgetDown();
      serverDown = down;
      asked = [];
      const book = await openRemote(rec(), at(14));
      const page = book.locate!(at(14));
      expect(await text(await book.page(page))).toBe(`${idOf(WEEB, 14)} 0`);
      expect(asked.filter((a) => a.endsWith(':c14') || a.includes(':c14 '))).toEqual([]);
    }
  });

  it('reads one downloaded before its copy went down from the device too', async () => {
    await download(row(14));
    serverDown = [FIRE];
    forgetDown();
    asked = [];
    const book = await openRemote(rec(), at(14));
    expect(await text(await book.page(book.locate!(at(14))))).toBe(`${idOf(FIRE, 14)} 0`);
    expect(asked.filter((a) => a.includes(':c14'))).toEqual([]);
    expect(book.remote?.name).toBe('Weeb Central');
  });

  it('keeps what’s downloaded, each on its row, when the series moves to another copy', async () => {
    numbers = [13, 14, 15, null];
    await download(row(14), row(15), row(null));
    numbers = [13, 14, null];
    await kept.moveKept(FIRE, WEEB, [WEEB, HUB].join('|'));
    const note = await kept.keptNote(WEEB);
    expect(note[idOf(WEEB, 14)]).toMatchObject({ done: true, from: idOf(FIRE, 14), pages: PAGES[FIRE] });
    // The new copy hasn't got these, or can't be told to: still here, under their own ids.
    expect(note[idOf(FIRE, 15)]).toMatchObject({ done: true });
    expect(note[idOf(FIRE, null)]).toMatchObject({ done: true });
    expect(await kept.keptNote(FIRE)).toEqual({});
    await kept.sweepKept(new Set([WEEB]));
    asked = [];
    const book = await openRemote(rec([WEEB, HUB].join('|')), at(14));
    expect(await text(await book.page(book.locate!(at(14))))).toBe(`${idOf(FIRE, 14)} 0`);
    expect(asked.filter((a) => a.includes(':c14'))).toEqual([]);
    await kept.letGo(WEEB);
    expect(stored(FIRE)).toEqual([]);
  });

  it('moves what’s still coming once it’s in', async () => {
    kept.keepChapters(FIRE, [row(14)], URL);
    await kept.moveKept(FIRE, WEEB, [WEEB, HUB].join('|'));
    expect((await kept.keptNote(WEEB))[idOf(WEEB, 14)]).toMatchObject({ done: true });
  });

  it('keeps one downloaded from the new copy already, and lets the other go', async () => {
    await download(row(14));
    kept.keepChapters(WEEB, [row(14, WEEB)], [WEEB, HUB].join('|'));
    await kept.moveKept(FIRE, WEEB, [WEEB, HUB].join('|'));
    for (let i = 0; i < 100 && kept.keepingOf(WEEB).now; i++) await new Promise((r) => setTimeout(r, 5));
    expect((await kept.keptNote(WEEB))[idOf(WEEB, 14)]?.from).toBeUndefined();
    await kept.sweepKept(new Set([WEEB]));
    expect(stored(FIRE)).toEqual([]);
  });

  it('reads the chapter picked while its copy is up, not another upload downloaded before', async () => {
    const other = { ...row(14), id: `${FIRE}:other` };
    await download(other);
    const book = await openRemote(rec(), at(14));
    expect(shows(book, 14)).toBe(idOf(FIRE, 14));
  });

  it('takes one on a source taken away from the next copy, and reads those had from it still', async () => {
    const url = [GONE, WEEB].join('|');
    kept.keepChapters(GONE, [row(14, GONE), row(15, GONE)], GONE);
    for (let i = 0; i < 200 && kept.keepingOf(GONE).now; i++) await new Promise((r) => setTimeout(r, 5));
    asked = [];
    const book = await openRemote(rec(url), at(14));
    expect(await text(await book.page(book.locate!(at(14))))).toBe(`${idOf(GONE, 14)} 0`);
    kept.keepChapters(GONE, [row(16, GONE)], url);
    for (let i = 0; i < 200 && kept.keepingOf(GONE).now; i++) await new Promise((r) => setTimeout(r, 5));
    expect((await kept.keptNote(GONE))[idOf(GONE, 16)]).toMatchObject({ done: true, from: idOf(WEEB, 16) });
    expect(askedOf(GONE)).toEqual([]);
  });

  it('is saved to the device with the pages it took', async () => {
    fails[`count ${idOf(FIRE, 14)}`] = refused();
    const note = await download(row(14));
    const [c] = await chaptersOf(URL, note);
    expect(c).toMatchObject({ label: 'Ch. 14', pages: PAGES[WEEB] });
    expect(await text(await kept.keptPage(c.id, 1))).toBe(`${idOf(WEEB, 14)} 1`);
  });

  it('carries on by itself once its own copy is back, with nothing of the other left', async () => {
    fails[`count ${idOf(FIRE, 14)}`] = refused();
    fails[`page ${idOf(WEEB, 14)} 2`] = new ApiError(503, 'manga_busy', 'busy');
    await download(row(14));
    expect(kept.keepingOf(FIRE).missed).toContain(idOf(FIRE, 14));
    expect(stored(WEEB)).not.toEqual([]);
    fails = {};
    forgetDown();
    const note = await download(row(14));
    expect(note[idOf(FIRE, 14)]).toMatchObject({ done: true, pages: PAGES[FIRE] });
    expect(stored(WEEB)).toEqual([]);
  });
});
