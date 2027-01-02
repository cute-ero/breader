import { describe, expect, it } from 'vitest';
import type { LoadedBook } from '../../../books/types';
import { readsAsChinese } from './chineseBook';

const flow = (...html: string[]) => ({ kind: 'flow', sections: html.map((h) => ({ title: '', html: h })) }) as unknown as LoadedBook;
const NAMES = '<p>Zhang met <b>Qin</b> and Xiu.</p>';

describe('readsAsChinese', () => {
  it('goes by the names in a book’s words, wherever its chapters are', () => {
    expect(readsAsChinese(flow('<p>It rained.</p>', NAMES))).toBe(true);
    expect(readsAsChinese(flow('<p>It rained.</p>'))).toBe(false);
  });

  it('reads no names from its tags', () => {
    expect(readsAsChinese(flow('<p class="Zhang Qin Xiu Zhou">It rained.</p>'))).toBe(false);
  });

  it('is no for a book of pictures', () => {
    expect(readsAsChinese({ kind: 'pdf', pages: 3 } as unknown as LoadedBook)).toBe(false);
  });

  it('looks at a long book’s first million letters, once', () => {
    const long = `<p>${'rain '.repeat(200_001)}</p>`;
    expect(readsAsChinese(flow(long, NAMES.repeat(300)))).toBe(false);
    const book = flow(NAMES);
    expect(readsAsChinese(book)).toBe(true);
    Object.assign(book, { sections: [] });
    expect(readsAsChinese(book)).toBe(true);
  });
});
