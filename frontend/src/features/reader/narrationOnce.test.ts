// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import type { AiVoicesResponse } from '@breader/shared/ai';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Loc, ViewHandle } from './FlowView';
import type { Sentence } from './narration';
import type { Cast } from './voice/cast';
import type { VoiceInfo } from './voice/catalog';
import type { Marks } from './voice/two';

/*
 * Reading aloud says each sentence once, in order, whatever goes wrong around it (narration.ts): a
 * voice that can't be had for a while, a page laid out again, and what changes by itself.
 */

vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
vi.stubGlobal('Worker', class {});
vi.stubGlobal('Audio', class {});
vi.mock('../../lib/api', () => ({ api: { onVia: () => () => {} } }));
vi.mock('../../data/sync', () => ({ hasKey: () => true, flush: async () => {}, record: () => {}, recordNow: () => undefined, serverAway: () => false }));
vi.mock('./again', () => ({ againAfter: () => 5 }));

/** Where the voice is, as each test has it. */
const place = vi.hoisted(() => ({ allowed: false, here: true, subs: new Set<() => void>(), state: { allowed: false } }));
vi.mock('./able', () => ({ checkDevice: async () => {}, useAble: () => ({ voice: place.here }), voiceHere: () => place.here }));
vi.mock('../../lib/handheld', () => ({ handheld: () => true }));
vi.mock('./voice/server', async () => {
  const { useSyncExternalStore } = await import('react');
  return {
    speechAllowed: () => place.state.allowed,
    serverHas: () => true,
    speechTold: async () => {},
    useSpeech: () => useSyncExternalStore((f) => { place.subs.add(f); return () => { place.subs.delete(f); }; }, () => place.state),
  };
});

/** What was said, and the end of what's being said now. */
const spoken: string[] = [];
const told: string[] = [];
let finish: () => void = () => {};
/** Whether each sentence asked for is still wanted. */
const wanted = new Map<string, () => boolean>();
/** How each sentence the browser's own voice says goes, from its first; past them it's said whole. */
const browserSays: string[] = [];
vi.mock('./voice/browser', () => ({
  browserVoiceFor: async () => ({ lang: 'cy' }),
  unlockBrowserVoice: () => {},
  sayInBrowser: (text: string) => {
    spoken.push(text.trim());
    const how = browserSays.shift();
    let end: (how: string) => void = () => {};
    const done = new Promise((r) => { end = r; });
    finish = () => end('ended');
    if (how) end(how);
    return { done, time: () => 0, stop: () => end('stopped'), refusal: null };
  },
}));
/** Settles once the voice is ready to read. */
let voiceReady = Promise.resolve();
/** The voice can't say these, this many more times. */
const cannot = new Map<string, number>();
vi.mock('./voice/speaker', () => ({
  failed: (why: string | null) => { if (why) told.push(why); }, hold: () => {}, letGoKeys: () => {}, release: () => {}, retry: () => {}, setLoudness: () => {}, showWaiting: () => {}, unlock: () => {},
  missingAll: async () => 0,
  prepare: () => voiceReady,
  synth: async (v: VoiceInfo, text: string, stillWanted: () => boolean) => {
    wanted.set(text.trim(), stillWanted);
    const left = cannot.get(text.trim()) ?? 0;
    if (left > 0) {
      cannot.set(text.trim(), left - 1);
      throw new Error('Away.');
    }
    return { v, text };
  },
  play: ({ text }: { text: string }) => {
    spoken.push(text.trim());
    let end: (how: string) => void = () => {};
    const done = new Promise((r) => { end = r; });
    finish = () => end('ended');
    return { done, time: () => 0, stop: () => end('stopped'), refusal: null };
  },
}));

const { useNarration } = await import('./narration');
const { aiPicks, castInSeries, castMarked, pickVoice, reshuffle, setCastOn, swapVoices } = await import('./voice/cast');
const { setVoicePrefs } = await import('./voice/prefs');
const { marksOf } = await import('./voice/two');

const TEXT = ['One.', 'Two.', 'Three.', 'Four.', 'Five.', 'Six.'];
const page = TEXT.map((text, i) => ({ section: 0, block: i, start: 0, end: text.length, text })) as unknown as Sentence[];
let sections: Record<number, Sentence[]> = {};
/** The blocks on the page on screen. */
let shown = { from: 0, to: 5 };
const reached: number[] = [];
let broken = false;
const listen = {
  at: () => 0,
  from: async () => (sections[0] ?? page).filter((s) => s.block >= shown.from),
  section: async (i: number) => {
    if (broken) throw new Error('Broken.');
    return sections[i] ?? null;
  },
  print: async () => 'p0',
  show: (s: Sentence) => s.block >= shown.from && s.block <= shown.to,
  onScreen: (s: Sentence) => s.block >= shown.from && s.block <= shown.to,
  clear: () => {},
  reach: (s: Sentence) => {
    reached.push(s.block);
    shown = { from: s.block, to: s.block + 2 };
  },
};
const view = { current: { listen } as unknown as ViewHandle };
const marksFor = (made: string): Marks => marksOf({ made, sections: ['p0'], narration: [], spans: [[0, 3, 0, 5, 'M']] } satisfies AiVoicesResponse);

let narration: ReturnType<typeof useNarration>;
let root: ReturnType<typeof createRoot>;
interface Now { marks?: Marks | null; loc?: Loc | null; lang?: string; chinese?: boolean }
let now: Now = {};
function Book({ marks = null, loc = null, lang = 'en', chinese = false }: Now) {
  narration = useNarration(view, true, loc, () => {}, { title: 'A' }, undefined, undefined, marks, 'b1', { book: { id: 'b1', source: 'upload', lang }, browser: lang !== 'en', isChinese: () => chinese, onOther: () => {}, onAsk: () => {} } as unknown as Parameters<typeof useNarration>[9]);
  return null;
}
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 150)); });
async function show(next: Now) {
  now = { ...now, ...next };
  await act(async () => root.render(createElement(Book, now)));
  await settle();
}
async function next() {
  finish();
  await settle();
}
/** Its marks say who's in the book, and the voices the AI picked for them. */
function cast(ai: Record<string, string>) {
  const ids = Object.keys(ai);
  castMarked('b1', { ids: new Map(ids.entries()), picks: new Map(ids.map((id, key) => [key, { phonon: ai[id] }])) });
}
/** A sync brings in the voices picked on the reader's other devices. */
function arrives(castVoices: Record<string, Record<string, string>>) {
  const settings = JSON.parse(localStorage.getItem('breader.reader.v1') ?? '{}') as Record<string, unknown>;
  localStorage.setItem('breader.reader.v1', JSON.stringify({ ...settings, castVoices }));
  window.dispatchEvent(new Event('breader:settings'));
}
const at = (block: number) => ({ section: 0, block, offset: 0 }) as Loc;
async function play() {
  await act(async () => narration.start());
  await settle();
}

beforeEach(async () => {
  spoken.length = 0;
  told.length = 0;
  reached.length = 0;
  cannot.clear();
  wanted.clear();
  browserSays.length = 0;
  voiceReady = Promise.resolve();
  broken = false;
  shown = { from: 0, to: 5 };
  sections = { 0: page };
  place.state = { allowed: false };
  setVoicePrefs({ mode: 'normal', count: { normal: 1, immersive: 1 }, noPov: 'F', rate: 1, server: true });
  arrives({});
  setCastOn(false);
  castInSeries('b1', null);
  cast({ someone: 'harper', other: 'miles' });
  now = { marks: null, loc: at(0) };
  root = createRoot(document.createElement('div'));
  await show({});
});
afterEach(() => act(() => root.unmount()));

const onServer = () => { place.state = { allowed: true }; };

describe('a Chinese name', () => {
  for (const [book, chinese, heard] of [['a Chinese book', true, 'Sher Yen bowed.'], ['any other', false, 'Shi Yan bowed.']] as const) {
    it(`in ${book} is given to the voice as “${heard}”`, async () => {
      sections = { 0: [{ ...page[0], text: 'Shi Yan bowed.' }] };
      await show({ chinese });
      await play();
      expect(spoken).toEqual([heard]);
    });
  }
});

describe('a sentence whose sound can’t be had for a while', () => {
  for (const where of ['the server', 'this device']) {
    it(`made ahead by ${where}, is asked for again once it’s reached, and none is said twice`, async () => {
      if (where === 'the server') onServer();
      await show({});
      cannot.set('Two.', 1);
      await play();
      for (let i = 1; i < TEXT.length; i++) await next();
      expect(spoken).toEqual(TEXT);
      expect(told).toEqual([]);
    });
  }

  it('on the server, stops there in the end, and play goes on from it, not from the one before', async () => {
    onServer();
    await show({});
    cannot.set('Three.', 3);
    await play();
    await next();
    await next();
    expect(narration.playing).toBe(false);
    expect(told).toHaveLength(1);
    expect(spoken).toEqual(['One.', 'Two.']);
    await play();
    expect(spoken).toEqual(['One.', 'Two.', 'Three.']);
  });

  it('here, a sentence the voice can never say is passed over', async () => {
    cannot.set('Two.', Infinity);
    await play();
    await next();
    await next();
    expect(spoken).toEqual(['One.', 'Three.', 'Four.']);
    expect(told).toEqual([]);
  });

  it('here, two in a row that come at the third try are both said', async () => {
    cannot.set('Two.', 2).set('Three.', 2);
    await play();
    await next();
    await next();
    expect(spoken).toEqual(['One.', 'Two.', 'Three.']);
  });

  it('here, a voice that dies after passing one over goes on from where it died', async () => {
    for (const text of ['Two.', 'Four.', 'Five.', 'Six.']) cannot.set(text, 3);
    await play();
    await next();
    await next();
    expect(narration.playing).toBe(false);
    await play();
    expect(spoken).toEqual(['One.', 'Three.', 'Four.']);
  });

  it('is no longer wanted once the reader pauses', async () => {
    await play();
    expect(wanted.get('Three.')!()).toBe(true);
    await act(async () => narration.toggle());
    expect(wanted.get('Three.')!()).toBe(false);
  });

  it('here, a voice that says nothing any more stops, and play goes on from the first one not said', async () => {
    for (const text of ['Two.', 'Three.', 'Four.']) cannot.set(text, 3);
    await play();
    await next();
    expect(narration.playing).toBe(false);
    expect(told).toHaveLength(1);
    await play();
    await next();
    expect(spoken).toEqual(['One.', 'Two.', 'Three.']);
  });
});

describe('paused while the voice is still being made ready', () => {
  it('goes on from its sentence, not from the top of the page', async () => {
    await play();
    await next();
    await next();
    await act(async () => narration.toggle());
    voiceReady = new Promise(() => {});
    await play();
    await act(async () => narration.toggle());
    expect(narration.where()?.text).toBe('Three.');
    voiceReady = Promise.resolve();
    await play();
    expect(spoken).toEqual(['One.', 'Two.', 'Three.', 'Three.']);
  });

  it('goes on from its sentence when a tap began it there', async () => {
    voiceReady = new Promise(() => {});
    await act(async () => narration.start(page[3]));
    await settle();
    await act(async () => narration.toggle());
    voiceReady = Promise.resolve();
    await play();
    expect(spoken).toEqual(['Four.']);
  });
});

describe('the browser’s own voice', () => {
  it('cut short by something else says the sentence again, and the ones after once', async () => {
    browserSays.push('stopped');
    await show({ lang: 'cy' });
    await play();
    await next();
    expect(spoken).toEqual(['One.', 'One.', 'Two.']);
  });

  it('that can say nothing stops, and play goes on from there', async () => {
    browserSays.push('stopped', 'stopped', 'stopped');
    await show({ lang: 'cy' });
    await play();
    expect(narration.playing).toBe(false);
    expect(told).toHaveLength(1);
    await play();
    await next();
    expect(spoken).toEqual(['One.', 'One.', 'One.', 'One.', 'Two.']);
  });
});

describe('the page', () => {
  it('laid out again with the voice past its end goes to the voice, which says nothing twice', async () => {
    await play();
    await next();
    await next();
    expect(spoken).toEqual(['One.', 'Two.', 'Three.']);
    // Turned sideways: the page starts at the same words, and holds fewer.
    shown = { from: 0, to: 1 };
    await show({ loc: at(0) });
    await settle();
    expect(spoken).toEqual(['One.', 'Two.', 'Three.']);
    expect(reached).toEqual([2]);
    await next();
    expect(spoken).toEqual(['One.', 'Two.', 'Three.', 'Four.']);
  });

  it('turned by the reader takes the voice with it', async () => {
    await play();
    shown = { from: 3, to: 5 };
    await show({ loc: at(3) });
    expect(spoken).toEqual(['One.', 'Four.']);
  });
});

describe('what changes by itself', () => {
  it('the server’s voice opening to the reader waits for the next sentence', async () => {
    await play();
    await act(async () => {
      onServer();
      place.subs.forEach((f) => f());
    });
    await settle();
    expect(spoken).toEqual(['One.']);
    await next();
    expect(spoken).toEqual(['One.', 'Two.']);
  });

  it('newer marks wait for the next sentence', async () => {
    setVoicePrefs({ count: { normal: 2, immersive: 2 } });
    await show({ marks: marksFor('a') });
    await play();
    await next();
    await show({ marks: marksFor('b') });
    expect(spoken).toEqual(['One.', 'Two.']);
    await show({ marks: null });
    expect(spoken).toEqual(['One.', 'Two.']);
    await next();
    expect(spoken).toEqual(['One.', 'Two.', 'Three.']);
  });

  it('the book’s series told, and told again, with voices picked by hand, waits for the next sentence', async () => {
    arrives({ b1: { someone: 'zoey' }, 'series:second': { someone: 'everly' } });
    await play();
    for (const series of ['first', 'second', null]) {
      await act(async () => castInSeries('b1', series));
      await settle();
    }
    expect(spoken).toEqual(['One.']);
    await next();
    expect(spoken).toEqual(['One.', 'Two.']);
  });

  it('newer marks with other voices from the AI, after one was picked, wait for the next sentence', async () => {
    pickVoice('b1', 'someone', 'phonon:zoey');
    await play();
    await act(async () => cast({ someone: 'zoey', other: 'miles' }));
    await settle();
    expect(spoken).toEqual(['One.']);
    await next();
    expect(spoken).toEqual(['One.', 'Two.']);
  });

  it('another book added to the series, with voices picked in it, waits for the next sentence', async () => {
    pickVoice('b2', 'someone', 'phonon:zoey');
    castInSeries('b1', 'saga');
    await play();
    await act(async () => castInSeries('b1', 'saga', ['b2']));
    await settle();
    expect(spoken).toEqual(['One.']);
    await next();
    expect(spoken).toEqual(['One.', 'Two.']);
  });

  it('voices picked on another device wait for the next sentence', async () => {
    await play();
    for (const voice of ['zoey', 'everly']) await act(async () => arrives({ b1: { someone: voice } }));
    await settle();
    expect(spoken).toEqual(['One.']);
    await next();
    expect(spoken).toEqual(['One.', 'Two.']);
  });

  it('voices picked on another device wait, though the reader just picked one here that changed nothing', async () => {
    await play();
    await act(async () => pickVoice('b1', 'someone', 'phonon:harper'));
    await act(async () => arrives({ b1: { someone: 'zoey' } }));
    await settle();
    expect(spoken).toEqual(['One.']);
  });

  it('marks that come at the chapter’s last sentence don’t have it said again', async () => {
    let more: (list: Sentence[]) => void = () => {};
    const second = [{ section: 1, block: 0, start: 0, end: 6, text: 'Seven.' }] as unknown as Sentence[];
    const coming = new Promise<Sentence[]>((r) => { more = r; });
    const real = listen.section;
    listen.section = async (i) => (i === 1 ? coming : real(i));
    setVoicePrefs({ count: { normal: 2, immersive: 2 } });
    await play();
    for (let i = 1; i < TEXT.length; i++) await next();
    expect(spoken).toEqual(TEXT);
    await show({ marks: marksFor('a') });
    await next();
    more(second);
    await settle();
    listen.section = real;
    expect(spoken).toEqual([...TEXT, 'Seven.']);
  });
});

describe('what the reader changes', () => {
  it('a new speed is heard at once, from the start of the sentence', async () => {
    await play();
    await act(async () => setVoicePrefs({ rate: 1.5 }));
    await settle();
    expect(spoken).toEqual(['One.', 'One.']);
  });

  const person = (id: string, voice: string) => ({ c: { id }, v: { key: `phonon:${voice}` } }) as Cast;
  const picked = () => pickVoice('b1', 'someone', 'phonon:zoey');
  const nothing = () => {};
  const PICKS: Array<[what: string, before: () => void, change: () => void]> = [
    ['a voice picked for someone', nothing, picked],
    ['two people’s voices swapped', nothing, () => swapVoices('b1', person('someone', 'harper'), person('other', 'miles'))],
    ['a reshuffle', nothing, () => reshuffle('b1', [{ key: 0, id: 'someone', name: 'Someone', kind: 'F', lines: 1, voice: null }], 'en')],
    ['going back to the AI’s picks', picked, () => aiPicks('b1')],
    ['Characters switched on', nothing, () => setCastOn(true)],
    ['Characters switched off', () => setCastOn(true), () => setCastOn(false)],
  ];
  for (const [what, before, change] of PICKS) {
    it(`${what} is too`, async () => {
      before();
      await play();
      await act(async () => change());
      await settle();
      expect(spoken).toEqual(['One.', 'One.']);
    });
  }

  it('Read on server switched off is too', async () => {
    onServer();
    await show({});
    await play();
    await act(async () => setVoicePrefs({ server: false }));
    await settle();
    expect(spoken).toEqual(['One.', 'One.']);
  });
});

it('a chapter that can’t be read stops the voice, which never shows as reading and says nothing', async () => {
  const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
  await play();
  broken = true;
  for (let i = 1; i < TEXT.length; i++) await next();
  await next();
  expect(narration.playing).toBe(false);
  errors.mockRestore();
});
