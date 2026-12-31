import { useSyncExternalStore } from 'react';
import type { SpeechReady, SpeechState } from '@breader/shared/protocol';
import { api, ApiError, OfflineError } from '../../../lib/api';
import { canComeBack } from '../../../lib/keepTrying';
import { readLocal, writeLocal } from '../../../lib/store';
import type { VoiceInfo } from './catalog';

/*
 * The server voice: Breader's own computer reads aloud and sends each sentence's sound, for a phone
 * with Read on server on, or a device too slow to keep up itself (prefs.ts readsOnServer, able.ts,
 * server speech/), with the same voices as this device's. It's open to any
 * reader signed in with a confirmed address, so whether this one may use it, and which voices it
 * has, is asked of the server when a book or the voice sheet opens on such a device, and remembered
 * for when it can't be reached.
 *
 * Such a device reads only on the server, never itself mid-book: it couldn't keep up, and hasn't the
 * voice downloaded. Busy, starting again or away, the server is asked again after a moment, with
 * nothing shown: the sound made ahead covers most of it. Only once it has been away for minutes does
 * reading stop and say so (narration.ts).
 */

const KEY = 'breader.speech.v1';
let state = readLocal<SpeechState>(KEY, { allowed: false, voices: [] });
const subs = new Set<() => void>();
const tell = () => subs.forEach((f) => f());

/**
 * How many times the server is asked while it's busy or away, about two minutes of waiting. Asks, not
 * time, as a locked phone stops the page, and it goes on where it was once it's back.
 */
const AWAY_TRIES = 25;
/** A voice being made ready is waited for about a minute: nothing has been said yet, and the reader waits. */
const READY_TRIES = 14;
/** A sentence it couldn't make is tried this many more times. */
const TRIES = 2;
/** The longest a sentence's sound may take to come once its answer has started. */
const SOUND_MS = 20_000;
const wait = (ms: number) => new Promise((r) => window.setTimeout(r, ms));

/** Not open to this reader, or no such voice: asking again won't help. */
const NEVER = ['speech_not_allowed', 'speech_voice'];

/** Why it was given up on, as the reader is told. */
function reasonOf(e: unknown): unknown {
  if (e instanceof OfflineError) return new Error('This device is offline, and Breader’s computer reads aloud for it.');
  return e;
}

/**
 * Asks again while the server is busy or can't be reached (a second later, then two, up to five, `most`
 * times), or twice more if it couldn't make the sentence. Not once nobody wants it any more (`wanted`).
 */
async function again<T>(ask: () => Promise<T>, most: number, wanted: () => boolean): Promise<T> {
  let away = 0;
  let failed = 0;
  for (;;) {
    try {
      return await ask();
    } catch (e) {
      const code = e instanceof ApiError ? e.code : '';
      if (NEVER.includes(code) || !wanted()) throw reasonOf(e);
      if (code !== 'speech_failed' && canComeBack(e)) {
        away++;
        if (away >= most) throw reasonOf(e);
        await wait(Math.min(5_000, 1_000 * away));
        continue;
      }
      failed++;
      if (failed > TRIES) throw e;
      await wait(500);
    }
  }
}

/** An answer's sound, ready to play. One that breaks off or stops coming is as good as no answer. */
async function soundOf(res: Response) {
  const rate = Number(res.headers.get('x-rate'));
  const samples = Number(res.headers.get('x-samples'));
  const bytes = await res.arrayBuffer().catch(() => { throw new OfflineError(); });
  return { audio: await decode(bytes, rate, samples), rate };
}

/** The last ask of whether its voice is open to this reader. */
let asking = Promise.resolve();
/** How long play waits for that answer. */
const TOLD_MS = 3_000;

export function refreshSpeech(): Promise<void> {
  asking = askSpeech();
  return asking;
}

/**
 * Once the server has said whether its voice is open, if it's being asked. Play pressed at once in a
 * phone's first book would otherwise ask to download a voice the server reads with.
 */
export async function speechTold() {
  if (state.allowed) return;
  await Promise.race([asking, wait(TOLD_MS)]);
}

async function askSpeech() {
  try {
    const next = await api.laptop.get<SpeechState>('/v1/speech');
    if (next.allowed === state.allowed && next.voices.join() === state.voices.join()) return;
    state = next;
    writeLocal(KEY, state);
    tell();
  } catch {
    // Unreachable: what was known stands.
  }
}

export const speechAllowed = () => state.allowed;
export const useSpeech = () => useSyncExternalStore(
  (f) => { subs.add(f); return () => { subs.delete(f); }; },
  () => state,
);
/** The server reads with this voice. */
export const serverHas = (v: VoiceInfo | undefined) => !!v && state.voices.includes(v.key);

/**
 * Makes a voice ready on the server: the first time, its files download there, and `onBytes` says
 * how far. The server answers within 20 seconds either way, so this asks until it's done.
 */
export async function readyOnServer(v: VoiceInfo, onBytes: (loaded: number, total: number) => void) {
  for (;;) {
    // Pressed with no connection, the reader is told at once.
    const connected = () => navigator.onLine !== false;
    const r = await again(() => api.laptop.post<SpeechReady>('/v1/speech/ready', { voice: v.key }, 30_000), READY_TRIES, connected);
    onBytes(r.loaded, r.total);
    if (r.ready) return;
  }
}

/**
 * A sentence's sound from the server, as the voices on this device make it, at the voice's own pace.
 * Asked for until it comes, for minutes, while it's still `wanted`.
 */
export async function sayOnServer(v: VoiceInfo, text: string, wanted: () => boolean = () => true) {
  return again(async () => {
    const res = await api.laptop.say('/v1/speech/say', { voice: v.key, text }, 30_000);
    const late = wait(SOUND_MS).then(() => { throw new OfflineError(); });
    return Promise.race([soundOf(res), late]);
  }, AWAY_TRIES, wanted);
}

/*
 * MP3 back to samples, so it plays, lights words and moves things with the voice exactly as sound
 * made here does. An encoder puts 1,105 samples of nothing in front, which some browsers keep
 * (Chrome) and some take out; whatever is more than the sound's length is cut, from the front first.
 */
const DELAY = 1105;
const contexts = new Map<number, BaseAudioContext>();
type Offline = new (channels: number, length: number, rate: number) => BaseAudioContext;

async function decode(bytes: ArrayBuffer, rate: number, samples: number): Promise<Float32Array> {
  let ctx = contexts.get(rate);
  if (!ctx) {
    const W = window as unknown as { OfflineAudioContext?: Offline; webkitOfflineAudioContext?: Offline };
    const Ctx = W.OfflineAudioContext ?? W.webkitOfflineAudioContext!;
    ctx = new Ctx(1, 1, rate);
    contexts.set(rate, ctx);
  }
  // The callbacks, as older Safari has no promise here.
  const buf = await new Promise<AudioBuffer>((resolve, reject) => { void ctx.decodeAudioData(bytes, resolve, reject)?.catch?.(() => {}); });
  const d = buf.getChannelData(0);
  if (!samples || d.length <= samples) return d;
  const start = Math.min(DELAY, d.length - samples);
  return d.slice(start, start + samples);
}
