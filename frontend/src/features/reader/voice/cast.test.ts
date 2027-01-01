// @vitest-environment jsdom
import type { AiVoicesResponse } from '@breader/shared/ai';
import { CAST_COLORS } from '@breader/shared/ai';
import { withoutTimes, withPrefs } from '@breader/shared/prefs';
import { PREFS_CHARS } from '@breader/shared/limits';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BookColor } from '../../../data/colors';
import type { Cast, Character } from './cast';

/*
 * The colours and the voices of a book's people (cast.ts): given by the server with the voice marks, the
 * same however far the reader is and on every device, but for the ones picked by hand, which are synced.
 */

let away = false;
/** What a sync brings in from the reader's other devices. */
let arrives: () => void = () => {};
const sent: Array<Record<string, unknown>> = [];
vi.mock('../../../data/sync', () => ({
  record: (m: { prefs: Record<string, unknown> }) => { sent.push(m.prefs); },
  flush: async () => { arrives(); },
  serverAway: () => away,
}));
vi.mock('../ai', () => ({ keptCast: () => null, loadCast: async () => null }));
vi.mock('./speaker', () => ({ playSample: () => null }));

const SETTINGS = 'breader.reader.v1';
const CAST = 'breader.cast.v3';
/** The settings the server keeps, for `use`. */
let server: Record<string, unknown> = {};
const settings = () => JSON.parse(localStorage.getItem(SETTINGS) ?? '{}') as Record<string, unknown>;

/** The app as it starts on a device where this is kept. */
async function device(kept: Record<string, unknown> = {}) {
  for (const [key, value] of Object.entries(kept)) localStorage.setItem(key, JSON.stringify(value));
  vi.resetModules();
  const { marksOf } = await import('./two');
  return { ...await import('./cast'), marksOf };
}

/** A book's marks, its people by key: each one's id, the lines they say in all, and the colour given. */
function marks(people: Array<[id: string, lines: number, color?: number]>, colors = true): AiVoicesResponse {
  const who = people.flatMap(([, lines], key) => Array.from({ length: lines }, () => key));
  const given: Array<[number, number]> = [];
  for (const [key, [, , n]] of people.entries()) if (n !== undefined) given.push([key, n]);
  return {
    made: 'a',
    sections: ['1:0'],
    narration: [],
    spans: who.map((_, i) => [0, i, 0, 1, 'F']),
    who,
    ids: people.map(([id], key) => [key, id]),
    ...(colors ? { colors: given } : {}),
  };
}

/** The four's colours, in their order. */
const inBook = (colors: Map<string, BookColor | null>) => ['lead', 'friend', 'foe', 'passer'].map((id) => colors.get(id));

const person = (id: string, color: BookColor | null) => ({ c: { id } as Character, color }) as Cast;
/** A lead, a friend, a foe the reader meets late, and a passer-by with no colour of their own. */
const BOOK = marks([['lead', 9, 0], ['friend', 5, 1], ['foe', 7, 2], ['passer', 1]]);

beforeEach(() => {
  localStorage.clear();
  sent.length = 0;
  away = false;
  arrives = () => {};
  server = {};
});

describe('a book’s colours', () => {
  it('are the ones the server gave, for the faces and the lines alike', async () => {
    const { colorsOf, castColors, marksOf } = await device();
    const given = marksOf(BOOK);
    expect([...colorsOf('b', given)]).toEqual([['lead', 'ochre'], ['friend', 'teal'], ['foe', 'plum'], ['passer', null]]);
    expect([...castColors('b', given)]).toEqual([[0, 'ochre'], [1, 'teal'], [2, 'plum']]);
  });

  it('are none until the marks are in, so none changes as they come', async () => {
    const { colorsOf } = await device();
    expect(colorsOf('b', null).size).toBe(0);
  });

  it('are as many as the server gives numbers for, none of them hers or his at first', async () => {
    const { castable, COLOR_ORDER } = await device();
    const { TWO_COLORS } = await import('../settings');
    expect(castable(TWO_COLORS)).toEqual(COLOR_ORDER.slice(0, CAST_COLORS));
  });

  it('go to who says most in the whole book where the server gave none', async () => {
    const { colorsOf, marksOf } = await device();
    const given = marksOf(marks([['passer', 1], ['lead', 9], ['foe', 7]], false));
    expect([...colorsOf('b', given)]).toEqual([['passer', 'plum'], ['lead', 'ochre'], ['foe', 'teal']]);
    const crowd = marksOf(marks(Array.from({ length: 9 }, (_, i) => [`p${i}`, 9 - i]), false));
    expect(crowd.colors.size).toBe(8);
    expect(crowd.colors.has('p8')).toBe(false);
  });

  it('are never hers or his, and only the one whose colour that was gets another', async () => {
    const { colorsOf, marksOf } = await device();
    const given = marksOf(BOOK);
    const with2 = (F: BookColor, M: BookColor) => ['lead', 'friend', 'foe'].map((id) => colorsOf('b', given, undefined, { F, M }).get(id));
    expect(with2('teal', 'sky')).toEqual(['ochre', 'rose', 'plum']);
    expect(with2('teal', 'ochre')).toEqual(['sky', 'rose', 'plum']);
    expect(with2('ochre', 'rose')).toEqual(['sky', 'teal', 'plum']);
    expect(with2('sky', 'plum')).toEqual(['ochre', 'teal', 'rose']);
  });
});

describe('a colour picked by hand', () => {
  it('goes to the synced settings, for the whole series', async () => {
    const { castInSeries, colorsOf, marksOf, pickColor } = await device();
    const given = marksOf(BOOK);
    castInSeries('one', 'saga');
    castInSeries('two', 'saga');
    pickColor('one', given, 'lead', 'moss');
    expect(withoutTimes(sent[sent.length - 1])).toEqual({ castColors: { 'series:saga': { lead: 'moss' } } });
    expect(colorsOf('two', given).get('lead')).toBe('moss');
    expect(colorsOf('other', given).get('lead')).toBe('ochre');
  });

  it('leaves the ones picked in other series', async () => {
    const { colorsOf, marksOf, pickColor } = await device();
    const given = marksOf(BOOK);
    pickColor('one', given, 'lead', 'moss');
    pickColor('other', given, 'lead', 'sage');
    expect(colorsOf('one', given).get('lead')).toBe('moss');
    expect(colorsOf('other', given).get('lead')).toBe('sage');
  });

  it('is kept last, as the first go when the settings get too long', async () => {
    const { marksOf, pickColor } = await device();
    const given = marksOf(BOOK);
    for (const book of ['one', 'other', 'one']) pickColor(book, given, 'lead', 'moss');
    expect(Object.keys(settings().castColors as object)).toEqual(['other', 'one']);
  });

  it('shows on another device as it syncs', async () => {
    const { colorsOf, marksOf } = await device();
    const given = marksOf(BOOK);
    localStorage.setItem(SETTINGS, JSON.stringify({ castColors: { b: { lead: 'moss' } } }));
    window.dispatchEvent(new Event('breader:settings'));
    expect(colorsOf('b', given).get('lead')).toBe('moss');
  });

  it('counts still once the book is put in a series', async () => {
    const { castInSeries, colorsOf, marksOf, pickColor } = await device();
    const given = marksOf(BOOK);
    pickColor('b', given, 'lead', 'moss');
    castInSeries('b', 'saga');
    expect(colorsOf('b', given).get('lead')).toBe('moss');
  });

  it('that someone not met yet had gives them the one given up, and moves nobody else', async () => {
    const { colorsOf, marksOf, pickColor } = await device();
    const given = marksOf(BOOK);
    pickColor('b', given, 'lead', 'plum');
    expect(inBook(colorsOf('b', given))).toEqual(['plum', 'teal', 'ochre', null]);
    pickColor('b', given, 'passer', 'teal');
    expect(inBook(colorsOf('b', given))).toEqual(['plum', 'clay', 'ochre', 'teal']);
  });

  it('that someone was given in another book gives them one nobody has', async () => {
    const { castInSeries, colorsOf, marksOf, pickColor } = await device();
    castInSeries('one', 'saga');
    castInSeries('two', 'saga');
    pickColor('one', marksOf(marks([['lead', 9, 0]])), 'lead', 'teal');
    expect(inBook(colorsOf('two', marksOf(BOOK)))).toEqual(['teal', 'ochre', 'plum', null]);
  });

  it('swaps with someone else’s, also for none', async () => {
    const { colorsOf, marksOf, swapColors } = await device();
    const given = marksOf(BOOK);
    swapColors('b', person('lead', 'ochre'), person('friend', 'teal'));
    expect(inBook(colorsOf('b', given))).toEqual(['teal', 'ochre', 'plum', null]);
    swapColors('b', person('passer', null), person('foe', 'plum'));
    expect(inBook(colorsOf('b', given))).toEqual(['teal', 'ochre', null, 'plum']);
  });
});

describe('colours picked before they were synced', () => {
  const old = { on: true, colors: { 'book:b': { lead: 'moss', foe: null }, 'series:saga': { lead: 'clay' } } };

  it('show at once, and go to the settings after what other devices picked is in', async () => {
    const { colorsOf, marksOf, settlePicks } = await device({ [CAST]: old });
    const given = marksOf(BOOK);
    expect(inBook(colorsOf('b', given))).toEqual(['moss', 'teal', null, null]);
    arrives = () => { localStorage.setItem(SETTINGS, JSON.stringify({ theme: 'dusk', castColors: { b: { lead: 'sage' } } })); };
    await settlePicks('b');
    const castColors = { b: { lead: 'sage', foe: null }, 'series:saga': { lead: 'clay' } };
    expect(withoutTimes(settings())).toEqual({ theme: 'dusk', castColors });
    expect(sent.map((prefs) => withoutTimes(prefs))).toEqual([{ castColors }]);
    // Once: the next start has none left.
    const kept = JSON.parse(localStorage.getItem(CAST)!) as typeof old;
    expect(kept.colors).toEqual({});
    const again = await device();
    await again.settlePicks('b');
    expect(sent).toHaveLength(1);
    expect(again.colorsOf('b', again.marksOf(BOOK)).get('lead')).toBe('sage');
  });

  it('wait here while the server is away', async () => {
    const { colorsOf, marksOf, settlePicks, setCastOn } = await device({ [CAST]: old });
    away = true;
    await settlePicks('b');
    setCastOn(false);
    expect(sent).toEqual([]);
    expect(colorsOf('b', marksOf(BOOK)).get('lead')).toBe('moss');
    expect((JSON.parse(localStorage.getItem(CAST)!) as typeof old).colors).toEqual(old.colors);
  });
});

describe('colours picked in a book before it was in the series', () => {
  /** Two volumes of a series, the first with these picked while it was alone, on a device that has synced. */
  async function volumes(castColors: Record<string, Record<string, BookColor | null>>) {
    const app = await device({ [SETTINGS]: { theme: 'dusk', castColors } });
    app.castInSeries('two', 'saga', ['one']);
    return { ...app, given: app.marksOf(BOOK) };
  }

  it('show in the others at once, and are put with the series’ own, once', async () => {
    const { colorsOf, given, settlePicks } = await volumes({ one: { lead: 'moss' } });
    expect(inBook(colorsOf('two', given))).toEqual(['moss', 'teal', 'plum', null]);
    await settlePicks('two');
    const castColors = { one: { lead: 'moss' }, 'series:saga': { lead: 'moss' } };
    expect(sent.map((prefs) => withoutTimes(prefs))).toEqual([{ castColors }]);
    // Last, so they aren't the first to go when the settings get too long.
    expect(Object.keys(sent[0].castColors as object)).toEqual(['one', 'series:saga']);
    await settlePicks('two');
    expect(sent).toHaveLength(1);
  });

  it('leave another tab’s picks alone as a book of the series is opened again', async () => {
    const { castInSeries } = await volumes({});
    const theirs = JSON.stringify({ picks: { 'series:saga': { lead: { phonon: 'phonon:everly' } } } });
    localStorage.setItem(CAST, theirs);
    castInSeries('two', 'saga', ['one', 'three']);
    expect(localStorage.getItem(CAST)).toBe(theirs);
  });

  it('send nothing, and wait for no sync, when there are none', async () => {
    const synced = vi.fn();
    arrives = synced;
    const { castInSeries, settlePicks } = await volumes({ 'series:saga': { lead: 'moss' }, other: { foe: 'clay' } });
    await settlePicks('two');
    castInSeries('alone', null, ['']);
    await settlePicks('alone');
    castInSeries('other', null, ['']);
    await settlePicks('other');
    expect(sent).toEqual([]);
    expect(synced).not.toHaveBeenCalled();
  });

  it('give way to the series’ own, also one another device picked meanwhile', async () => {
    const { colorsOf, given, settlePicks } = await volumes({ one: { lead: 'moss', foe: 'clay' }, 'series:saga': { lead: 'sage' } });
    expect(inBook(colorsOf('two', given))).toEqual(['sage', 'teal', 'clay', null]);
    arrives = () => { localStorage.setItem(SETTINGS, JSON.stringify({ castColors: { one: { lead: 'moss', foe: 'clay' }, 'series:saga': { lead: 'indigo' } } })); };
    await settlePicks('two');
    expect(sent.map((prefs) => withoutTimes(prefs))).toEqual([{ castColors: { one: { lead: 'moss', foe: 'clay' }, 'series:saga': { lead: 'indigo', foe: 'clay' } } }]);
  });

  it('are not sent again when another device did meanwhile, nor while the server is away', async () => {
    const one = { lead: 'moss' } as const;
    const { colorsOf, given, settlePicks } = await volumes({ one });
    away = true;
    await settlePicks('two');
    away = false;
    arrives = () => { localStorage.setItem(SETTINGS, JSON.stringify({ castColors: { one, 'series:saga': one } })); };
    // Another tab's, left as it is.
    const theirs = JSON.stringify({ on: true });
    localStorage.setItem(CAST, theirs);
    await settlePicks('two');
    expect(sent).toEqual([]);
    expect(localStorage.getItem(CAST)).toBe(theirs);
    expect(colorsOf('two', given).get('lead')).toBe('moss');
  });

  it('never give two people one colour, and settle it the same way in every volume', async () => {
    const { castInSeries, colorsOf, given, settlePicks } = await volumes({ one: { friend: 'moss' }, two: { lead: 'moss', foe: null } });
    castInSeries('one', 'saga', ['two']);
    const settled = ['ochre', 'moss', null, null];
    expect(inBook(colorsOf('one', given))).toEqual(settled);
    expect(inBook(colorsOf('two', given))).toEqual(settled);
    await settlePicks('two');
    expect(sent[0].castColors).toHaveProperty('series:saga', { friend: 'moss', foe: null });
    expect(inBook(colorsOf('two', given))).toEqual(settled);
    await settlePicks('one');
    expect(sent).toHaveLength(1);
  });

  it('can be none for more than one', async () => {
    const { colorsOf, given } = await volumes({ one: { lead: null, foe: null } });
    expect(inBook(colorsOf('two', given))).toEqual([null, 'teal', null, null]);
  });

  it('move someone given that colour in the next volume to one nobody has', async () => {
    const { colorsOf, given } = await volumes({ one: { lead: 'plum' } });
    expect(inBook(colorsOf('two', given))).toEqual(['plum', 'teal', 'ochre', null]);
  });

  it('leave the sentence being read as it is', async () => {
    const { castInSeries, castNow, castSig, settlePicks } = await volumes({ one: { lead: 'moss' } });
    const before = castSig(castNow(), 'two');
    await settlePicks('two');
    castInSeries('two', 'saga', ['one', 'three']);
    expect(sent).toHaveLength(1);
    expect(castSig(castNow(), 'two')).toBe(before);
  });
});

/** Someone in the book, with the voice the AI picked for them. */
const someone = (id: string, ai: string | null = 'everly'): Character => ({ key: 0, id, name: id, kind: 'F', lines: 1, voice: ai === null ? null : { phonon: ai } });
/** The lead, the friend and the foe, as the AI has them read. */
const THREE = [someone('lead', 'everly'), someone('friend', 'hadley'), someone('foe', 'delia')];
const AI = ['everly', 'hadley', 'delia'];

type App = Awaited<ReturnType<typeof device>>;
/** The ids of the voices that read them in a book. */
const readBy = (app: App, book: string, people = THREE) => app.castOf(book, people, null, 'phonon', 'en').map((x) => x.v.key.replace('phonon:', ''));
/** Marks that say who's in a book, and who the AI picked to read them. */
const markedWith = (people: Character[]) => ({
  ids: new Map(people.map((c, key) => [key, c.id])),
  picks: new Map(people.flatMap((c, key) => (c.voice ? [[key, c.voice as { phonon: string }] as const] : []))),
});

describe('voices picked by hand', () => {
  it('are synced as a voice’s id for each person, and swap', async () => {
    const app = await device({ [CAST]: { on: true } });
    app.pickVoice('one', 'lead', 'phonon:zoey');
    const [lead, friend] = app.castOf('one', THREE, null, 'phonon', 'en');
    app.swapVoices('one', lead, friend);
    expect(readBy(app, 'one')).toEqual(['hadley', 'zoey', 'delia']);
    expect(withoutTimes(settings())).toEqual({ castVoices: { one: { lead: 'hadley', friend: 'zoey' } } });
    // Whether Characters is on stays here.
    expect(app.castNow().on).toBe(true);
    expect(JSON.stringify(sent)).not.toContain('"on"');
  });

  it('are the same once the book is in a series, in it and in its other books, and are put with the series’ own', async () => {
    const app = await device({ [SETTINGS]: { castVoices: { one: { lead: 'zoey' }, two: { lead: 'delia', foe: 'hadley' } } } });
    for (const [book, mate] of [['two', 'one'], ['one', 'two']]) {
      app.castInSeries(book, 'saga', [mate]);
      expect(readBy(app, book)).toEqual(['zoey', 'hadley', 'hadley']);
    }
    await app.settlePicks('two');
    expect(settings()).toMatchObject({ castVoices: { 'series:saga': { lead: 'zoey', foe: 'hadley' } } });
    await app.settlePicks('one');
    expect(sent).toHaveLength(1);
    expect(readBy(app, 'one')).toEqual(['zoey', 'hadley', 'hadley']);
  });

  it('may be one voice for two people', async () => {
    const app = await device({ [SETTINGS]: { castVoices: { one: { lead: 'zoey', friend: 'zoey' } } } });
    app.castInSeries('two', 'saga', ['one']);
    expect(readBy(app, 'two')).toEqual(['zoey', 'zoey', 'delia']);
  });

  it('read everyone in the book aloud, met or not', async () => {
    const app = await device({ [SETTINGS]: { castVoices: { one: { foe: 'zoey' } } } });
    app.castInSeries('two', 'saga', ['one']);
    const read = app.castVoices('two', 'phonon', markedWith(THREE), 'en');
    expect([...read.values()].map((v) => v.key)).toEqual(['phonon:everly', 'phonon:hadley', 'phonon:zoey']);
  });
});

describe('voices reshuffled', () => {
  it('are others each time, in every book of the series, with what was picked by hand over', async () => {
    const app = await device({ [SETTINGS]: { castVoices: { 'series:saga': { friend: 'zoey' }, one: { lead: 'zoey', passer: 'zoey' } } } });
    app.castInSeries('two', 'saga', ['one']);
    app.castInSeries('one', 'saga', ['two']);
    expect(app.reshuffled('two')).toBe(false);
    const seen = [AI.join()];
    for (let i = 0; i < 3; i += 1) {
      app.reshuffle('two', THREE, 'en');
      const now = readBy(app, 'two');
      expect(new Set(now).size).toBe(3);
      expect(seen).not.toContain(now.join());
      expect(readBy(app, 'one')).toEqual(now);
      seen.push(now.join());
    }
    expect(app.reshuffled('one')).toBe(true);
    // Last, so it's the last to go when the settings get too long.
    expect(Object.keys(settings().castVoices as object).slice(-1)).toEqual(['series:saga']);
    // Someone the reshuffle never met is the AI's again.
    expect(readBy(app, 'one', [someone('passer')])).toEqual(['everly']);
  });

  it('in a book alone go with it into a series, and can go back there', async () => {
    const app = await device();
    app.reshuffle('one', THREE, 'en');
    const now = readBy(app, 'one');
    app.castInSeries('two', 'saga', ['one']);
    expect(readBy(app, 'two')).toEqual(now);
    expect(app.reshuffled('two')).toBe(true);
    await app.settlePicks('two');
    app.aiPicks('two');
    expect(readBy(app, 'two')).toEqual(AI);
    expect(app.reshuffled('two')).toBe(false);
    app.castInSeries('one', 'saga', ['two']);
    expect(readBy(app, 'one')).toEqual(AI);
    // The next one is another again.
    app.reshuffle('two', THREE, 'en');
    expect(readBy(app, 'two')).not.toEqual(now);
  });

  it('in a book of no series are kept by it alone', async () => {
    const app = await device();
    app.castInSeries('one', null, ['']);
    app.reshuffle('one', THREE, 'en');
    app.aiPicks('one');
    expect(withoutTimes(settings())).toEqual({ castVoices: { one: { round: 2 } } });
  });

  it('many times in a book alone leave the series’ own to be started over from its first', async () => {
    const app = await device({ [SETTINGS]: { castVoices: { one: { lead: 'zoey', round: 5 } } } });
    app.castInSeries('two', 'saga', ['one']);
    await app.settlePicks('two');
    expect(settings()).toMatchObject({ castVoices: { 'series:saga': { lead: 'zoey' } } });
    expect(JSON.stringify(settings())).not.toMatch(/saga":{[^}]*round/);
  });

  it('hand out the ones the AI picked none for another way too', async () => {
    const app = await device();
    const unread = [someone('lead', null), someone('friend', null)];
    const before = readBy(app, 'one', unread);
    app.reshuffle('one', [someone('foe')], 'en');
    expect(readBy(app, 'one', unread)).not.toEqual(before);
  });

  it('take little of the settings, for a series of 100 people', async () => {
    const app = await device();
    const people = Array.from({ length: 100 }, (_, i) => someone(`${i}`.padStart(12, 'a')));
    app.castInSeries('one', 'saga', ['two', 'three']);
    app.reshuffle('one', people, 'en');
    expect(JSON.stringify(settings().castVoices).length).toBeLessThan(PREFS_CHARS / 12);
  });
});

describe('picks on two devices', () => {
  const devices = new Map<string, Record<string, string>>();
  let using = '';
  /** Takes up a device where it was left, with what the server has, unless it's offline. */
  async function use(name: string, { offline = false, kept = {} }: { offline?: boolean; kept?: Record<string, unknown> } = {}) {
    if (using) devices.set(using, { ...localStorage });
    using = name;
    localStorage.clear();
    for (const [key, value] of Object.entries(devices.get(name) ?? {})) localStorage.setItem(key, value);
    away = offline;
    arrives = () => {
      if (away) return;
      for (const prefs of sent.splice(0)) server = withPrefs(server, prefs);
      localStorage.setItem(SETTINGS, JSON.stringify({ ...settings(), ...server }));
    };
    arrives();
    const app = await device(kept);
    app.castInSeries('one', 'saga', ['two']);
    app.castInSeries('two', 'saga', ['one']);
    return app;
  }
  beforeEach(() => {
    devices.clear();
    using = '';
  });

  it('are the same, picked, reshuffled and back to the AI’s', async () => {
    let app = await use('phone');
    app.pickVoice('one', 'lead', 'phonon:zoey');
    app = await use('laptop');
    expect(readBy(app, 'two')).toEqual(['zoey', 'hadley', 'delia']);
    app.reshuffle('two', THREE, 'en');
    const now = readBy(app, 'two');
    app = await use('phone');
    expect(readBy(app, 'one')).toEqual(now);
    app.aiPicks('one');
    app = await use('laptop');
    expect(readBy(app, 'two')).toEqual(AI);
    expect(app.reshuffled('two')).toBe(false);
  });

  it('stay the AI’s though a device that was away comes back with older ones, and sends them', async () => {
    let app = await use('phone');
    app.pickVoice('one', 'lead', 'phonon:zoey');
    app = await use('laptop');
    app = await use('phone');
    app.aiPicks('two');
    arrives();
    // Away, the laptop still has the old pick, and sends it with everything else as it comes back.
    app = await use('laptop', { offline: true });
    expect(readBy(app, 'one')[0]).toBe('zoey');
    app.pickVoice('one', 'foe', 'phonon:zoey');
    for (const name of ['laptop', 'phone', 'laptop']) {
      app = await use(name);
      await app.settlePicks('two');
      expect(readBy(app, 'one')).toEqual(AI);
      expect(readBy(app, 'two')).toEqual(AI);
    }
  });

  it('stay the AI’s though another device has ones from before they were synced', async () => {
    const old = { on: true, picks: { 'book:one': { lead: { phonon: 'phonon:zoey' } }, 'series:saga': { foe: { phonon: 'phonon:zoey' } } }, dealt: { 'book:two': { friend: { phonon: 'phonon:zoey' } } }, seeds: { 'book:two': 4 } };
    let app = await use('phone', { kept: { [CAST]: old } });
    await app.settlePicks('one');
    expect(readBy(app, 'two')).toEqual(['zoey', 'zoey', 'zoey']);
    app.aiPicks('one');
    app = await use('laptop', { kept: { [CAST]: old } });
    expect(readBy(app, 'two')).toEqual(AI);
    await app.settlePicks('two');
    for (const name of ['phone', 'laptop']) {
      app = await use(name);
      expect(readBy(app, 'one')).toEqual(AI);
      expect(readBy(app, 'two')).toEqual(AI);
    }
  });

  it('are the one picked last for someone, and both devices’ for others', async () => {
    let app = await use('phone');
    app.pickVoice('one', 'lead', 'phonon:zoey');
    app = await use('laptop');
    app.pickVoice('two', 'lead', 'phonon:delia');
    app.pickVoice('two', 'friend', 'phonon:zoey');
    app = await use('phone');
    expect(readBy(app, 'one')).toEqual(['delia', 'zoey', 'delia']);
  });

  it('keep the colours of both, also one picked while the other was away and sent its own after', async () => {
    let app = await use('laptop');
    app = await use('phone');
    app.pickColor('one', app.marksOf(BOOK), 'lead', 'moss');
    arrives();
    app = await use('laptop', { offline: true });
    app.pickColor('two', app.marksOf(BOOK), 'foe', 'clay');
    for (const name of ['laptop', 'phone']) {
      app = await use(name);
      expect(inBook(app.colorsOf('one', app.marksOf(BOOK)))).toEqual(['moss', 'teal', 'clay', null]);
    }
  });

  it('can be picked again after, by hand', async () => {
    let app = await use('phone');
    app.reshuffle('one', THREE, 'en');
    app.aiPicks('one');
    app.pickVoice('one', 'foe', 'phonon:zoey');
    app = await use('laptop');
    expect(readBy(app, 'two')).toEqual(['everly', 'hadley', 'zoey']);
    expect(app.reshuffled('two')).toBe(false);
  });

  it('stay as they are though an old app sends all the settings it holds', async () => {
    let app = await use('phone');
    app.pickVoice('one', 'lead', 'phonon:zoey');
    app = await use('laptop');
    // An app from before keeps the setting as it came, and its own picks where only it looks.
    const held = settings();
    app = await use('phone');
    app.reshuffle('one', THREE, 'en');
    const now = readBy(app, 'one');
    arrives();
    server = withPrefs(server, { ...held, theme: 'dusk' });
    app = await use('phone');
    expect(server.theme).toBe('dusk');
    expect(readBy(app, 'one')).toEqual(now);
  });
});

describe('voices picked before they were synced', () => {
  const old = {
    on: true,
    picks: { 'book:b': { lead: 'phonon:zoey', foe: 'kokoro:af_sky' }, 'book:gone': {}, 'series:saga': { foe: { phonon: 'phonon:hadley' } } },
    dealt: { 'book:b': { lead: { phonon: 'phonon:delia' }, friend: { phonon: 'phonon:zoey' } } },
    seeds: { 'book:b': 3 },
    series: { two: 'saga' },
  };
  const castVoices = { b: { lead: 'zoey', friend: 'zoey', shuffled: 3 }, 'series:saga': { foe: 'hadley' } };

  it('read at once, stay here while the server is away, and go to the settings once', async () => {
    const app = await device({ [CAST]: old });
    away = true;
    await app.settlePicks('b');
    app.setCastOn(false);
    expect(sent).toEqual([]);
    const again = await device();
    expect(again.castNow().on).toBe(false);
    expect(readBy(again, 'b')).toEqual(['zoey', 'zoey', 'delia']);
    expect(readBy(again, 'two')).toEqual(['everly', 'hadley', 'hadley']);
    expect(again.reshuffled('b')).toBe(true);
    away = false;
    await again.settlePicks('b');
    await again.settlePicks('b');
    expect(sent.map((prefs) => withoutTimes(prefs))).toEqual([{ castVoices }]);
    const last = await device();
    await last.settlePicks('b');
    expect(sent).toHaveLength(1);
    expect(readBy(last, 'b')).toEqual(['zoey', 'zoey', 'delia']);
  });

  it('give way to what another device picked, person by person', async () => {
    const app = await device({ [CAST]: old });
    arrives = () => { localStorage.setItem(SETTINGS, JSON.stringify({ castVoices: { b: { lead: 'hadley' } } })); };
    await app.settlePicks('b');
    expect(readBy(app, 'b')).toEqual(['hadley', 'zoey', 'delia']);
  });

  it('the next reshuffle is another than the last one here', async () => {
    const app = await device({ [CAST]: old });
    app.reshuffle('b', THREE, 'en');
    expect(settings()).toMatchObject({ castVoices: { b: { round: 4, shuffled: 4 } } });
  });

  it('in a book alone stay over once its series was reshuffled or put back', async () => {
    const app = await device({ [CAST]: { ...old, picks: { 'book:two': { lead: 'phonon:zoey' } }, dealt: {}, seeds: { 'series:saga': 1 } } });
    expect(readBy(app, 'two')).toEqual(AI);
  });
});

describe('the sentence being read', () => {
  const sig = (app: App) => app.castSig(app.castNow(), 'one');

  it('goes on as the book’s series comes, with everyone read as before', async () => {
    const app = await device({ [SETTINGS]: { castVoices: { one: { lead: 'zoey', friend: 'delia' }, two: { stranger: 'zoey', friend: 'hadley', foe: 'delia' } } } });
    app.castMarked('one', markedWith(THREE));
    const before = sig(app);
    app.castInSeries('one', 'saga', ['two']);
    // The other book's own for someone who isn't here, and one for the foe that's the AI's own.
    expect(readBy(app, 'one')).toEqual(['zoey', 'delia', 'delia']);
    expect(sig(app)).toBe(before);
    await app.settlePicks('one');
    expect(sent).toHaveLength(1);
    expect(sig(app)).toBe(before);
  });

  it('goes on as the same picks come in another order, or none with a series put back', async () => {
    const app = await device({ [SETTINGS]: { castVoices: { one: { lead: 'zoey', friend: 'delia' }, two: {} } } });
    const two = () => app.castSig(app.castNow(), 'two');
    const before = [sig(app), two()];
    localStorage.setItem(SETTINGS, JSON.stringify({ castVoices: { one: { friend: 'delia', lead: 'zoey' }, two: { round: 1 } } }));
    window.dispatchEvent(new Event('breader:settings'));
    expect([sig(app), two()]).toEqual(before);
  });

  it('goes on as a reshuffle comes with the series, for others alone', async () => {
    const app = await device({ [SETTINGS]: { castVoices: { two: { stranger: 'zoey', shuffled: 2, round: 2 } } } });
    const before = sig(app);
    app.castInSeries('one', 'saga', []);
    expect(sig(app)).toBe(before);
    app.castMarked('one', markedWith(THREE));
    app.castInSeries('one', 'saga', ['two']);
    expect(sig(app)).toBe(before);
  });

  it('starts again once for a voice picked on another device, and for Characters', async () => {
    const app = await device();
    app.castMarked('one', markedWith(THREE));
    const seen = [sig(app)];
    const arrive = (castVoices: object) => {
      localStorage.setItem(SETTINGS, JSON.stringify({ castVoices }));
      window.dispatchEvent(new Event('breader:settings'));
      seen.push(sig(app));
    };
    arrive({ one: { lead: 'zoey' } });
    arrive({ one: { lead: 'zoey' }, other: { lead: 'hadley' } });
    expect(new Set(seen).size).toBe(2);
    app.setCastOn(true);
    expect(seen).not.toContain(sig(app));
  });

  it('starts again for any pick until the marks say who’s here', async () => {
    const app = await device();
    const before = sig(app);
    app.pickVoice('one', 'lead', 'phonon:zoey');
    expect(sig(app)).not.toBe(before);
  });
});
