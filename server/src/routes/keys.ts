import { eq } from 'drizzle-orm';
import { Hono, type Context } from 'hono';
import { KeysKept, KeysSave, type KeysAnswer, type KeysTimes } from '@breader/shared';
import { AT, only, withPrefs } from '@breader/shared/prefs';
import type { AppEnv, Deps } from '../context.ts';
import { accountKeys } from '../db/schema.ts';
import { ApiError, parse, readJson } from '../lib/errors.ts';

/*
 * A logged-in reader's keyboard shortcuts, kept for the account (frontend features/keys/account.ts).
 * A device that logs in takes the account's, or gives the account its own when it has none yet.
 * Each action's keys keep the time they were changed, and the newest change of each one stays.
 */

/** An account's shortcuts as its row keeps them: each changed action's keys, and their times beside them (AT). */
type Row = Record<string, unknown>;

function answerOf(row: Row): KeysAnswer {
  const { [AT]: at, ...keys } = row;
  return { keys: keys as KeysKept, at: (at ?? {}) as KeysTimes };
}

/** What's kept with what a device sends over it. */
function together(kept: Row, { keys, at }: KeysSave): Row {
  if (at !== undefined) return withPrefs(kept, { ...keys, [AT]: at }, Date.now());
  // An app from before times: its keys are the whole set, but for what a newer app changed.
  const timed = only(kept, Object.keys(kept[AT] ?? {}));
  return withPrefs(timed, keys, Date.now());
}

export function keysRoutes(deps: Deps) {
  const { db, auth } = deps;
  const r = new Hono<AppEnv>();

  /** The logged-in reader's id, or a 401. */
  const userOf = async (c: Context<AppEnv>) => {
    const session = await auth.api.getSession({ headers: c.req.raw.headers });
    if (!session) throw new ApiError(401, 'logged_out', 'You’re not logged in. Log in and try again.');
    return session.user.id;
  };

  r.get('/account/keys', async (c) => {
    const userId = await userOf(c);
    const read = c.var.read?.db ?? db;
    const [row] = await read.select({ keys: accountKeys.keys }).from(accountKeys).where(eq(accountKeys.userId, userId));
    if (!row) return c.json<KeysAnswer>({ keys: null });
    return c.json<KeysAnswer>(answerOf(row.keys as Row));
  });

  r.post('/account/keys', async (c) => {
    const userId = await userOf(c);
    const sent = parse(KeysSave, await readJson(c));
    const answer = await db.transaction(async (tx) => {
      // The row is held, so two devices sending at once each keep what the other changed.
      await tx.insert(accountKeys).values({ userId, keys: {} }).onConflictDoNothing();
      const [row] = await tx.select({ keys: accountKeys.keys }).from(accountKeys).where(eq(accountKeys.userId, userId)).for('update');
      const keys = together(row.keys as Row, sent);
      const all = answerOf(keys);
      parse(KeysKept, all.keys);
      await tx.update(accountKeys).set({ keys, updatedAt: new Date() }).where(eq(accountKeys.userId, userId));
      return all;
    });
    return c.json<KeysAnswer>(answer);
  });

  return r;
}
