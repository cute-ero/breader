// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BookRecord, LoadedBook } from '../../books/types';

/* What an audiobook reads, and how long it comes to, in each language. */

let book: LoadedBook;
vi.mock('../../books/load', () => ({ openApart: async () => book }));
vi.mock('../../lib/api', () => ({ api: { onVia: () => {} }, ApiError: class ApiError extends Error {}, OfflineError: class OfflineError extends Error {} }));

const { planOf } = await import('./plan');
const { langIn, lengthOf, sizeOf } = await import('./audiobooks');
const { canAudiobook } = await import('./made');

const cleanup = vi.fn();
beforeEach(() => cleanup.mockClear());

const PDF = { id: 'b1', format: 'PDF', source: 'file' } as BookRecord;
const opened = (...chapters: Array<{ title: string; html: string }>) => ({ kind: 'flow', sections: chapters, cleanup }) as unknown as LoadedBook;

describe('a PDF’s audiobook', () => {
  it('is offered', () => {
    expect(canAudiobook(PDF)).toBe(true);
    expect(canAudiobook({ format: 'CBZ', source: 'file' })).toBe(false);
  });

  it('reads its chapters by paragraph, and leaves out its footnotes', async () => {
    const html = '<h1>One</h1><p>The rain fell. The river rose.</p><aside data-quiet><p>1 A note.</p></aside>';
    book = opened({ title: 'One', html }, { title: 'Blank', html: '' });
    const plan = await planOf(PDF, 'en');
    expect(plan.parts).toEqual([['One'], ['The rain fell.', 'The river rose.']]);
    expect(plan.chapters).toEqual([{ title: 'One', from: 0 }]);
    expect(cleanup).toHaveBeenCalledOnce();
  });

  it('says so when its pages have no words, and lets go of it', async () => {
    book = { kind: 'pdf', pages: 3, cleanup } as unknown as LoadedBook;
    await expect(planOf(PDF, 'en')).rejects.toThrow('This book has no words to read aloud.');
    expect(cleanup).toHaveBeenCalledOnce();
  });
});

describe('a book’s words', () => {
  const planned = (html: string, lang: 'en' | 'fr' | 'no' | 'ja') => {
    book = opened({ title: '', html });
    return planOf({} as BookRecord, lang);
  };

  it('are cut into sentences as its language ends them', async () => {
    expect((await planned('<p>Den 3. mai regnet det. Hun ventet.</p>', 'no')).parts).toEqual([['Den 3. mai regnet det.', 'Hun ventet.']]);
    expect((await planned('<p>「行くの？」と彼は言った。雨だった。</p>', 'ja')).parts).toEqual([['「行くの？」と彼は言った。', '雨だった。']]);
  });

  it('are said by their reading where the book has one', async () => {
    expect((await planned('<p>彼は<ruby>弱虫<rt data-reading="よわむし"></rt></ruby>だ。</p>', 'ja')).parts).toEqual([['彼はよわむしだ。']]);
  });

  it('have a Chinese book’s names spelled for the voice, and are counted as written', async () => {
    const html = '<p>Zhang Yan met Xu Shi.</p><p>Qin Yan left.</p>';
    expect(await planned(html, 'en')).toMatchObject({ parts: [['Jahng Yen met Shyoo Sher.'], ['Chin Yen left.']], words: 8 });
    expect((await planned(html, 'fr')).parts).toEqual([['Zhang Yan met Xu Shi.'], ['Qin Yan left.']]);
    expect((await planned('<p>Yan met Shi.</p>', 'en')).parts).toEqual([['Yan met Shi.']]);
  });

  it('are counted by their letters in Japanese', async () => {
    expect((await planned('<p>雨が窓を流れていた。</p>', 'ja')).words).toBe(5);
  });
});

describe('an audiobook’s length', () => {
  it('goes by how fast its language’s voices speak', () => {
    expect(lengthOf(1700, 'en')).toBe(10);
    expect(lengthOf(1700, 'fi')).toBeGreaterThan(lengthOf(1700, 'en'));
    expect(sizeOf(1700, 'fi')).toBeGreaterThan(sizeOf(1700, 'en'));
  });

  it('takes the language from the voice, and English for one of the old ones', () => {
    expect(langIn('phonon:yui')).toBe('ja');
    expect(langIn('kokoro:af_heart')).toBe('en');
    expect(langIn(undefined)).toBe('en');
  });
});
