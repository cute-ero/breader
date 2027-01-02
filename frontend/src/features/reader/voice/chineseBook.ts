import { isChineseBook } from '@breader/shared/chinese-names';
import type { LoadedBook } from '../../../books/types';

/*
 * Whether an English book is a Chinese one, as its names tell (shared/src/chinese-names.ts). Looked at
 * once, as a voice first reads it: in a Chinese book more words are names, and are said so.
 */

/** The letters looked at: a few hundred pages are enough to tell. */
const LOOKED_AT = 1_000_000;

const told = new WeakMap<LoadedBook, boolean>();

function look(book: LoadedBook): boolean {
  if (book.kind !== 'flow') return false;
  let words = '';
  for (const section of book.sections) {
    if (words.length >= LOOKED_AT) break;
    words += ` ${section.html.replace(/<[^>]*>|&\w+;/g, ' ')}`;
  }
  return isChineseBook(words);
}

export function readsAsChinese(book: LoadedBook): boolean {
  let chinese = told.get(book);
  if (chinese === undefined) {
    chinese = look(book);
    told.set(book, chinese);
  }
  return chinese;
}
