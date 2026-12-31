// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Loc, ViewHandle } from './FlowView';
import type { Sentence } from './narration';

/* The light goes over each sentence once (pacing.ts), as the voice does (narrationOnce.test.ts). */

vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
vi.mock('../../lib/api', () => ({ api: { onVia: () => () => {} } }));
vi.mock('../../data/sync', () => ({ hasKey: () => true, flush: async () => {}, recordNow: () => undefined }));

const { usePacing } = await import('./pacing');

const TEXT = ['One is long enough.', 'Two is long enough.', 'Three is long enough.', 'Four is long enough.'];
const page = TEXT.map((text, block) => ({ section: 0, block, start: 0, end: text.length, text })) as Sentence[];
/** The blocks on the page on screen. */
let shown = { from: 0, to: 3 };
const reached: number[] = [];
const listen = {
  at: () => 0,
  from: async () => page.filter((s) => s.block >= shown.from),
  section: async () => page,
  show: (s: Sentence) => s.block >= shown.from && s.block <= shown.to,
  onScreen: (s: Sentence) => s.block >= shown.from && s.block <= shown.to,
  clear: () => {},
  reach: (s: Sentence) => { reached.push(s.block); },
};
const view = { current: { listen } as unknown as ViewHandle };

let pacing: ReturnType<typeof usePacing>;
let root: ReturnType<typeof createRoot>;
function Page({ loc }: { loc: Loc }) {
  pacing = usePacing(view, true, loc);
  return null;
}
const show = (block: number, offset = 0) => act(async () => {
  root.render(createElement(Page, { loc: { section: 0, block, offset } as Loc }));
  await new Promise((r) => setTimeout(r, 50));
});

beforeEach(async () => {
  shown = { from: 0, to: 3 };
  reached.length = 0;
  root = createRoot(document.createElement('div'));
  await show(0);
  await act(async () => pacing.begin(page[2]));
});
afterEach(() => act(() => root.unmount()));

it('the page laid out again with the light past its end goes to the light, which goes on from there', async () => {
  // Turned sideways: the page starts at the same words, and holds fewer.
  shown = { from: 0, to: 1 };
  await show(0);
  expect(pacing.current()?.s.text).toBe(TEXT[2]);
  expect(reached).toEqual([2]);
});

it('a page turned by the reader takes the light with it', async () => {
  shown = { from: 3, to: 3 };
  await show(3);
  expect(pacing.current()?.s.text).toBe(TEXT[3]);
  expect(reached).toEqual([]);
});

it('a page turned, then laid out again, goes to the light', async () => {
  shown = { from: 1, to: 3 };
  await show(1);
  shown = { from: 1, to: 1 };
  await show(1);
  expect(pacing.current()?.s.text).toBe(TEXT[2]);
  expect(reached).toEqual([2]);
});

it('a page turned inside one long paragraph takes the light with it', async () => {
  shown = { from: 3, to: 3 };
  await show(0, 5);
  expect(pacing.current()?.s.text).toBe(TEXT[3]);
  expect(reached).toEqual([]);
});
