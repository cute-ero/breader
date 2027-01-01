// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { ReaderSettings } from './settings';

/* What the reader's controls send the reader's other devices. */

const KEY = 'breader.reader.v1';
const sent: unknown[] = [];
vi.mock('../../data/sync', () => ({ record: (m: { prefs: unknown }) => sent.push(m.prefs) }));

let root: Root;
let settings: ReaderSettings;
let update: (fn: (s: ReaderSettings) => ReaderSettings) => void;

/** Opens the reader's controls on a device that has these settings. */
async function open(saved: object) {
  localStorage.setItem(KEY, JSON.stringify(saved));
  vi.resetModules();
  const { useReaderSettings } = await import('./settings');
  const Controls = () => {
    [settings, update] = useReaderSettings();
    return null;
  };
  await act(async () => root.render(createElement(Controls)));
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  sent.length = 0;
  root = createRoot(document.createElement('div'));
});
afterEach(async () => {
  await act(async () => root.unmount());
  localStorage.clear();
  vi.unstubAllGlobals();
});

it('is what was changed alone, not what this device has of the rest', async () => {
  await open({ v: 6, theme: 'day', trackers: { sync: false } });
  await act(async () => update((s) => ({ ...s, theme: 'night' })));
  await act(async () => update((s) => ({ ...s, mangaWidth: 800 })));
  expect(sent).toEqual([{ theme: 'night', v: 6 }, { mangaWidth: 800, v: 6 }]);
});

it('is both of two changes made at once', async () => {
  await open({ v: 6, theme: 'day', trackers: { sync: false } });
  await act(async () => {
    update((s) => ({ ...s, theme: 'night' }));
    update((s) => ({ ...s, mangaWidth: 800 }));
  });
  expect(sent).toEqual([{ theme: 'night', mangaWidth: 800, v: 6 }]);
});

it('is nothing for settings that came from another device', async () => {
  await open({ v: 6, theme: 'day', trackers: { sync: false } });
  localStorage.setItem(KEY, JSON.stringify({ v: 6, theme: 'dusk', trackers: { sync: true } }));
  await act(async () => { window.dispatchEvent(new Event('breader:settings')); });
  expect(settings.theme).toBe('dusk');
  expect(sent).toEqual([]);
});

it('is only what a new version of the app changed, as it opens', async () => {
  await open({ v: 5, theme: 'day', mangaDir: 'rtl', trackers: { sync: false } });
  expect(sent).toEqual([{ mangaDir: 'ltr', v: 6 }]);
});
