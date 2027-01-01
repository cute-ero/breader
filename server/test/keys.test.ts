import { describe, expect, it, vi } from 'vitest';
import { browser } from './helpers.ts';

// Account emails go nowhere in tests.
vi.mock('../src/lib/mail.ts', () => ({ sendMail: async () => {} }));

type B = ReturnType<typeof browser>;
const email = () => `keys-${Math.random().toString(36).slice(2, 10)}@example.com`;
const PASSWORD = 'correct horse battery';

async function signUp(b: B, address = email()) {
  const r = await b.post('/v1/auth/sign-up/email', { email: address, password: PASSWORD, name: address.split('@')[0] });
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  return address;
}

describe('keyboard shortcuts for an account', () => {
  it('needs a login', async () => {
    const b = browser();
    expect((await b.get('/v1/account/keys')).status).toBe(401);
    expect((await b.post('/v1/account/keys', { keys: {} })).status).toBe(401);
  });

  it('has none until saved, then gives them to every device logged in to it', async () => {
    const phone = browser();
    const address = await signUp(phone);
    expect((await phone.get('/v1/account/keys')).body).toEqual({ keys: null });

    const keys = { full: [], nextPage: ['ArrowRight', 'PageDown', ' ', 'f'] };
    expect((await phone.post('/v1/account/keys', { keys })).status).toBe(200);

    const laptop = browser();
    const r = await laptop.post('/v1/auth/sign-in/email', { email: address, password: PASSWORD });
    expect(r.status).toBe(200);
    expect((await laptop.get('/v1/account/keys')).body).toEqual({ keys, at: {} });
  });

  it('keeps the last saved, defaults too', async () => {
    const b = browser();
    await signUp(b);
    await b.post('/v1/account/keys', { keys: { mute: ['n'] } });
    await b.post('/v1/account/keys', { keys: {} });
    expect((await b.get('/v1/account/keys')).body).toEqual({ keys: {}, at: {} });
  });

  it('keeps the newest change of each action, whichever device sent it, and answers with them all', async () => {
    const b = browser();
    await signUp(b);
    const save = async (keys: object, at: object) => (await b.post('/v1/account/keys', { keys, at })).body;
    await save({ mute: ['n'], full: ['g'] }, { mute: 1000, full: 1000 });
    const first = { keys: { mute: ['b'], full: ['g'], bigger: ['z'] }, at: { mute: 3000, full: 1000, bigger: 3000 } };
    expect(await save({ mute: ['b'], bigger: ['z'] }, { mute: 3000, bigger: 3000 })).toEqual(first);
    // Away since before: its older one undoes nothing, its newer one stays.
    const second = { keys: { mute: ['b'], full: ['h'], bigger: ['z'] }, at: { mute: 3000, full: 2000, bigger: 3000 } };
    expect(await save({ mute: ['n'], full: ['h'] }, { mute: 1000, full: 2000 })).toEqual(second);
    // Back to its own keys: gone, its time kept.
    const third = { keys: { full: ['h'], bigger: ['z'] }, at: { mute: 4000, full: 2000, bigger: 3000 } };
    expect(await save({}, { mute: 4000 })).toEqual(third);
    expect((await b.get('/v1/account/keys')).body).toEqual(third);
  });

  it('takes an app from before times as having the whole set, but for what a newer app changed', async () => {
    const b = browser();
    await signUp(b);
    await b.post('/v1/account/keys', { keys: { mute: ['n'], full: ['g'] } });
    await b.post('/v1/account/keys', { keys: { bigger: ['z'] }, at: { bigger: 1000 } });
    const r = await b.post('/v1/account/keys', { keys: { full: ['h'], bigger: ['y'] } });
    expect(r.body).toEqual({ keys: { full: ['h'], bigger: ['z'] }, at: { bigger: 1000 } });
  });

  it('counts a change from a clock that’s ahead as made now', async () => {
    const b = browser();
    await signUp(b);
    const before = Date.now();
    const r = await b.post('/v1/account/keys', { keys: { mute: ['n'] }, at: { mute: before + 86_400_000 } });
    expect(r.body.at.mute).toBeGreaterThanOrEqual(before);
    expect(r.body.at.mute).toBeLessThanOrEqual(Date.now());
  });

  it('keeps every device’s change when they all send at once', async () => {
    const b = browser();
    await signUp(b);
    const names = Array.from({ length: 12 }, (_, i) => `action${i}`);
    const sent = await Promise.all(names.map((name) => b.post('/v1/account/keys', { keys: { [name]: ['n'] }, at: { [name]: 1000 } })));
    expect(sent.map((r) => r.status)).toEqual(names.map(() => 200));
    const { body } = await b.get('/v1/account/keys');
    expect(Object.keys(body.keys).sort()).toEqual([...names].sort());
  });

  it('keeps each account’s own', async () => {
    const a = browser();
    const b = browser();
    await signUp(a);
    await signUp(b);
    await a.post('/v1/account/keys', { keys: { mute: ['n'] } });
    expect((await b.get('/v1/account/keys')).body).toEqual({ keys: null });
  });

  it('refuses anything but actions and their keys', async () => {
    const b = browser();
    await signUp(b);
    expect((await b.post('/v1/account/keys', { keys: { mute: 'n' } })).status).toBe(400);
    expect((await b.post('/v1/account/keys', { keys: { mute: [''] } })).status).toBe(400);
    expect((await b.post('/v1/account/keys', {})).status).toBe(400);
    expect((await b.post('/v1/account/keys', { keys: { mute: ['x'.repeat(40_000)] } })).status).toBe(400);
    expect((await b.post('/v1/account/keys', { keys: {}, at: { mute: 'now' } })).status).toBe(400);
    // Nor more than that in all, a little at a time.
    const half = ['x'.repeat(20_000)];
    expect((await b.post('/v1/account/keys', { keys: { a: half }, at: { a: 1 } })).status).toBe(200);
    expect((await b.post('/v1/account/keys', { keys: { b: half }, at: { b: 1 } })).status).toBe(400);
    expect(Object.keys((await b.get('/v1/account/keys')).body.keys)).toEqual(['a']);
  });
});
