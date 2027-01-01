import { z } from 'zod';
import { PREFS_CHARS } from './limits.ts';

/**
 * A reader's keyboard shortcuts as the app keeps them (frontend features/keys/bindings.ts): only the
 * actions they changed, each with its keys. Kept for a logged-in account (server routes/keys.ts).
 */
export const KeysKept = z
  .record(z.string().min(1), z.array(z.string().min(1)))
  .refine((k) => JSON.stringify(k).length <= PREFS_CHARS, 'Shortcuts are too large');
export type KeysKept = z.infer<typeof KeysKept>;

/** When each action's keys were last changed, as the settings keep theirs (prefs.ts). One with no keys kept is back to its own. */
export const KeysTimes = z.record(z.string().min(1), z.number().int().nonnegative());
export type KeysTimes = z.infer<typeof KeysTimes>;

/** An app from before times were kept sends none. */
export const KeysSave = z.strictObject({ keys: KeysKept, at: KeysTimes.optional() });
export type KeysSave = z.infer<typeof KeysSave>;

/** `keys` is null while the account has none saved yet. */
export interface KeysAnswer {
  keys: KeysKept | null;
  at?: KeysTimes;
}
