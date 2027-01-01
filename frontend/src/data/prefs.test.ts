import { AT, fitting, only, stamped, withoutTimes, withPrefs } from '@breader/shared/prefs';
import { PREFS_CHARS } from '@breader/shared/limits';
import { describe, expect, it } from 'vitest';

/* The synced settings on two devices and the server: the newest change of each wins (shared/src/prefs.ts). */

type Fields = Record<string, unknown>;

/** A reader's devices and their server, the clock told by the test. */
function reader(start: Fields = {}) {
  let server = start;
  const device = () => {
    let here: Fields = { ...start };
    let waiting: Fields | null = null;
    return {
      get here() { return here; },
      /** The reader changes settings here at `now`. */
      change(names: Fields, now: number) {
        const next = stamped(here, { ...here, ...names }, now);
        here = next;
        const sent = fitting(only(next, Object.keys(names)));
        waiting = waiting === null ? sent : withPrefs(waiting, sent);
      },
      /** Back online: what waits goes up, and what the server has comes back. */
      sync(now: number) {
        if (waiting !== null) server = withPrefs(server, JSON.parse(JSON.stringify(waiting)) as Fields, now);
        waiting = null;
        here = { ...here, ...server };
      },
    };
  };
  return { device, get server() { return server; } };
}

describe('the newest change', () => {
  it('wins whichever device sends last', () => {
    const r = reader({ theme: 'day' });
    const phone = r.device();
    const laptop = r.device();
    laptop.change({ theme: 'dusk' }, 100);
    phone.change({ theme: 'night' }, 200);
    phone.sync(210);
    // Offline till now, with the older change.
    laptop.sync(900);
    phone.sync(910);
    expect(withoutTimes(r.server)).toEqual({ theme: 'night' });
    expect(laptop.here.theme).toBe('night');
    expect(phone.here.theme).toBe('night');
  });

  it('is told for each switch apart, and for each field of a book’s look', () => {
    const r = reader({ trackers: { sync: false, auto: false, all: false }, mangaOwn: { one: { dir: 'rtl', layout: 'pages' } } });
    const phone = r.device();
    const laptop = r.device();
    phone.change({ trackers: { sync: true, auto: true, all: false } }, 100);
    phone.change({ mangaOwn: { one: { dir: 'rtl', layout: 'pages', narrow: 'panels' } } }, 110);
    phone.sync(120);
    // It still has Sync off, and the manga without the phone's layout.
    laptop.change({ trackers: { sync: false, auto: false, all: true } }, 200);
    laptop.change({ mangaOwn: { one: { dir: 'ltr', layout: 'pages' } } }, 210);
    laptop.sync(220);
    phone.sync(230);
    for (const prefs of [r.server, laptop.here, phone.here]) {
      expect(withoutTimes(prefs)).toEqual({ trackers: { sync: true, auto: true, all: true }, mangaOwn: { one: { dir: 'ltr', layout: 'pages', narrow: 'panels' } } });
    }
  });

  it('is the one switch changed: another sent along, never changed there, undoes nothing', () => {
    const kept = { trackers: { sync: false, auto: true } };
    const sent = { trackers: { sync: true, auto: false }, [AT]: { trackers: { sync: 5 } } };
    expect(withoutTimes(withPrefs(kept, sent, 10))).toEqual({ trackers: { sync: true, auto: true } });
  });

  it('is kept as it was taken away, though an older device still has it', () => {
    const r = reader({ sayAs: { mei: 'may', kaname: 'kah nah meh' } });
    const phone = r.device();
    const laptop = r.device();
    phone.change({ sayAs: { kaname: 'kah nah meh' } }, 100);
    phone.sync(110);
    laptop.change({ sayAs: { mei: 'may', kaname: 'kah nah meh', rei: 'ray' } }, 200);
    laptop.sync(210);
    expect(withoutTimes(r.server)).toEqual({ sayAs: { kaname: 'kah nah meh', rei: 'ray' } });
    // Said again after, it's back.
    laptop.change({ sayAs: { kaname: 'kah nah meh', rei: 'ray', mei: 'my' } }, 300);
    laptop.sync(310);
    expect((r.server.sayAs as Fields).mei).toBe('my');
  });

  it('is the later of two made offline on one device', () => {
    const r = reader({ trackers: { sync: true, all: true } });
    const phone = r.device();
    phone.change({ trackers: { sync: false, all: true } }, 100);
    phone.change({ trackers: { sync: true, all: true } }, 200);
    phone.change({ theme: 'dusk' }, 300);
    phone.sync(400);
    expect(withoutTimes(r.server)).toEqual({ trackers: { sync: true, all: true }, theme: 'dusk' });
  });

  it('wins though its device’s clock is behind, once it had the one before', () => {
    const r = reader();
    const phone = r.device();
    const laptop = r.device();
    phone.change({ theme: 'night' }, 5000);
    phone.sync(5000);
    laptop.sync(5100);
    laptop.change({ theme: 'day' }, 200);
    laptop.sync(5200);
    expect(r.server.theme).toBe('day');
  });

  it('isn’t one by a clock that’s ahead: it holds no longer than any other', () => {
    const r = reader();
    const phone = r.device();
    const laptop = r.device();
    phone.change({ theme: 'night' }, 9_000_000);
    phone.sync(1000);
    laptop.change({ theme: 'day' }, 2000);
    laptop.sync(2010);
    phone.sync(2020);
    expect(r.server.theme).toBe('day');
    expect(phone.here.theme).toBe('day');
  });

  it('of someone’s voice in a series wins for them, and a reshuffle over both', () => {
    const r = reader();
    const phone = r.device();
    const laptop = r.device();
    phone.change({ castVoices: { saga: { lead: 'zoey', foe: 'delia' } } }, 200);
    phone.sync(210);
    laptop.change({ castVoices: { saga: { lead: 'everly', friend: 'hadley' } } }, 100);
    laptop.sync(300);
    expect(r.server.castVoices).toEqual({ saga: { lead: 'zoey', foe: 'delia', friend: 'hadley' } });
    laptop.change({ castVoices: { saga: { lead: 'june', round: 1 } } }, 400);
    laptop.sync(410);
    phone.change({ castVoices: { saga: { lead: 'zoey', foe: 'zoey' } } }, 500);
    phone.sync(510);
    expect(r.server.castVoices).toEqual({ saga: { lead: 'june', round: 1 } });
  });
});

describe('settings sent with no times', () => {
  it('by an older app, win over others with none, and never over a change with one', () => {
    const kept = { theme: 'dusk', names: 'Mine', at: { theme: 100 } };
    expect(withPrefs(kept, { theme: 'day', names: 'Ours' })).toEqual({ theme: 'dusk', names: 'Ours', at: { theme: 100 } });
  });

  it('by an older app that got the times with them, are as old as they are', () => {
    const kept = { theme: 'night', trackers: { sync: true }, at: { theme: 300, trackers: { sync: 200 } } };
    const old = { theme: 'night', trackers: { sync: false }, at: { theme: 300, trackers: { sync: 100 } } };
    expect(withPrefs(kept, old)).toEqual(kept);
  });

  it('are nothing to go by when they make no sense', () => {
    for (const at of ['soon', [1], { theme: 'soon' }, { theme: { a: 5 } }, null]) {
      expect(withPrefs({ theme: 'dusk', at: { theme: 100 } }, { theme: 'day', at })).toEqual({ theme: 'dusk', at: { theme: 100 } });
      expect(withPrefs({}, { theme: 'day', at })).toMatchObject({ theme: 'day' });
    }
  });
});

describe('a change', () => {
  it('has a time for only what isn’t as it was, later than the one it had', () => {
    const before = { book: { font: 'dongle', size: 22 }, theme: 'day', v: 6, at: { book: { size: 500 } } };
    expect(stamped(before, { ...before, v: 7, book: { font: 'dongle', size: 23 } }, 400)).toEqual({ ...before, v: 7, book: { font: 'dongle', size: 23 }, at: { book: { size: 501 } } });
    expect(stamped(before, { ...before }, 900)).toEqual(before);
    expect(stamped({ theme: 'day' }, { theme: 'day' }, 900)).toEqual({ theme: 'day' });
  });
});

describe('settings too long for a push', () => {
  const people = (n: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`person-${i}`, 'everly']));

  it('forget their oldest times first, never the newest', () => {
    const manga = Array.from({ length: 300 }, (_, i) => `b${String(i).padStart(16, '0')}`);
    const mangaOwn = Object.fromEntries(manga.map((id) => [id, { dir: 'ltr', narrow: 'panels' }]));
    const at = { theme: 9_999_999_999_999, mangaOwn: Object.fromEntries(manga.map((id, i) => [id, { dir: 1_798_000_000_000 + i, narrow: 1_798_000_000_000 + i }])) };
    const castVoices = { saga: people(10) };
    const prefs = { theme: 'dusk', mangaOwn, castVoices, at };
    expect(JSON.stringify(prefs).length).toBeGreaterThan(PREFS_CHARS);
    const kept = fitting(prefs);
    expect(JSON.stringify(kept).length).toBeLessThanOrEqual(PREFS_CHARS);
    expect(withoutTimes(kept)).toEqual(withoutTimes(prefs));
    const times = kept.at as { theme: number; mangaOwn: Fields };
    expect(times.theme).toBe(9_999_999_999_999);
    expect(Object.keys(times.mangaOwn)).toEqual(manga.slice(-Object.keys(times.mangaOwn).length));
    expect(Object.keys(times.mangaOwn).length).toBeGreaterThan(20);
  });

  it('let a series’ picks go as if never there, not as taken away', () => {
    const castVoices = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`series:${i}`, people(100)]));
    const at = { theme: 400, castVoices: Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`series:${i}`, 100 + i])) };
    const sent = fitting({ theme: 'dusk', castVoices, at });
    const left = Object.keys(sent.castVoices as Fields);
    expect(left.length).toBeLessThan(30);
    expect(left).toContain('series:29');
    expect(Object.keys((sent.at as { castVoices: Fields }).castVoices)).toEqual(left);
    // The server had the first series, and keeps it.
    const kept = withPrefs({ castVoices: { 'series:0': { lead: 'zoey' } }, at: { castVoices: { 'series:0': 100 } } }, { ...sent, castVoices: { 'series:29': { lead: 'june' } } });
    expect(kept.castVoices).toEqual({ 'series:0': { lead: 'zoey' }, 'series:29': { lead: 'june' } });
  });
});
