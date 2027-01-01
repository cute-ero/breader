import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PLACE_PER, placeChapter, placeKey, type MangaChapter } from '@breader/shared/manga';
import { chaptersRead } from '@breader/shared/marks';
import { markTracker, seriesLayout, withChaptersRead } from './mark';
import type { BookRecord, MangaBook, ReadMark } from './types';

/*
 * What a reader's lists are told of a source's series (server trackers/run.ts): the chapters read, by
 * the mark, however long each chapter is and in whatever order they're picked. The series opens as
 * it does in the app, a few chapters at a time, and is read a page at a time.
 */

/** The pages in each chapter, chapter 1 first. */
let lengths: number[] = [];
let mark: ReadMark | undefined;

const lengthOf = (id: string) => lengths[Number(id.replace('sw:c', '')) - 1];
const chapters = (): MangaChapter[] => lengths.map((_, i) => ({
  id: `sw:c${i + 1}`, chapter: String(i + 1), volume: null, title: null, pages: 0, external: null, groups: [], at: i,
}));

vi.mock('../lib/mangadex', () => ({
  mangadex: {},
  sources: {
    chapters: async () => ({ chapters: chapters() }),
    series: async () => { throw new Error('away'); },
    down: async () => ({ places: [] }),
  },
}));
vi.mock('../lib/store', () => ({ store: { get: async () => undefined, set: async () => {} } }));
vi.mock('../lib/api', () => ({ ApiError: class ApiError extends Error {}, OfflineError: class OfflineError extends Error {} }));
vi.mock('./kept', () => ({ countPages: async (id: string) => lengthOf(id), keptAs: () => null, keptNote: async () => ({}), pageFor: async () => new Blob() }));
vi.stubGlobal('window', new EventTarget());

const { openRemote } = await import('./remote');

const rec: BookRecord = {
  id: 's', title: 'S', author: '', format: 'CBZ', source: 'remote', url: 'sw:1:c2VyaWVz', shared: false, addedAt: 1, words: 0, color: 'rose', progress: 0, line: '', lastOpened: 1,
};
const startOf = (ch: number) => ({ section: 0, block: (placeKey(ch) + 1) * PLACE_PER, offset: 0 });

/** Picks chapter `from` and reads on, `seconds` a page, to the end of chapter `to`, or only its first `pages` pages. */
async function read(from: number, to: number, seconds: number, pages = Infinity) {
  let book: MangaBook = await openRemote(rec, startOf(from));
  const tracker = markTracker(mark, book.words, seriesLayout(() => book));
  const first = book.locate!(startOf(from));
  for (let page = first; page < book.pages && page < first + pages; page += 1) {
    const open = book.remote!.chapters.filter((c) => c.pages > 0);
    const chapter = open.filter((c) => c.first <= page).pop()!;
    if (chapter.number! > to) break;
    const pos = { section: page, block: book.anchor!(page), offset: 0 };
    const ends = page === chapter.first + chapter.pages - 1;
    const progress = book.progressOf!(page, page === book.pages - 1);
    const place = withChaptersRead({ pos, progress, line: '' }, book, ends);
    mark = tracker.step({ ...place, screen: 60, ends }, page * seconds * 1000, page === first);
    // Nearing the last chapter open, the next ones are (MangaView).
    if (book.more && chapter.number! >= open[open.length - 2].number!) book = (await book.more())!;
  }
}

const told = () => chaptersRead(mark);
const even = (chapters: number, pages: number) => new Array<number>(chapters).fill(pages);

describe('the chapters a reader’s lists are told', () => {
  beforeEach(() => { mark = undefined; });

  it('has a chapter read to its last page, before the next is opened', async () => {
    lengths = even(12, 20);
    await read(1, 1, 5);
    expect(told()).toBe(1);
    await read(2, 2, 5);
    expect(told()).toBe(2);
  });

  it('has none for a chapter left before its last page', async () => {
    lengths = even(12, 20);
    await read(1, 1, 5, 19);
    expect(told()).toBe(0);
  });

  it.each([4, 5, 8, 20])('has a chapter picked far ahead and read, at %i pages a chapter', async (pages) => {
    lengths = even(12, pages);
    await read(1, 1, 5);
    await read(10, 10, 5);
    expect(told()).toBe(10);
  });

  it('has nothing of a chapter only looked into', async () => {
    lengths = even(12, 8);
    await read(1, 1, 5);
    await read(10, 10, 5, 3);
    expect(told()).toBe(1);
    // Passed through, faster than anyone reads.
    await read(10, 10, 1);
    expect(told()).toBe(1);
  });

  it.each([
    ['a long first one', [80, 18, 20, 19, 18, 20, 21, 18]],
    ['short ones after a long one', [60, 4, 4, 4, 4, 4, 4, 4]],
    ['each another length', [50, 12, 18, 6, 20, 15, 22, 9]],
  ])('has every chapter read, with %s', async (_what, pages) => {
    lengths = pages;
    for (let ch = 1; ch <= pages.length; ch += 1) {
      mark = undefined;
      await read(1, ch, 4);
      expect(told()).toBe(ch);
      expect(placeChapter(mark!.pos)).toBe(ch);
    }
  });

  it('has each chapter picked in turn, its credits left unread', async () => {
    lengths = [60, 6, 8, 12, 5, 9, 7, 6];
    await read(1, 1, 4, 55);
    for (let ch = 2; ch <= 8; ch += 1) {
      await read(ch, ch, 4, lengths[ch - 1] - 3);
      expect(told()).toBe(ch - 1);
    }
  });

  it('has a chapter picked after a long one, at four seconds a page', async () => {
    lengths = [20, 20, 20, 20, 20, 20, 20, 20, 80, 10, 12, 20];
    await read(1, 1, 4);
    await read(10, 10, 4);
    expect(told()).toBe(10);
  });
});

describe('the words up to a place in a series a few chapters at a time', () => {
  it('go by each chapter’s own pages, and stay as more chapters open', async () => {
    lengths = [50, 10, 30, 20, 20];
    const book = await openRemote(rec, startOf(2));
    const words = (b: MangaBook, page: number) => b.wordsAt!(b.progressOf!(page, false));
    const first = book.locate!(startOf(2));
    expect(words(book, first + 1) - words(book, first)).toBeCloseTo(60);
    expect(words(book, first + 11) - words(book, first + 10)).toBeCloseTo(60);
    const more = (await book.more!())!;
    expect(words(more, first + 11)).toBeCloseTo(words(book, first + 11));
    expect(more.wordsAt!(1)).toBeCloseTo(130 * 60);
  });
});
