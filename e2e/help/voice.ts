import type { BrowserContext, Page, Route } from '@playwright/test';
import { API } from '../stack/places.ts';
import { HEADERS } from './manga.ts';

/*
 * What a voice says out loud: every sound the page's audio starts, in order, by the words it was made
 * from. A sound is known again by its loudest and lowest samples, as nothing else in it stays the same
 * between being made and being played.
 */

const RATE = 24_000;
const PEAK = 4_000;
const APART = 40;

/** A sentence's sound from a pretend server: a short hum, the `n`th as loud as no other. */
function hum(n: number, seconds: number): Buffer {
  const samples = Math.round(RATE * seconds);
  const wav = Buffer.alloc(44 + samples * 2);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(36 + samples * 2, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(RATE, 24);
  wav.writeUInt32LE(RATE * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(samples * 2, 40);
  const loud = PEAK + n * APART;
  for (let i = 0; i < samples; i++) wav.writeInt16LE(i % 100 < 50 ? loud : -loud, 44 + i * 2);
  return wav;
}

/** How the pretend server answers a sentence: 'ok', or with trouble of some kind. */
export type Answer = 'ok' | 'home away' | 'engine off' | 'gateway' | 'no answer' | 'slow';

export interface PretendVoice {
  /** From now on it answers so. */
  answers: (how: Answer) => void;
  /** How many sentences it had trouble with. */
  troubled: () => number;
  /** The sentences said out loud so far, in order. */
  said: (page: Page) => Promise<string[]>;
}

interface Heard { words?: string; loudest: number }

/** Notes each sound as it starts to play, and gives those this device made their words. */
export async function hearVoice(context: BrowserContext) {
  await context.addInitScript(() => {
    const heard: { url: string; loudest: number; words?: string }[] = [];
    const audios = new Set<HTMLMediaElement>();
    const wentOn: number[] = [];
    const words = new Map<number, string>();
    const sounds = new Map<string, Promise<number>>();
    Object.assign(window, { heard, audios, wentOn });

    const send = Worker.prototype.postMessage;
    const asked = new WeakMap<Worker, Map<number, string>>();
    Worker.prototype.postMessage = function told(this: Worker, message: { type?: string; id?: number; text?: string }, ...rest: unknown[]) {
      if (message?.type === 'say') {
        if (!asked.has(this)) {
          asked.set(this, new Map());
          this.addEventListener('message', ({ data }: MessageEvent<{ id: number; audio?: Float32Array }>) => {
            const text = asked.get(this)!.get(data.id);
            if (text === undefined || !data.audio) return;
            let most = 0;
            for (const sample of data.audio) most = Math.max(most, sample);
            words.set(Math.trunc(Math.min(1, most) * 0x7fff), text);
          });
        }
        asked.get(this)!.set(message.id!, message.text!);
      }
      Reflect.apply(send, this, [message, ...rest]);
    };

    const make = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (blob: Blob) => {
      const url = make(blob);
      if (blob.type === 'audio/wav') {
        sounds.set(url, blob.arrayBuffer().then((bytes) => new Int16Array(bytes, 44).reduce((a, b) => Math.max(a, b), 0)));
      }
      return url;
    };
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function started(this: HTMLMediaElement) {
      const sound = sounds.get(this.src);
      if (sound && !audios.has(this)) {
        audios.add(this);
        this.addEventListener('seeked', () => wentOn.push(this.currentTime));
      }
      // Going on from where it was isn't saying it again.
      if (sound && this.currentTime === 0 && heard.at(-1)?.url !== this.src) {
        const now: { url: string; loudest: number; words?: string } = { url: this.src, loudest: 0 };
        heard.push(now);
        void sound.then((loudest) => {
          now.loudest = loudest;
          now.words = words.get(loudest);
        });
      }
      return play.call(this);
    };
  });
}

/** The phone's sound breaks off under the page, which is told no more than that. Gives how far in it was, in seconds. */
export const breakSound = (page: Page) => page.evaluate(() => {
  const { audios } = window as unknown as { audios: Set<HTMLMediaElement> };
  const [audio] = audios;
  const at = audio.currentTime;
  audio.dispatchEvent(new Event('error'));
  return at;
});

/** How far in, in seconds, each sound it broke off in went on from. */
export const wentOnAt = (page: Page) => page.evaluate(() => (window as unknown as { wentOn: number[] }).wentOn);

const heardOn = (page: Page) => page.evaluate(() => (window as unknown as { heard: Heard[] }).heard.map(({ words, loudest }) => ({ words, loudest })));

/** What this device's own voice said out loud, in order. */
export async function saidHere(page: Page): Promise<string[]> {
  const heard = await heardOn(page);
  return heard.filter(({ loudest }) => loudest > 1).map(({ words }) => words ?? '?');
}

/** A server that reads aloud for a phone, each sentence a short hum, and has trouble when told to. */
export async function pretendVoice(context: BrowserContext, seconds = 0.35): Promise<PretendVoice> {
  await hearVoice(context);
  const texts: string[] = [];
  let now: Answer = 'ok';
  let troubled = 0;
  const headers = { ...HEADERS, 'access-control-expose-headers': 'x-rate, x-samples' };
  const away = (route: Route, status: number, code: string) => route.fulfill({ status, headers, json: { code, message: 'No.' } });

  const sound = (route: Route, text: string) => route.fulfill({
    headers: { ...headers, 'x-rate': String(RATE), 'x-samples': String(Math.round(RATE * seconds)) },
    contentType: 'audio/mpeg',
    body: hum(texts.indexOf(text), seconds),
  });

  async function say(route: Route) {
    const { text } = route.request().postDataJSON() as { text: string };
    // The server keeps what it has said: only its engine is away, and that's asked for nothing it said before.
    if (texts.includes(text)) return sound(route, text);
    if (now !== 'ok') troubled++;
    if (now === 'home away') return away(route, 503, 'laptop_off');
    if (now === 'engine off') return away(route, 503, 'speech_busy');
    if (now === 'gateway') return route.fulfill({ status: 502, headers, contentType: 'text/html', body: '<h1>Bad gateway</h1>' });
    if (now === 'no answer') return route.abort('connectionreset');
    if (now === 'slow') await new Promise((done) => { setTimeout(done, 4000); });
    if (!texts.includes(text)) texts.push(text);
    return sound(route, text);
  }

  await context.route((url) => url.origin === API && url.pathname.startsWith('/v1/speech'), async (route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') return route.fallback();
    const { pathname } = new URL(request.url());
    if (pathname === '/v1/speech/say') return say(route);
    if (pathname === '/v1/speech/ready') return route.fulfill({ headers, json: { ready: true, loaded: 1, total: 1 } });
    return route.fulfill({ headers, json: { allowed: true, voices: ['phonon:everly'] } });
  });

  return {
    answers: (how) => { now = how; },
    troubled: () => troubled,
    said: async (page) => {
      const heard = await heardOn(page);
      return heard.filter(({ loudest }) => loudest >= PEAK - 1).map(({ loudest }) => texts[Math.round((loudest - PEAK) / APART)] ?? '?');
    },
  };
}
