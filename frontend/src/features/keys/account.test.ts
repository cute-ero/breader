import { withoutTimes, withPrefs } from '@breader/shared/prefs';
import { afterEach, describe, expect, it, vi } from 'vitest';

/*
 * Keyboard shortcuts and the account: logging in takes the account's, or gives it the device's when
 * it has none; a change while logged in goes up; one that couldn't is sent before anything is taken;
 * and the newest change of each action stays, whichever device made it.
 */

const KEY = 'breader.keys.v1';
const UNSENT = 'breader.keys.unsent.v1';
const ME = 'me@example.com';

function fakeStorage(start: Record<string, string> = {}) {
  const m = new Map(Object.entries(start));
  return {
    get length() { return m.size; },
    key: (i: number) => [...m.keys()][i] ?? null,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => { m.set(k, v); },
    removeItem: (k: string) => { m.delete(k); },
  };
}

type Keys = Record<string, string[]>;
type Times = Record<string, number>;

/** The account on the server, as routes/keys.ts keeps it: null until saved. `down` makes every call fail, as offline. */
function fakeServer(keys: Keys | null, at: Times) {
  const server = { keys, at, down: false };
  const api = {
    get: vi.fn(async () => {
      if (server.down) throw new Error('offline');
      return { keys: server.keys, at: server.at };
    }),
    post: vi.fn(async (_path: string, sent: { keys: Keys; at: Times }) => {
      if (server.down) throw new Error('offline');
      const all = withPrefs({ ...server.keys, at: server.at }, { ...sent.keys, at: sent.at });
      const { at: times, ...kept } = all;
      server.keys = kept as Keys;
      server.at = (times ?? {}) as Times;
      return { keys: server.keys, at: server.at };
    }),
  };
  return { server, api };
}

async function load(start: Record<string, string> = {}, keys: Keys | null = null, at: Times = {}) {
  vi.resetModules();
  const ls = fakeStorage(start);
  vi.stubGlobal('localStorage', ls);
  vi.stubGlobal('indexedDB', undefined);
  const { server, api } = fakeServer(keys, at);
  vi.doMock('../../lib/api', () => ({ api }));
  const account = await import('./account.ts');
  const bindings = await import('./bindings.ts');
  const all = () => JSON.parse(ls.getItem(KEY) ?? 'null');
  const kept = () => withoutTimes(all());
  const unsent = () => JSON.parse(ls.getItem(UNSENT) ?? 'null');
  return { ...account, ...bindings, server, api, all, kept, unsent };
}

/** Lets the calls in flight finish. */
const settle = () => new Promise((r) => setTimeout(r, 0));

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.doUnmock('../../lib/api');
});

describe('shortcuts follow the account', () => {
  it('take the account’s place on this device at login', async () => {
    const k = await load({ [KEY]: JSON.stringify({ mute: ['n'] }) }, { full: [], nextPage: ['ArrowRight', 'PageDown', ' ', 'f'] });
    k.followAccount(ME);
    await settle();
    expect(k.readBindings().mute).toEqual(['m']);
    expect(k.readBindings().nextPage).toContain('f');
    expect(k.kept()).toEqual({ nextPage: ['ArrowRight', 'PageDown', ' ', 'f'], full: [] });
    // Taking them sends nothing back.
    expect(k.api.post).not.toHaveBeenCalled();
  });

  it('give the account this device’s when it has none', async () => {
    const k = await load({ [KEY]: JSON.stringify({ mute: ['n'] }) });
    k.followAccount(ME);
    await settle();
    expect(k.server.keys).toEqual({ mute: ['n'] });
    expect(k.unsent()).toBeNull();
  });

  it('give nothing when neither has any', async () => {
    const k = await load();
    k.followAccount(ME);
    await settle();
    expect(k.api.post).not.toHaveBeenCalled();
    expect(k.server.keys).toBeNull();
  });

  it('send each change while logged in, and none once logged out', async () => {
    const k = await load({}, {});
    k.followAccount(ME);
    await settle();
    k.setKey('mute', -1, 'n');
    await settle();
    expect(k.server.keys).toEqual({ mute: ['m', 'n'] });
    k.leaveAccount();
    k.removeKey('mute', 0);
    await settle();
    expect(k.server.keys).toEqual({ mute: ['m', 'n'] });
    expect(k.kept()).toEqual({ mute: ['n'] });
  });

  it('send the latest last when changes come fast', async () => {
    const k = await load({}, {});
    k.followAccount(ME);
    await settle();
    k.setKey('mute', -1, 'n');
    k.setKey('mute', -1, 'b');
    k.setKey('mute', -1, 'v');
    await settle();
    await settle();
    expect(k.server.keys).toEqual({ mute: ['m', 'n', 'b', 'v'] });
  });

  it('keep a change made offline, and send it before taking the account’s', async () => {
    const k = await load({}, { mute: ['x'] });
    k.followAccount(ME);
    await settle();
    k.server.down = true;
    k.setKey('mute', -1, 'n');
    await settle();
    expect(k.unsent()).toBe(ME);

    // A reload while it's still unsent: this device's are the newer.
    const again = await load({ [KEY]: JSON.stringify(k.all()), [UNSENT]: JSON.stringify(ME) }, { mute: ['x'] });
    again.followAccount(ME);
    await settle();
    expect(again.server.keys).toEqual({ mute: ['x', 'n'] });
    expect(again.readBindings().mute).toEqual(['x', 'n']);
    expect(again.unsent()).toBeNull();
    expect(again.api.get).not.toHaveBeenCalled();
  });

  it('leave this device’s as they are when the server can’t be reached', async () => {
    const k = await load({ [KEY]: JSON.stringify({ mute: ['n'] }) }, { mute: ['x'] });
    k.server.down = true;
    k.followAccount(ME);
    await settle();
    expect(k.readBindings().mute).toEqual(['n']);
  });

  it('never give one account a change another left unsent', async () => {
    const k = await load({ [KEY]: JSON.stringify({ mute: ['n'] }), [UNSENT]: JSON.stringify('other@example.com') }, { mute: ['x'] });
    k.followAccount(ME);
    await settle();
    expect(k.api.post).not.toHaveBeenCalled();
    expect(k.readBindings().mute).toEqual(['x']);
    expect(k.unsent()).toBeNull();
  });

  it('leave the keys of actions this build doesn’t have as they are', async () => {
    const k = await load({}, { mute: ['x'], fromNewerApp: ['q'] }, { fromNewerApp: 5 });
    k.followAccount(ME);
    await settle();
    expect(k.readBindings().mute).toEqual(['x']);
    k.setKey('mute', -1, 'n');
    await settle();
    expect(k.server.keys).toEqual({ fromNewerApp: ['q'], mute: ['x', 'n'] });
  });

  it('keep the newest change of each action, a device back late undoing nothing', async () => {
    const now = vi.spyOn(Date, 'now');
    now.mockReturnValue(1000);
    const k = await load({}, { mute: ['m', 'x'] }, { mute: 500 });
    k.followAccount(ME);
    await settle();
    k.server.down = true;
    k.setKey('mute', -1, 'n');
    k.setKey('full', -1, 'u');
    await settle();
    // Another device changes two meanwhile, one of them the same.
    k.server.keys = { mute: ['m'], bigger: ['z'] };
    k.server.at = { mute: 2000, bigger: 2000 };
    k.server.down = false;

    const back = await load({ [KEY]: JSON.stringify(k.all()), [UNSENT]: JSON.stringify(ME) }, k.server.keys, k.server.at);
    back.followAccount(ME);
    await settle();
    expect(back.server.keys).toEqual({ mute: ['m'], bigger: ['z'], full: ['f', 'u'] });
    const b = back.readBindings();
    expect([b.mute, b.bigger, b.full]).toEqual([['m'], ['z'], ['f', 'u']]);
    expect(back.unsent()).toBeNull();
    expect(back.api.post).toHaveBeenCalledTimes(1);
  });

  it('take one put back to its own keys on another device', async () => {
    const k = await load({ [KEY]: JSON.stringify({ mute: ['n'], at: { mute: 1000 } }) }, {}, { mute: 2000 });
    k.followAccount(ME);
    await settle();
    expect(k.readBindings().mute).toEqual(['m']);
    expect(k.api.post).not.toHaveBeenCalled();
  });

  it('give a key two devices gave to two actions to the one changed last, and send nothing for it', async () => {
    const k = await load({}, { mute: ['m', 'n'], full: ['f', 'n'] }, { mute: 1000, full: 2000 });
    k.followAccount(ME);
    await settle();
    expect(k.readBindings().mute).toEqual(['m']);
    expect(k.readBindings().full).toEqual(['f', 'n']);
    await settle();
    expect(k.api.post).not.toHaveBeenCalled();
    // The next change says so to the account as well.
    k.setKey('bigger', -1, 'z');
    await settle();
    expect(k.server.keys!.full).toEqual(['f', 'n']);
    expect(k.server.keys!.mute ?? ['m']).toEqual(['m']);
  });

  it('keep a change made while the last was on its way', async () => {
    const k = await load({}, {});
    k.followAccount(ME);
    await settle();
    k.setKey('mute', -1, 'n');
    k.setKey('full', -1, 'u');
    await settle();
    await settle();
    expect(k.server.keys).toEqual({ mute: ['m', 'n'], full: ['f', 'u'] });
    expect(k.readBindings().full).toEqual(['f', 'u']);
    expect(k.unsent()).toBeNull();
  });

  it('send nothing for a change another tab made', async () => {
    const tab = new EventTarget();
    vi.stubGlobal('window', tab);
    vi.stubGlobal('document', Object.assign(new EventTarget(), { visibilityState: 'visible' }));
    const k = await load({}, {});
    k.followAccount(ME);
    await settle();
    localStorage.setItem(KEY, JSON.stringify({ mute: ['n'], at: { mute: 1000 } }));
    tab.dispatchEvent(Object.assign(new Event('storage'), { key: KEY }));
    await settle();
    expect(k.readBindings().mute).toEqual(['n']);
    expect(k.api.post).not.toHaveBeenCalled();
    // Its time goes up with this tab's next one.
    k.setKey('full', -1, 'u');
    await settle();
    expect(k.server.at.mute).toBe(1000);
  });

  it('send nothing queued once logged out', async () => {
    const k = await load({}, {});
    k.followAccount(ME);
    await settle();
    k.setKey('mute', -1, 'n');
    k.setKey('mute', -1, 'b');
    k.leaveAccount();
    await settle();
    await settle();
    expect(k.api.post).toHaveBeenCalledTimes(1);
  });
});
