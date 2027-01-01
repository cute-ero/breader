import type { KeysAnswer } from '@breader/shared/keys';
import { AT, withoutTimes } from '@breader/shared/prefs';
import { api } from '../../lib/api';
import { readLocal, writeLocal } from '../../lib/store';
import { keptAs, keptNow, takeKept, watchBindings } from './bindings';

/*
 * A logged-in reader's keyboard shortcuts follow their account (server routes/keys.ts), never a
 * library, whose key can be shared. Logged out, they stay on this device only (bindings.ts).
 *
 *   logging in, the account has some    they take this device's place
 *   logging in, the account has none    this device's go up, if it changed any
 *   a change while logged in            goes up at once; offline, when the app is back
 *
 * The server keeps the newest change of each action, whichever device made it, and answers with
 * them all. A change not sent yet is marked on the device with its account, so a reload sends it
 * before taking the account's, and another account never gets it.
 */

const UNSENT = 'breader.keys.unsent.v1';
/** Asked again when the app comes back into view, at most this often. */
const ASK_EVERY = 60_000;

/** The logged-in account's email; null while logged out. */
let who: string | null = null;
/** The account's shortcuts as this tab last knew them, as JSON in keptNow's order. */
let known: string | null = null;
let sending = false;
let sendAgain = false;
let askedAt = 0;

const json = (kept: unknown) => JSON.stringify(kept);

/** Whether this account has a change on this device not sent yet. */
function unsentFor(account: string | null) {
  if (account === null) return false;
  return readLocal<unknown>(UNSENT, null) === account;
}

/** Takes what the account has, if this device's differ. */
function take({ keys, at }: KeysAnswer) {
  const theirs = { ...keys, [AT]: at };
  known = json(keptAs(theirs));
  if (json(keptNow()) !== known) takeKept(theirs);
}

/** Sends this device's shortcuts to the account; one at a time, the latest last. */
async function send() {
  if (who === null) return;
  if (sending) {
    sendAgain = true;
    return;
  }
  const to = who;
  sending = true;
  try {
    const sent = keptNow();
    const { [AT]: at, ...keys } = sent;
    const answer = await api.post<KeysAnswer>('/v1/account/keys', { keys, at });
    // Changed again meanwhile: that goes up next, and its answer is taken.
    if (who === to && json(keptNow()) === json(sent)) {
      writeLocal(UNSENT, null);
      take(answer);
    }
  } catch {
    // Offline or logged out: sent when the app is back (watchers below).
  } finally {
    sending = false;
  }
  if (sendAgain) {
    sendAgain = false;
    await send();
  }
}

/** Takes the account's shortcuts, or gives it this device's when it has none. */
async function ask() {
  askedAt = Date.now();
  const account = who;
  if (account === null) return;
  if (unsentFor(account)) {
    await send();
    return;
  }
  let answer: KeysAnswer;
  try {
    answer = await api.get<KeysAnswer>('/v1/account/keys');
  } catch {
    return;
  }
  // Logged out or into another account meanwhile, or changed here meanwhile: this device's are the newer.
  if (who !== account || unsentFor(account)) return;
  if (answer.keys !== null) {
    take(answer);
    return;
  }
  if (Object.keys(withoutTimes(keptNow())).length > 0) await send();
}

/** Logged in (App.tsx): the shortcuts follow this account from now on. */
export function followAccount(email: string) {
  who = email;
  known = null;
  // What another account left here is not this one's.
  const unsent = readLocal<unknown>(UNSENT, null);
  if (unsent !== null && unsent !== email) writeLocal(UNSENT, null);
  void ask();
}

/** Logged out: the shortcuts stay as they are, on this device only. */
export function leaveAccount() {
  who = null;
  known = null;
}

watchBindings((here) => {
  if (who === null) return;
  // Another tab made it, and sends it.
  if (!here) {
    known = json(keptNow());
    return;
  }
  if (json(keptNow()) === known) return;
  writeLocal(UNSENT, who);
  void send();
});

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    if (unsentFor(who)) void send();
  });
  document.addEventListener('visibilitychange', () => {
    if (who === null || document.visibilityState !== 'visible') return;
    if (Date.now() - askedAt < ASK_EVERY) return;
    void ask();
  });
}
