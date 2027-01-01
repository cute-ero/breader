import { newer, PICKS } from './castPicks.ts';
import { PREFS_CHARS } from './limits.ts';

/*
 * The synced settings, where the newest change wins on every device. Each keeps the time it was last
 * changed, in the settings themselves (AT), laid out as they are: one for each setting, or for each
 * part of one made of parts (a switch, a book's layout, a word said differently), so a device that
 * was away with an old copy of the rest undoes nothing.
 *
 *   { theme: 'night', trackers: { sync: true }, at: { theme: 17…, trackers: { sync: 17… } } }
 *
 * A time with nothing under its name is one taken away. No time is one from before times were kept,
 * or forgotten for want of room (fitting): older than any other.
 */

export const AT = 'at';
/** Which of the app's own changes the settings have been through (settings.ts in the app): never the reader's, so it has no time. */
const VERSION = 'v';
/** A setting's parts have parts of their own (a book's layout on a wide screen), and no deeper. */
const DEEPEST = 3;
/** Times that stay while there are picks to let go of instead (fitting). */
const TIMES_KEPT = 50;

type Fields = Record<string, unknown>;

/** The settings alone, without their times. */
export function withoutTimes<T extends object>(prefs: T): Omit<T, typeof AT> {
  const alone: T & { [AT]?: unknown } = { ...prefs };
  delete alone[AT];
  return alone;
}

const isObject = (v: unknown): v is Fields => typeof v === 'object' && v !== null && !Array.isArray(v);

function fieldsOf(v: unknown): Fields {
  if (isObject(v)) return v;
  return {};
}

/** Whether what a path leads to is made of parts. What's picked for a series' people is one, as a reshuffle changes them all. */
function hasParts(v: unknown, path: string[]): boolean {
  if (!isObject(v) || path.length >= DEEPEST) return false;
  return path.length !== 2 || !PICKS.includes(path[0]);
}

const namesIn = (a: Fields, b: Fields) => new Set([...Object.keys(a), ...Object.keys(b)]);

/** The object, or nothing when it's empty. */
function orNone(fields: Fields): Fields | undefined {
  if (Object.keys(fields).length === 0) return undefined;
  return fields;
}

/* ---- A change, on the device it's made on ---- */

/** The times of a setting once it's changed: now for each part that isn't as it was, and later than the one it had. */
function timesAfter(before: unknown, after: unknown, at: unknown, path: string[], now: number): unknown {
  if (!hasParts(before, path) && !hasParts(after, path)) {
    if (JSON.stringify(before) === JSON.stringify(after)) return at;
    if (typeof at === 'number') return Math.max(now, at + 1);
    return now;
  }
  const was = fieldsOf(before);
  const is = fieldsOf(after);
  const times = { ...fieldsOf(at) };
  for (const name of namesIn(was, is)) {
    const time = timesAfter(was[name], is[name], times[name], [...path, name], now);
    if (time !== undefined) times[name] = time;
  }
  return orNone(times);
}

/** The settings the reader changed, with the time in them. */
export function stamped<T extends object>(before: T, after: T, now = Date.now()): T {
  const was: Fields = withoutTimes(before);
  const is: Fields = withoutTimes(after);
  const times = { ...fieldsOf((before as Fields)[AT]) };
  for (const name of namesIn(was, is)) {
    if (name === VERSION) continue;
    const time = timesAfter(was[name], is[name], times[name], [name], now);
    if (time !== undefined) times[name] = time;
  }
  const at = orNone(times);
  if (at === undefined) return is as T;
  return { ...is, [AT]: at } as T;
}

/** These settings alone, with their times: what a change of them sends. */
export function only(prefs: object, names: string[]): Fields {
  const all = prefs as Fields;
  const known = fieldsOf(all[AT]);
  const out: Fields = {};
  const times: Fields = {};
  for (const name of names) {
    out[name] = all[name];
    if (known[name] !== undefined) times[name] = known[name];
  }
  if (Object.keys(times).length > 0) out[AT] = times;
  return out;
}

/* ---- Two devices' settings put together ---- */

/** A setting or a part of one, with its time or its parts' times. */
interface Side {
  value: unknown;
  at: unknown;
}

interface Rules {
  /** The time of a part sent without one. */
  untimed: number;
  /** No change was made later than this. */
  now: number;
}

const partOf = (side: Side, name: string): Side => ({ value: fieldsOf(side.value)[name], at: fieldsOf(side.at)[name] });

function latest(kept: Side, sent: Side, path: string[], rules: Rules): Side {
  // Nothing was ever here.
  const unknown = kept.value === undefined && kept.at === undefined;
  let keptAt = 0;
  if (typeof kept.at === 'number') keptAt = kept.at;
  let sentAt = rules.untimed;
  if (typeof sent.at === 'number') sentAt = Math.min(sent.at, rules.now);

  let [older, newest] = [sent, kept];
  if (unknown || sentAt >= keptAt) [older, newest] = [kept, sent];
  let { value } = newest;
  // Both devices' picks for a series' people stay, the newest first for each.
  if (path.length === 2 && PICKS.includes(path[0]) && older.value !== undefined) value = newer(older.value, value);

  const at = Math.max(keptAt, sentAt);
  if (at <= 0) return { value, at: undefined };
  return { value, at };
}

function together(kept: Side, sent: Side, path: string[], rules: Rules): Side {
  if (!hasParts(kept.value, path) && !hasParts(sent.value, path)) return latest(kept, sent, path, rules);
  const value = { ...fieldsOf(kept.value) };
  const times = { ...fieldsOf(kept.at) };
  for (const name of namesIn(fieldsOf(sent.value), fieldsOf(sent.at))) {
    const part = together(partOf(kept, name), partOf(sent, name), [...path, name], rules);
    // Put in last: what's been there longest goes first where there's no room for all (fitting).
    delete value[name];
    delete times[name];
    if (part.value !== undefined) value[name] = part.value;
    if (part.at !== undefined) times[name] = part.at;
  }
  return { value, at: orNone(times) };
}

/**
 * The settings kept, with those a device sends put over them, each only when it's the newer. A
 * device sends a setting whole: in one that has times, a part without one is as it was there, not a
 * change. One sent with none at all, by an app from before or as a new app changes it, is older than
 * any with a time. `now`, on the server: a device whose clock is ahead changed nothing later.
 */
export function withPrefs(kept: Fields, sent: Fields, now = Infinity): Fields {
  const out = { ...kept };
  const times = { ...fieldsOf(kept[AT]) };
  const sentTimes = fieldsOf(sent[AT]);
  for (const name of namesIn(sent, sentTimes)) {
    if (name === AT) continue;
    let untimed = 0;
    if (sentTimes[name] !== undefined) untimed = -1;
    const setting = together({ value: kept[name], at: times[name] }, { value: sent[name], at: sentTimes[name] }, [name], { untimed, now });
    delete times[name];
    if (setting.value === undefined) delete out[name];
    else out[name] = setting.value;
    if (setting.at !== undefined) times[name] = setting.at;
  }
  delete out[AT];
  if (Object.keys(times).length > 0) out[AT] = times;
  return fitting(out);
}

/* ---- Room for them ---- */

const fits = (prefs: Fields) => JSON.stringify(prefs).length <= PREFS_CHARS;

/** Every time in them, the newest first. */
function timesIn(at: unknown): number[] {
  if (typeof at === 'number') return [at];
  return Object.values(fieldsOf(at)).flatMap(timesIn).sort((a, b) => b - a);
}

/** The times from `oldest` on; the others are forgotten. */
function timesSince(at: unknown, oldest: number): unknown {
  if (typeof at === 'number') {
    if (at < oldest) return undefined;
    return at;
  }
  const left: Fields = {};
  for (const [name, times] of Object.entries(fieldsOf(at))) {
    const since = timesSince(times, oldest);
    if (since !== undefined) left[name] = since;
  }
  return orNone(left);
}

/** The settings with their oldest times forgotten till they fit, but the newest `least` of them. */
function withFewerTimes(prefs: Fields, least: number): Fields {
  const times = timesIn(prefs[AT]);
  let out = prefs;
  let room = times.length;
  while (room > least && !fits(out)) {
    room = Math.max(least, Math.floor(room / 2));
    let oldest = Infinity;
    if (room > 0) oldest = times[room - 1];
    const at = timesSince(prefs[AT], oldest);
    out = withoutTimes(prefs);
    if (at !== undefined) out[AT] = at;
  }
  return out;
}

/** The settings without the picks for a series, as if they were never there. */
function withoutPicks(prefs: Fields, name: string, scope: string): Fields {
  const { [scope]: _, ...picks } = fieldsOf(prefs[name]);
  const out: Fields = { ...prefs, [name]: picks };
  const times = fieldsOf(prefs[AT]);
  if (isObject(times[name])) {
    const { [scope]: __, ...others } = times[name];
    out[AT] = { ...times, [name]: others };
  }
  return out;
}

/**
 * Settings no longer than the server takes: longer, it refuses them all, so no setting would sync
 * again. The oldest times go first. Then what's picked for a series' people, one series after
 * another, as only that grows with every book: the voices first, as a reshuffle picks one for
 * everyone, so the fewest series lose theirs. The one picked in last is last.
 */
export function fitting(prefs: Fields): Fields {
  let out = withFewerTimes(prefs, TIMES_KEPT);
  for (const name of PICKS) {
    for (const scope of Object.keys(fieldsOf(prefs[name]))) {
      if (fits(out)) return out;
      out = withoutPicks(out, name, scope);
    }
  }
  return withFewerTimes(out, 0);
}
