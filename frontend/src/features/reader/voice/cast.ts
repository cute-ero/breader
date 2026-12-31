import { useEffect, useState, useSyncExternalStore } from 'react';
import type { AiCastResponse, AiGender } from '@breader/shared/ai';
import { COLORS, ROUND, roundOf, SHUFFLED, VOICES } from '@breader/shared/castPicks';
import type { BookColor } from '../../../data/colors';
import { flush, serverAway } from '../../../data/sync';
import { readLocal, writeLocal } from '../../../lib/store';
import { keptCast, loadCast } from '../ai';
import { readSetting, TWO_COLORS, writeSetting } from '../settings';
import type { Lang } from '@breader/shared/voices';
import { castVoicesIn, ENGINE, type Engine, type SamplePart, type VoiceInfo } from './catalog';
import { playSample } from './speaker';
import type { Marks, Two } from './two';

/*
 * Character voices: every person in a book read by a voice of their own, from its language's
 * voices: in English Phonon's 37, the 25 readers and the 12 character voices (a wizard, an ogre, a
 * boy…; catalog.ts), and in the others their readers. A woman or a
 * girl has a woman's voice, and a man or a boy a man's. The marker gives everyone a voice
 * (ai/tools/casting.ts) and marks each line with who says it, so a book can hand every name its
 * own voice.
 *
 * The server says who's in the book as far as the reader has read (server/src/lib/ai.ts castFor):
 * nobody they haven't heard from yet, by the names they know them by.
 *
 * A voice picked by hand or reshuffled is kept for the series the book is in, as the library has
 * it, by the person's id across the series: so they sound the same in every one of its books. It's
 * in the synced settings (shared/src/castPicks.ts), so it follows the reader to their other devices.
 *
 * The people with most to say in the whole book get a colour each, for their face and their lines
 * lit as they're read; everyone else is lit in her colour or his. The server gives them out, once,
 * and the same through the series (server/src/lib/castColors.ts), with the voice marks, so they're
 * the same on every device and as the reader reads on. A colour picked by hand is kept as a voice is.
 */

/** A woman, a man, or neither (anyone's voice will do). */
export type Kind = AiGender;

export const KINDS: Kind[] = ['F', 'M', 'N'];
export const KIND_NAME: Record<Kind, string> = { F: 'Woman', M: 'Man', N: 'Someone' };
export const KIND_PLURAL: Record<Kind, string> = { F: 'Women', M: 'Men', N: 'Others' };

/** A model's voices in a language, for people of a kind. */
export function voicesOf(kind: Kind, engine: Engine, lang: Lang): VoiceInfo[] {
  const all = castVoicesIn(lang).filter((v) => v.engine === engine);
  if (kind === 'N') return all;
  return all.filter((v) => v.gender === kind);
}

export interface Character {
  /** Who says each line in the voice marks, in this book. */
  key: number;
  /** The same in every book of the series (AiCastMember.id): what their picks are kept by. */
  id: string;
  name: string;
  kind: Kind;
  /** How many lines they've said so far, which decides who gets the first pick of voices. */
  lines: number;
  /** The voice the AI picked for them in each model, by its id there; null until it has. */
  voice: Partial<Record<Engine, string>> | null;
}

/**
 * The colours they get, in the order they're handed out: book colours, the ones furthest apart
 * first. Graphite reads like the text, so it's left out. The server's numbers are places in this list
 * (CAST_COLORS): a new colour goes before the last two, her first colour and his, and never moves another.
 */
export const COLOR_ORDER: BookColor[] = ['ochre', 'teal', 'plum', 'clay', 'moss', 'lilac', 'sand', 'indigo', 'green', 'blush', 'sage', 'sky', 'rose'];

/** The colours anyone can have of their own: never her colour or his (`two`), which everyone else is lit in. */
export const castable = (two: Record<Two, BookColor>) => COLOR_ORDER.filter((c) => c !== two.F && c !== two.M);

/** Her colour and his, as the reader has them (Aa). */
const twoNow = () => (readSetting('twoColors') as Record<Two, BookColor> | undefined) ?? TWO_COLORS;

/** The colour someone was given. Where the reader made it hers or his since, the one she or he had before. */
function givenColor(n: number, two: Record<Two, BookColor>): BookColor {
  const color = COLOR_ORDER[n];
  let before: BookColor[] = [];
  if (color === two.F) before = [TWO_COLORS.F, TWO_COLORS.M];
  else if (color === two.M) before = [TWO_COLORS.M, TWO_COLORS.F];
  return before.find((c) => c !== two.F && c !== two.M) ?? color;
}

function charactersOf(r: AiCastResponse | null): Character[] | null {
  if (!r) return null;
  // The people with most to say come first.
  return r.people.map((p) => ({ key: p.key, id: p.id, name: p.name, kind: p.g, lines: p.lines, voice: p.voice }));
}

export interface BookCast {
  /** Who's in the book so far, the most to say first, or null until that's known. */
  people: Character[] | null;
  /** Still asking the server. */
  asking: boolean;
}

/**
 * Who's in the book so far: what was kept on this device at once, then the server's answer, asked
 * again each time it's shown so it keeps up with the reader.
 */
export function useBookCast(book: string): BookCast {
  const [people, setPeople] = useState<Character[] | null>(() => charactersOf(keptCast(book)));
  const [asking, setAsking] = useState(true);
  useEffect(() => {
    let live = true;
    setAsking(true);
    void loadCast(book).then((r) => {
      if (!live) return;
      if (r) setPeople(charactersOf(r));
      setAsking(false);
    });
    return () => { live = false; };
  }, [book]);
  return { people, asking };
}

/** What's picked by hand, by series (or by the book's id, in none) and by character. */
type Picks<T> = Record<string, Record<string, T>>;
/** A book colour, or null for her colour or his. */
type PickedColors = Picks<BookColor | null>;
/** A voice's id, picked or from a reshuffle; and by ROUND and SHUFFLED (shared/src/castPicks.ts) a number. */
type PickedVoices = Picks<string | number>;

interface CastState {
  /** Character voices picked over 1 voice or 2, on this device. */
  on: boolean;
  /** The colours and the voices picked by hand, from the synced settings. */
  colors: PickedColors;
  voices: PickedVoices;
  /** The series each book is in, as the library has it; a book in none keeps its picks to itself. */
  series: Record<string, string>;
  /** The other books of each opened book's series, by id, as the library has them now. */
  mates: Record<string, string[]>;
  /** Who's in each opened book, by its voice marks, and the id of the voice the AI picked for them. */
  ai: Record<string, Map<string, string | undefined>>;
  /** How many times the reader changed who reads whom, here and since the app opened. */
  changes: number;
}

/** What was picked here before it was synced: a voice by its key in each model, and in v3's first days by its key alone. */
interface Old {
  colors: PickedColors;
  picks: Picks<OldVoice>;
  /** The voices from the last reshuffle, and how many there were. */
  dealt: Picks<OldVoice>;
  seeds: Record<string, number>;
}
type OldVoice = string | Partial<Record<Engine, string>>;

const KEY = 'breader.cast.v3';
// v2 kept picks by book and by where someone was in its cast, v1 for the design round's pretend
// cast; only whether it was on carries over.
const v2 = readLocal<Partial<CastState>>('breader.cast.v2', {});
const v1 = readLocal<Partial<CastState>>('breader.cast.v1', {});
let wasOn = v1.on ?? false;
if (v2.on !== undefined) wasOn = v2.on;
const kept = readLocal<Partial<CastState & Old>>(KEY, {});
let state: CastState = { on: kept.on ?? wasOn, colors: {}, voices: {}, series: kept.series ?? {}, mates: {}, ai: {}, changes: 0 };
const subs = new Set<() => void>();

/** The start of a voice's key ("phonon:everly"), before its id. */
const MODEL = `${ENGINE}:`;
const voiceId = (key: string) => key.slice(MODEL.length);

const NO_OLD: Old = { colors: {}, picks: {}, dealt: {}, seeds: {} };
/** The old picks as they were, kept until they're in the settings. */
let old: Old = { colors: kept.colors ?? {}, picks: kept.picks ?? {}, dealt: kept.dealt ?? {}, seeds: kept.seeds ?? {} };
/** And as they go there. */
let oldColors = colorsBefore();
let oldVoices = voicesBefore();

/** Where a book in no series went by "book:" and its id, it goes by its id. */
function bareScope(scope: string) {
  return scope.replace(/^book:/, '');
}

function colorsBefore(): PickedColors {
  return Object.fromEntries(Object.entries(old.colors).map(([scope, mine]) => [bareScope(scope), mine]));
}

function voicesBefore(): PickedVoices {
  const out: PickedVoices = {};
  for (const scope of new Set([...Object.keys(old.dealt), ...Object.keys(old.picks)])) {
    const bare = bareScope(scope);
    // Its series was reshuffled or put back since, so what was picked in the book alone is over.
    if (old.seeds[`series:${state.series[bare]}`]) continue;
    const mine: Record<string, string | number> = {};
    // One picked by hand is over the reshuffle's.
    for (const voices of [old.dealt[scope], old.picks[scope]]) {
      for (const [id, voice] of Object.entries(voices ?? {})) {
        const key = typeof voice === 'string' ? voice : voice[ENGINE];
        if (key?.startsWith(MODEL)) mine[id] = voiceId(key);
      }
    }
    if (Object.keys(old.dealt[scope] ?? {}).length > 0) mine[SHUFFLED] = old.seeds[scope] ?? 1;
    if (Object.keys(mine).length > 0) out[bare] = mine;
  }
  return out;
}

function set(next: CastState) {
  state = next;
  // The picks are in the settings, and the books said each time one opens.
  writeLocal(KEY, { on: state.on, series: state.series, ...old });
  subs.forEach((f) => f());
}

/** The picks in a synced setting, with the old ones here of anyone it doesn't have. */
function withOld<T>(name: string, before: Picks<T>): Picks<T> {
  const out = { ...(readSetting(name) as Picks<T> | undefined) };
  for (const [scope, mine] of Object.entries(before)) {
    // Started over since: the old ones don't come back.
    if (roundOf(out[scope]) > 0) continue;
    out[scope] = { ...mine, ...out[scope] };
  }
  return out;
}

const colorsNow = () => withOld(COLORS, oldColors);
const voicesNow = () => withOld(VOICES, oldVoices);

/** Takes the settings' picks. Kept nowhere else, or two tabs would write over each other for ever. */
function loadPicks() {
  state = { ...state, colors: colorsNow(), voices: voicesNow() };
  subs.forEach((f) => f());
}
if (typeof window !== 'undefined') {
  loadPicks();
  window.addEventListener('breader:settings', loadPicks);
  window.addEventListener('storage', loadPicks);
}

/** All the picks, with those picked apart from a book's series put in it, or null where there are none. */
function withApart<T>(all: Picks<T>, book: string, oneEach: boolean): Picks<T> | null {
  const scope = scopeOf(book, state);
  const picked = pickedFor(all, book, state, oneEach);
  if (Object.keys(picked).length === Object.keys(all[scope] ?? {}).length) return null;
  return { ...all, [scope]: picked };
}

/** The settings to write so that a book's picks are where its whole series finds them, by name. */
function unsettled(book: string): Array<[string, unknown]> {
  const out: Array<[string, unknown]> = [];
  const colors = colorsNow();
  const colorsIn = withApart(colors, book, true);
  if (colorsIn || Object.keys(oldColors).length > 0) out.push([COLORS, colorsIn ?? colors]);
  const voices = voicesNow();
  const voicesIn = withApart(voices, book, false);
  if (voicesIn || Object.keys(oldVoices).length > 0) out.push([VOICES, voicesIn ?? voices]);
  return out;
}

/**
 * Puts what's picked by hand where every book of the open one's series, on every device, finds it:
 * picks made here before they were synced, and ones made in a book before it was in the series.
 * Sent only when there are any, once what other devices picked is in. The book's own stay too,
 * should it leave the series, or the series go by another name.
 */
export async function settlePicks(book: string) {
  if (unsettled(book).length === 0) return;
  await flush();
  if (serverAway()) return;
  const due = unsettled(book);
  // Another device did it meanwhile.
  if (due.length === 0) return;
  for (const [name, picks] of due) writeSetting(name, picks);
  // Kept here without them.
  old = NO_OLD;
  oldColors = {};
  oldVoices = {};
  set(state);
}

export function useCast(): CastState {
  return useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => { subs.delete(f); };
    },
    () => state,
  );
}

/** Counts a change the reader makes here, before it's made: the sentence being said starts again for those alone. */
function byHand() {
  state = { ...state, changes: state.changes + 1 };
}

export function setCastOn(on: boolean) {
  byHand();
  set({ ...state, on });
}

/** The picks as they are now, for the voice reading. */
export const castNow = () => state;

/** Where a book's picks are kept: its series, or the book by its id. */
function scopeOf(book: string, s: CastState) {
  const series = s.series[book];
  if (series) return `series:${series}`;
  return book;
}

/** Puts a book in a series (seriesKey, gallery/series.ts) with its other books, or none, for whose picks it shares. */
export function castInSeries(book: string, series: string | null, mates: string[] = []) {
  // The other books are said each time it opens, so they're kept nowhere.
  state = { ...state, mates: { ...state.mates, [book]: mates } };
  const now = state.series[book] ?? null;
  if (now === series) {
    // Nothing to keep: written all the same, it would put this tab's picks over another's.
    subs.forEach((f) => f());
    return;
  }
  const all = { ...state.series };
  if (series) all[book] = series;
  else delete all[book];
  set({ ...state, series: all });
}

/** Takes who's in an open book and the AI's picks for them from its voice marks, for castSig. */
export function castMarked(book: string, marks: Pick<Marks, 'picks' | 'ids'>) {
  const ai = new Map<string, string | undefined>();
  for (const [key, id] of marks.ids) ai.set(id, marks.picks.get(key)?.[ENGINE]);
  state = { ...state, ai: { ...state.ai, [book]: ai } };
  subs.forEach((f) => f());
}

/** A book and the others of its series, always in the same order. */
function booksWith(book: string, s: CastState) {
  return [book, ...(s.mates[book] ?? [])].filter((id) => id !== '').sort();
}

/**
 * What's picked by hand for a book's people: its series' own, then what was picked in it or in
 * another of its books before they were a series. They're taken in the same order in every book, so
 * all of them have the same. `oneEach`: nothing goes to two people, as with colours.
 */
function pickedFor<T>(all: Picks<T>, book: string, s: CastState, oneEach: boolean): Record<string, T> {
  const out = { ...all[scopeOf(book, s)] };
  const taken = new Set(Object.values(out));
  for (const alone of booksWith(book, s)) {
    for (const [id, pick] of Object.entries(all[alone] ?? {})) {
      // How many times the book's own were started over says nothing of the series'.
      if (id in out || id === ROUND) continue;
      if (oneEach && pick && taken.has(pick)) continue;
      out[id] = pick;
      taken.add(pick);
    }
  }
  return out;
}

/** The voices picked by hand or by a reshuffle that a book's people have. */
const voicesFor = (book: string, s: CastState) => pickedFor(s.voices, book, s, false);

/**
 * What the voice reading starts the sentence again for, when the reader changes it here (`changes`):
 * Characters on or off, and another voice for someone in the book. Not a pick that changes nothing
 * here: the AI's own, or for someone only in another book of the series.
 */
export function castSig(s: CastState, book: string) {
  const ai = s.ai[book];
  const picked: Array<[string, string]> = [];
  for (const [id, voice] of Object.entries(voicesFor(book, s))) {
    // The round, and which reshuffle.
    if (typeof voice === 'number') continue;
    // Until the marks are in, every pick may be for someone here.
    if (ai && !ai.has(id)) continue;
    if (ai?.get(id) !== voice) picked.push([id, voice]);
  }
  return JSON.stringify([s.on, picked.sort()]);
}

/** Keeps what's picked by hand, for the book's series, in the synced settings. */
function keepPicks<T>(name: string, all: Picks<T>, book: string, picked: Record<string, T>) {
  const scope = scopeOf(book, state);
  const { [scope]: mine, ...others } = all;
  // Last: the first ones go should the settings get too long (fitting, shared/src/castPicks.ts).
  writeSetting(name, { ...others, [scope]: { ...mine, ...picked } });
}

export function pickVoice(book: string, character: string, voice: string) {
  byHand();
  keepPicks(VOICES, voicesNow(), book, { [character]: voiceId(voice) });
}

/** Two people's voices, each to the other. */
export function swapVoices(book: string, a: Cast, b: Cast) {
  byHand();
  keepPicks(VOICES, voicesNow(), book, { [a.c.id]: voiceId(b.v.key), [b.c.id]: voiceId(a.v.key) });
}

/** Who's in a book and the colours they were given, from its voice marks. */
type Given = Pick<Marks, 'ids' | 'colors'>;

/**
 * Someone's own colour picked by hand. Nobody met so far has it, but someone further on may: they
 * get the one given up for it, or one nobody has.
 */
export function pickColor(book: string, given: Given, character: string, color: BookColor) {
  const now = colorsOf(book, given);
  const picked = { [character]: color };
  for (const [id, theirs] of now) {
    if (theirs !== color || id === character) continue;
    const used = new Set(now.values());
    picked[id] = now.get(character) ?? castable(twoNow()).find((c) => !used.has(c)) ?? color;
  }
  keepPicks(COLORS, colorsNow(), book, picked);
}

/** Two people's colours, each to the other. */
export function swapColors(book: string, a: Cast, b: Cast) {
  keepPicks(COLORS, colorsNow(), book, { [a.c.id]: b.color, [b.c.id]: a.color });
}

/**
 * Everyone's own colour by id, or null for her colour or his: picked by hand, in any book of the
 * series, or else the one they were given. Someone whose colour is another's pick gets one nobody
 * has. It goes by everyone in the book, met or not, so nobody's changes as others come in.
 */
export function colorsOf(book: string, given: Given | null, s: CastState = state, two = twoNow()): Map<string, BookColor | null> {
  const out = new Map<string, BookColor | null>();
  if (!given) return out;
  const can = castable(two);
  const picked = pickedFor(s.colors, book, s, true);
  const everyone = new Set(given.ids.values());
  const picks = new Set<BookColor>();
  for (const id of everyone) {
    const mine = picked[id];
    if (mine === null) {
      out.set(id, null);
    } else if (can.includes(mine) && !picks.has(mine)) {
      out.set(id, mine);
      picks.add(mine);
    }
  }
  const without: string[] = [];
  for (const id of everyone) {
    if (out.has(id)) continue;
    const n = given.colors.get(id);
    let mine: BookColor | null = null;
    if (n !== undefined) mine = givenColor(n, two);
    if (mine && picks.has(mine)) without.push(id);
    else out.set(id, mine);
  }
  for (const id of without) {
    const used = new Set(out.values());
    out.set(id, can.find((c) => !used.has(c)) ?? null);
  }
  return out;
}

/** The colours nobody in `cast` has, to pick from. */
export function freeColors(cast: Cast[]): BookColor[] {
  const used = new Set(cast.map((x) => x.color));
  return castable(twoNow()).filter((c) => !used.has(c));
}

/** The voices of someone's kind that nobody in `cast` reads in, in the model they're of. */
export function freeVoices(cast: Cast[], who: Cast): VoiceInfo[] {
  const used = new Set(cast.map((x) => x.v.key));
  return voicesOf(who.c.kind, who.v.engine, who.v.lang).filter((v) => !used.has(v.key));
}

/** Whether two people can have each other's voices: different ones, each fitting the other's kind. */
export function canSwapVoices(a: Cast, b: Cast) {
  if (a.v.key === b.v.key) return false;
  const fits = (x: Cast, v: VoiceInfo) => voicesOf(x.c.kind, v.engine, x.v.lang).some((f) => f.key === v.key);
  return fits(a, b.v) && fits(b, a.v);
}

/** Each speaker's own colour by their key, for those who have one. */
export function castColors(book: string, given: Given): Map<number, BookColor> {
  const out = new Map<number, BookColor>();
  const colors = colorsOf(book, given);
  for (const [key, id] of given.ids) {
    const mine = colors.get(id);
    if (mine) out.set(key, mine);
  }
  return out;
}

/** Which reshuffle the voices of the book's series are from, since they last went back to the AI's picks, or 0. */
const shuffledFor = (book: string, s: CastState) => Number(voicesFor(book, s)[SHUFFLED] ?? 0);

/** The round the voices of a book's series start over with: a new one. */
const nextRound = (book: string) => 1 + Math.max(roundOf(state.voices[scopeOf(book, state)]), shuffledFor(book, state));

/**
 * Starts the voices of a book's whole series over with these. What was picked before is over for
 * good, also in each of its books from before they were a series, and on a device that comes back
 * with it later: the round says so.
 */
function startOver(book: string, voices: Record<string, string | number>) {
  const scope = scopeOf(book, state);
  const all = voicesNow();
  for (const alone of booksWith(book, state)) {
    if (alone !== scope) all[alone] = { [ROUND]: 1 + roundOf(all[alone]) };
  }
  const round = nextRound(book);
  // Last, as in keepPicks.
  delete all[scope];
  byHand();
  writeSetting(VOICES, { ...all, [scope]: { ...voices, [ROUND]: round } });
}

/**
 * The whole series' voices handed out again, a different way, the AI's picks and the ones picked
 * by hand too: the people here by line count, so the ones with most to say get the first voices,
 * kept for them in every book of the series, and everyone else back to the AI's picks.
 */
export function reshuffle(book: string, people: Character[], lang: Lang) {
  const shuffled = nextRound(book);
  const dealt: Record<string, string> = {};
  const handed: Record<Kind, number> = { F: 0, M: 0, N: 0 };
  for (const c of people) {
    const fit = voicesOf(c.kind, ENGINE, lang);
    const at = handed[c.kind] + shuffled;
    handed[c.kind] += 1;
    dealt[c.id] = voiceId(fit[at % fit.length].key);
  }
  startOver(book, { ...dealt, [SHUFFLED]: shuffled });
}

/** Whether the book's series was reshuffled since it last went back to the AI's picks. */
export const reshuffled = (book: string, s: CastState = state) => shuffledFor(book, s) > 0;

/** Back to the AI's picks in every book of the series: no reshuffles, and nothing picked by hand. */
export const aiPicks = (book: string) => startOver(book, {});

export interface Cast {
  c: Character;
  v: VoiceInfo;
  /** Their own colour (colorsOf), or null for her colour or his. */
  color: BookColor | null;
}

/** One of `fit` by its key, if it's there. */
const voiceIn = (fit: VoiceInfo[], key: string) => fit.find((v) => v.key === key);

/**
 * Who reads whom in a book, in a model: picked by hand, or reshuffled, in any book of the series,
 * or else the AI's pick, or, in a book marked before the AI picked voices, handed out by line
 * count, so the people with most to say get the first voices. Two share a voice only once the
 * women's or the men's run out. `given`: their colours, where they're shown.
 */
export function castOf(book: string, people: Character[], given: Given | null, engine: Engine, lang: Lang, s: CastState = state): Cast[] {
  const picked = voicesFor(book, s);
  const shuffled = shuffledFor(book, s);
  const colors = colorsOf(book, given, s);
  const handed: Record<Kind, number> = { F: 0, M: 0, N: 0 };
  const out: Cast[] = [];
  for (const c of people) {
    const fit = voicesOf(c.kind, engine, lang);
    let v = voiceIn(fit, `${engine}:${picked[c.id]}`);
    if (!v && c.voice) v = voiceIn(fit, `${engine}:${c.voice[engine]}`);
    if (!v) {
      v = fit[(handed[c.kind] + shuffled) % fit.length];
      handed[c.kind] += 1;
    }
    out.push({ c, v, color: colors.get(c.id) ?? null });
  }
  return out;
}

/**
 * Each speaker's voice for reading the book aloud, by their key: as the voice sheet hands them out
 * (castOf) for the people met so far, and for anyone further on, as picked or reshuffled in
 * another book of the series, or else the AI's pick, from the voice `marks`. Without them, only
 * the people met so far. Anyone missing reads in her voice or his.
 */
export function castVoices(book: string, engine: Engine, marks: Pick<Marks, 'picks' | 'ids'> | null, lang: Lang): Map<number, VoiceInfo> {
  const out = new Map<number, VoiceInfo>();
  if (marks) {
    const all = voicesOf('N', engine, lang);
    const picked = voicesFor(book, state);
    for (const [key, id] of marks.ids) {
      let v = voiceIn(all, `${engine}:${picked[id]}`);
      const ai = marks.picks.get(key);
      if (!v && ai) v = voiceIn(all, `${engine}:${ai[engine]}`);
      if (v) out.set(key, v);
    }
  }
  const people = charactersOf(keptCast(book)) ?? [];
  for (const x of castOf(book, people, null, engine, lang)) out.set(x.c.key, x.v);
  return out;
}

/** A voice's sample, one part of it. */
export function hearVoice(voice: VoiceInfo, part: SamplePart = 'greeting') {
  return playSample(voice.sample.parts[part]);
}

/**
 * Who's speaking, pretended: the cast taking turns, a few seconds each, while the voice reads. A
 * real one comes from the marks, line by line. `people`: the most to say first.
 */
export function useSpeaking(people: Character[], playing: boolean): Character | null {
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    if (!playing) return;
    const t = window.setInterval(() => setTurn((n) => n + 1), 3500);
    return () => window.clearInterval(t);
  }, [playing]);
  if (!people.length) return null;
  // Most turns go to the people with most to say.
  const order = [0, 1, 0, 2, 1, 4, 0, 3, 1, 5, 7, 0, 6, 1, 8, 9];
  const i = order[turn % order.length] % people.length;
  return people[i];
}
