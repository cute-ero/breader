import { readLocal, writeLocal } from '../../lib/store';
import type { Sentence } from './narration';

/*
 * Where the light or the voice last stopped in each book, on this device, `at` characters into the
 * sentence: the first Begin after opening a book offers Continue from there (Reader.tsx). The book
 * itself opens on the page it was left at, which syncs; this is the sentence on that page. Kept for
 * the 200 books stopped in most recently.
 */

export interface Stop {
  s: Sentence;
  at: number;
}

const KEY = 'breader.stops.v1';
const MOST = 200;

export interface Kept extends Stop {
  /** When it was kept. */
  t: number;
  /** Nobody could see the page then (a locked phone): the voice may have read on past it. */
  unseen?: boolean;
}

type Stops = Record<string, Kept>;

export const stopIn = (bookId: string): Kept | null => readLocal<Stops>(KEY, {})[bookId] ?? null;

/** Whether the voice read on past the page unseen, and the page, last read at `seenAt`, never caught up. */
export function readPast(stop: Kept | null, seenAt: number): boolean {
  if (!stop?.unseen) return false;
  return stop.t > seenAt;
}

export function keepStop(bookId: string, { s, at }: Stop) {
  const all = readLocal<Stops>(KEY, {});
  all[bookId] = { s: { section: s.section, block: s.block, start: s.start, end: s.end, text: s.text }, at, t: Date.now(), unseen: document.hidden };
  const ids = Object.keys(all);
  if (ids.length > MOST) for (const old of ids.sort((a, b) => all[a].t - all[b].t).slice(0, ids.length - MOST)) delete all[old];
  writeLocal(KEY, all);
}
