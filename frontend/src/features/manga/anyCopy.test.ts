import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GONE_SOURCES } from '@breader/shared/extensions';
import { REMOTE_URL } from '@breader/shared/protocol';
import type { MangaCopies, MangaFound, SavedPlaces } from '@breader/shared/manga';
import type { BookRecord, LoadedBook } from '../../books/types';

/*
 * A series none of whose copies can be read is opened from one found elsewhere, tried one after
 * another till one opens (anyCopy.ts). The sites and the search are pretend ones.
 */

const OWN = 'sw:1:b3du';
const KEPT = 'sw:2:a2VwdA';
const SHARP = 'sw:3:c2hhcnA';
const PLAIN = 'sw:4:cGxhaW4';
const FRENCH = `sw:${GONE_SOURCES.find((s) => s.lang === 'fr')?.id}:ZnI`;

const found = (id: string, title = 'Vinland', readIn: string | null = 'en'): MangaFound => ({
  kind: 'source', source: id, keys: [title.toLowerCase()], writers: [], card: { id, title, cover: null, status: null, adult: false, side: false, kind: 'manga', ...(readIn ? { readIn } : {}) },
}) as unknown as MangaFound;
const copies = (width: number | null): MangaCopies => ({ chapters: 10, copies: [{ group: null, chapters: 10, width }] }) as unknown as MangaCopies;

/** The sites whose copy opens; what the walk kept; what a search finds; each place's pages' width. */
let opens: string[] = [];
let walk: SavedPlaces | null = null;
let finds: MangaFound[] = [];
let widths: Record<string, number | 'fails' | 'never'> = {};
let down: string[] = [];
let readIn: string | undefined = 'en';
let searches: Array<{ q: string; lang: string }> = [];
/** The urls opened, in turn. */
let opened: string[] = [];

vi.mock('../../lib/api', () => ({ ApiError: class extends Error {}, OfflineError: class extends Error {} }));
vi.mock('../../lib/store', () => ({ store: {} }));
vi.mock('../../books/load', () => ({
  loadRecord: async (rec: BookRecord) => {
    opened.push(rec.url!);
    const copy = rec.url!.split('|').find((c) => opens.includes(c));
    if (!copy) throw failure();
    return { copy } as unknown as LoadedBook;
  },
}));
vi.mock('../../lib/mangadex', () => ({
  mangadex: {
    search: async (q: { q: string; lang: string }) => {
      searches.push(q);
      return { items: finds };
    },
  },
  sources: {
    down: async () => ({ places: down }),
    series: async () => ({ readIn }),
    places: async () => walk,
    copies: async (id: string) => {
      const width = widths[id];
      if (width === 'fails') throw new Error('not measured');
      if (width === 'never') return new Promise(() => {});
      return copies(width ?? 800);
    },
  },
}));
vi.mock('./sources', () => ({ picksFor: async () => ({ ext: [], off: [] }) }));

const { NotBrought } = await import('../../books/remote');
const { forgetDown } = await import('../../books/down');
const { forgetSearches, openAnyCopy } = await import('./anyCopy');

const none = () => new NotBrought('No site is sending this chapter just now.', OWN);
let failure: () => Error = none;
const rec = (url = OWN) => ({ id: 's', title: 'Vinland', source: 'remote', url }) as BookRecord;
/** A series as its card in My manga has it, which doesn't say its language. */
const own = (id = OWN) => [found(id, 'Vinland', null)];

const moved: string[] = [];
const open = (url = OWN, others = false) => openAnyCopy(rec(url), undefined, own(url.split('|')[0]), (u) => moved.push(u), others) as Promise<unknown>;

beforeEach(() => {
  forgetDown();
  forgetSearches();
  opens = [];
  walk = null;
  finds = [];
  widths = {};
  down = [];
  readIn = 'en';
  searches = [];
  opened = [];
  moved.length = 0;
  failure = none;
  vi.useRealTimers();
});

describe('a series none of whose copies can be read', () => {
  it('is left alone while one of its own opens', async () => {
    opens = [OWN];
    finds = [found(SHARP)];
    expect(await open()).toEqual({ copy: OWN });
    expect(searches).toEqual([]);
    expect(moved).toEqual([]);
  });

  it('opens from a copy the walk kept, with no search', async () => {
    opens = [KEPT];
    walk = { lang: 'en', places: [{ found: found(KEPT), copies: copies(700) }] };
    expect(await open()).toEqual({ copy: KEPT });
    expect(moved).toEqual([`${OWN}|${KEPT}`]);
    expect(searches).toEqual([]);
  });

  it('goes on to those a search finds when the kept ones fail too, sharpest first, each with the rest', async () => {
    opens = [PLAIN];
    walk = { lang: 'en', places: [{ found: found(KEPT), copies: copies(700) }] };
    finds = [found(KEPT), found(PLAIN), found(SHARP)];
    widths = { [SHARP]: 1600, [PLAIN]: 700 };
    expect(await open()).toEqual({ copy: PLAIN });
    expect(opened).toEqual([OWN, `${OWN}|${KEPT}`, `${OWN}|${KEPT}|${SHARP}|${PLAIN}`]);
    expect(moved[1]).toBe(`${OWN}|${KEPT}|${SHARP}|${PLAIN}`);
  });

  it('never makes a url longer than the server takes, and never tries a copy it let go of again', async () => {
    const six = (from: number) => Array.from({ length: 6 }, (_, n) => `sw:${from + n}:c2l0ZQ`);
    const known = [OWN, ...six(10)].join('|');
    const kept = six(20);
    walk = { lang: 'en', places: [...kept, ...six(10)].map((id) => ({ found: found(id), copies: copies(700) })) };
    finds = six(30).map((id) => found(id));
    await expect(open(known)).rejects.toBeInstanceOf(NotBrought);
    expect(opened).toHaveLength(3);
    for (const url of moved) expect(url).toMatch(REMOTE_URL);
    // Its own, one known before, and every new one: what was found isn't what goes.
    expect(moved[0]).toBe([OWN, six(10)[0], ...kept].join('|'));
  });

  it('says so once every one has failed', async () => {
    finds = [found(SHARP)];
    await expect(open()).rejects.toBeInstanceOf(NotBrought);
    expect(opened).toEqual([OWN, `${OWN}|${SHARP}`]);
  });

  it('searches again only after a while, however often it is asked', async () => {
    await expect(open()).rejects.toBeInstanceOf(NotBrought);
    await expect(open()).rejects.toBeInstanceOf(NotBrought);
    expect(searches).toHaveLength(1);
    vi.useFakeTimers({ now: Date.now() + 5 * 60_000 + 1, toFake: ['Date'] });
    await expect(open()).rejects.toBeInstanceOf(NotBrought);
    expect(searches).toHaveLength(2);
  });

  it('opens from the copy a search just found again, with no other search', async () => {
    opens = [SHARP];
    finds = [found(SHARP)];
    expect(await open()).toEqual({ copy: SHARP });
    expect(await open()).toEqual({ copy: SHARP });
    expect(searches).toHaveLength(1);
  });

  it('tries one whose pages couldn’t be measured last, and waits for none for long', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    // Sites of this test's own, as a place measured is kept for the visit.
    const [slow, broken, quick] = ['sw:5:c2xvdw', 'sw:6:YnJva2Vu', 'sw:7:cXVpY2s'];
    finds = [found(slow), found(broken), found(quick)];
    widths = { [slow]: 'never', [broken]: 'fails', [quick]: 900 };
    opens = [slow];
    let done = false;
    const going = open().finally(() => { done = true; });
    await vi.advanceTimersByTimeAsync(7_000);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(done).toBe(true);
    expect(await going).toEqual({ copy: slow });
    expect(moved).toEqual([`${OWN}|${quick}|${slow}|${broken}`]);
  });

  it('never adds one that is down, on a source taken away, or in another language', async () => {
    down = [KEPT];
    finds = [found(KEPT), found(FRENCH), found(PLAIN, 'Vinland', 'fr'), found(SHARP)];
    await expect(open()).rejects.toBeInstanceOf(NotBrought);
    expect(opened).toEqual([OWN, `${OWN}|${SHARP}`]);
  });

  it('keeps to the language of a source taken away, which can’t be asked', async () => {
    readIn = undefined;
    opens = [PLAIN];
    finds = [found(SHARP), found(PLAIN, 'Vinland', 'fr')];
    expect(await open(FRENCH)).toEqual({ copy: PLAIN });
    expect(searches[0].lang).toBe('fr');
    expect(moved).toEqual([`${FRENCH}|${PLAIN}`]);
  });

  it('looks for none when its language can’t be told', async () => {
    readIn = undefined;
    finds = [found(SHARP)];
    await expect(open()).rejects.toBeInstanceOf(NotBrought);
    expect(searches).toEqual([]);
  });

  it('looks for none when it’s Breader or this device that is away', async () => {
    const off = new Error('offline');
    failure = () => off;
    finds = [found(SHARP)];
    await expect(open()).rejects.toBe(off);
    expect(searches).toEqual([]);
  });
});

describe('a series whose every copy went down while it was read', () => {
  it('opens from one found elsewhere, without trying its own first', async () => {
    opens = [SHARP];
    finds = [found(SHARP)];
    expect(await open(OWN, true)).toEqual({ copy: SHARP });
    expect(opened).toEqual([`${OWN}|${SHARP}`]);
  });

  it('stays as it is when there is none', async () => {
    opens = [OWN];
    await expect(open(OWN, true)).rejects.toThrow('No other copy');
    expect(opened).toEqual([]);
  });
});
