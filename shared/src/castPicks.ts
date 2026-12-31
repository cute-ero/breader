import { PREFS_CHARS } from './limits.ts';

/*
 * What a reader picked by hand for the people of their books, in the synced settings: by series, or
 * by the book's id where it's in none, and then by person (voice/cast.ts in the app).
 */

/** The settings that keep it: a colour for each person, or null for her colour or his, and a voice's id. */
export const COLORS = 'castColors';
export const VOICES = 'castVoices';
/** Both, the ones to go first where there's no room for all (fitting). */
export const PICKS = [VOICES, COLORS];

/**
 * Kept beside a series' voices, by a name no person's id can be: how many times they were started
 * over, by a reshuffle or by going back to the AI's picks. A device that was away still has the ones
 * from before, and says fewer times.
 */
export const ROUND = 'round';
/** And there while the voices are from a reshuffle: which one it was, as each hands them out another way. */
export const SHUFFLED = 'shuffled';

type Fields = Record<string, unknown>;

const isObject = (v: unknown): v is Fields => typeof v === 'object' && v !== null && !Array.isArray(v);

/** How many times a series' voices were started over. */
export function roundOf(picks: unknown): number {
  if (!isObject(picks)) return 0;
  return Number(picks[ROUND]) || 0;
}

/**
 * A series' picks as they're kept and as a device sends them: the voices started over last, or
 * both devices', the sent one first for each person. Colours are never started over.
 */
function newer(kept: unknown, sent: unknown): unknown {
  const since = roundOf(sent) - roundOf(kept);
  if (since > 0) return sent;
  if (since < 0) return kept;
  if (!isObject(kept) || !isObject(sent)) return sent;
  return { ...kept, ...sent };
}

/** The picks kept, with those a device sends put in, last, as they're the last to go (fitting). */
export function withPicks(kept: Fields, sent: Fields): Fields {
  const out = { ...kept };
  for (const [scope, picks] of Object.entries(sent)) {
    delete out[scope];
    out[scope] = newer(kept[scope], picks);
  }
  return out;
}

/**
 * The settings kept, with those a device sends put over them. A device sends all it has, also what
 * it was away for, so what others picked meanwhile stays, person by person.
 */
export function withPrefs(kept: Fields, sent: Fields): Fields {
  const out = { ...kept, ...sent };
  for (const name of PICKS) {
    const before = kept[name];
    const now = sent[name];
    if (isObject(before) && isObject(now)) out[name] = withPicks(before, now);
  }
  return fitting(out);
}

/**
 * Settings no longer than the server takes: longer, it refuses them all, so no setting would sync
 * again. What's picked for a series' people goes, one series after another, as only that grows with
 * every book: the voices first, as a reshuffle picks one for everyone, so the fewest series lose
 * theirs. The one picked in last is last.
 */
export function fitting(prefs: Fields): Fields {
  let out = prefs;
  for (const name of PICKS) {
    const picks = { ...(prefs[name] as Fields | undefined) };
    for (const scope of Object.keys(picks)) {
      if (JSON.stringify(out).length <= PREFS_CHARS) return out;
      delete picks[scope];
      out = { ...out, [name]: { ...picks } };
    }
  }
  return out;
}
