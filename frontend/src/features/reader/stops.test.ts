// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from 'vitest';
import type { Sentence } from './narration';
import { keepStop, readPast, stopIn } from './stops';

/* Where the voice stopped in a book, and whether it read on past the page while nobody saw it (stops.ts). */

const s = { section: 0, block: 1, start: 0, end: 4, text: 'One.' } as Sentence;
const NOW = 1_000_000;

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ now: NOW });
});

function keepWhile(hidden: boolean) {
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(hidden);
  keepStop('b', { s, at: 0 });
  return stopIn('b');
}

it('the voice read on past a page last seen before its stop was kept, with the phone locked', () => {
  const stop = keepWhile(true);
  expect(stop).toMatchObject({ s, at: 0 });
  expect(readPast(stop, NOW - 1)).toBe(true);
});

it('a page seen since stays where it is', () => {
  expect(readPast(keepWhile(true), NOW)).toBe(false);
  expect(readPast(keepWhile(true), NOW + 1)).toBe(false);
});

it('a page the reader could see as the voice stopped stays too', () => {
  expect(readPast(keepWhile(false), NOW - 1)).toBe(false);
});

it('a book with no stop, or one kept before this was said, stays', () => {
  expect(readPast(stopIn('b'), 0)).toBe(false);
  localStorage.setItem('breader.stops.v1', JSON.stringify({ b: { s, at: 0, t: NOW } }));
  expect(readPast(stopIn('b'), 0)).toBe(false);
});
