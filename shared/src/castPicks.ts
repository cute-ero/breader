/*
 * What a reader picked by hand for the people of their books, in the synced settings: by series, or
 * by the book's id where it's in none, and then by person (voice/cast.ts in the app). How two devices'
 * come together: prefs.ts.
 */

/** The settings that keep it: a colour for each person, or null for her colour or his, and a voice's id. */
export const COLORS = 'castColors';
export const VOICES = 'castVoices';
/** Both, the ones to go first where there's no room for all (fitting, prefs.ts). */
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
 * A series' picks from two devices: the voices started over last, or both devices', the later one
 * first for each person. Colours are never started over.
 */
export function newer(before: unknown, later: unknown): unknown {
  const since = roundOf(later) - roundOf(before);
  if (since > 0) return later;
  if (since < 0) return before;
  if (!isObject(before) || !isObject(later)) return later;
  return { ...before, ...later };
}
