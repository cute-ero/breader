import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { voiceByKey } from './catalog';

/*
 * A sentence asked of the server (server.ts) while it starts again, is away, or stops halfway: it's
 * asked for until it comes, and every wait ends.
 */

const say = vi.hoisted(() => vi.fn<() => Promise<Response>>());
const post = vi.hoisted(() => vi.fn<() => Promise<object>>());
const get = vi.hoisted(() => vi.fn<() => Promise<object>>());
vi.mock('../../../lib/api', () => {
  class ApiError extends Error {
    readonly status: number;
    readonly code: string;
    constructor(status: number, code: string) {
      super(code);
      this.status = status;
      this.code = code;
    }
  }
  return { api: { laptop: { say, post, get } }, ApiError, OfflineError: class OfflineError extends Error {} };
});
const { ApiError, OfflineError } = await import('../../../lib/api');
const { readyOnServer, refreshSpeech, sayOnServer, speechTold } = await import('./server');

const everly = voiceByKey('phonon:everly')!;
const SOUND = new Float32Array([0.1, 0.2]);
const answer = (body: BodyInit = 'mp3') => new Response(body, { headers: { 'x-rate': '24000', 'x-samples': '2' } });
const awayWith = (status: number, code: string) => new ApiError(status, code, code);

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('window', {
    setTimeout,
    OfflineAudioContext: class {
      decodeAudioData(_: ArrayBuffer, done: (b: unknown) => void) { done({ getChannelData: () => SOUND }); }
    },
  });
  say.mockReset();
  post.mockReset();
  get.mockReset();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Asks for a sentence, and says how it went. */
function ask(wanted?: () => boolean) {
  const went = { how: 'waiting' };
  sayOnServer(everly, 'One.', wanted).then(() => { went.how = 'said'; }, (e: Error) => { went.how = e.message; });
  return went;
}

describe('a sentence asked of the server', () => {
  const AWAY = [
    ['its gateway says it’s down', () => awayWith(503, 'laptop_off')],
    ['its engine starts again', () => awayWith(503, 'speech_busy')],
    ['the server asked instead has no voice', () => awayWith(503, 'speech_off')],
    ['the phone loses its signal', () => new OfflineError()],
    ['too much is asked of it', () => awayWith(429, 'slow_down')],
  ] as const;
  for (const [what, error] of AWAY) {
    it(`comes once it’s back, half a minute after ${what}`, async () => {
      let back = false;
      say.mockImplementation(async () => {
        if (!back) throw error();
        return answer();
      });
      const went = ask();
      await vi.advanceTimersByTimeAsync(30_000);
      expect(went.how).toBe('waiting');
      back = true;
      await vi.advanceTimersByTimeAsync(5_000);
      expect(went.how).toBe('said');
    });
  }

  it('is asked for again when its sound stops coming halfway, or breaks off', async () => {
    const never = new ReadableStream({ start: (c) => c.enqueue(new Uint8Array(3)) });
    const broken = new ReadableStream({ start: (c) => c.error(new TypeError('network error')) });
    say.mockResolvedValueOnce(answer(never)).mockResolvedValueOnce(answer(broken)).mockResolvedValueOnce(answer());
    const went = ask();
    await vi.advanceTimersByTimeAsync(25_000);
    expect(went.how).toBe('said');
    expect(say).toHaveBeenCalledTimes(3);
  });

  it('is given up on after a few minutes, with the reason', async () => {
    say.mockImplementation(async () => { throw awayWith(503, 'laptop_off'); });
    const went = ask();
    await vi.advanceTimersByTimeAsync(3 * 60_000);
    expect(went.how).toBe('laptop_off');
  });

  it('is tried three times when the server can’t make it, and once when the reader may not', async () => {
    say.mockImplementation(async () => { throw awayWith(500, 'speech_failed'); });
    const failed = ask();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(failed.how).toBe('speech_failed');
    expect(say).toHaveBeenCalledTimes(3);
    say.mockReset().mockImplementation(async () => { throw awayWith(403, 'speech_not_allowed'); });
    const refused = ask();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(refused.how).toBe('speech_not_allowed');
    expect(say).toHaveBeenCalledTimes(1);
  });

  it('is asked for no more once the reader stopped', async () => {
    say.mockImplementation(async () => { throw awayWith(503, 'laptop_off'); });
    let reading = true;
    ask(() => reading);
    await vi.advanceTimersByTimeAsync(2_000);
    reading = false;
    await vi.advanceTimersByTimeAsync(5_000);
    const asks = say.mock.calls.length;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(say).toHaveBeenCalledTimes(asks);
  });
});

describe('play, while the server is asked whether its voice is open', () => {
  const told = () => {
    const went = { how: 'waiting' };
    void speechTold().then(() => { went.how = 'told'; });
    return went;
  };

  it('waits for nothing when nothing was asked', async () => {
    const went = told();
    await vi.advanceTimersByTimeAsync(0);
    expect(went.how).toBe('told');
  });

  it('waits three seconds at most, and not once the server is away', async () => {
    get.mockReturnValueOnce(new Promise(() => {}));
    void refreshSpeech();
    const slow = told();
    await vi.advanceTimersByTimeAsync(2_900);
    expect(slow.how).toBe('waiting');
    await vi.advanceTimersByTimeAsync(100);
    expect(slow.how).toBe('told');
    get.mockRejectedValueOnce(awayWith(503, 'laptop_off'));
    void refreshSpeech();
    const away = told();
    await vi.advanceTimersByTimeAsync(0);
    expect(away.how).toBe('told');
  });

  it('waits for the answer, and never again once its voice is open', async () => {
    get.mockImplementation(() => new Promise((done) => { setTimeout(() => done({ allowed: true, voices: [everly.key] }), 1_000); }));
    void refreshSpeech();
    const first = told();
    await vi.advanceTimersByTimeAsync(900);
    expect(first.how).toBe('waiting');
    await vi.advanceTimersByTimeAsync(100);
    expect(first.how).toBe('told');
    void refreshSpeech();
    const later = told();
    await vi.advanceTimersByTimeAsync(0);
    expect(later.how).toBe('told');
    await vi.advanceTimersByTimeAsync(1_000);
  });
});

describe('a voice made ready on the server', () => {
  const ready = () => {
    const went = { how: 'waiting' };
    readyOnServer(everly, () => {}).then(() => { went.how = 'ready'; }, (e: Error) => { went.how = e.message; });
    return went;
  };

  it('is waited for while its engine starts again, a minute at most', async () => {
    post.mockRejectedValueOnce(awayWith(503, 'speech_busy')).mockRejectedValueOnce(awayWith(503, 'laptop_off'));
    post.mockResolvedValueOnce({ ready: true, loaded: 1, total: 1 });
    const back = ready();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(back.how).toBe('ready');
    post.mockReset().mockImplementation(async () => { throw awayWith(503, 'laptop_off'); });
    const away = ready();
    await vi.advanceTimersByTimeAsync(40_000);
    expect(away.how).toBe('waiting');
    await vi.advanceTimersByTimeAsync(30_000);
    expect(away.how).toBe('laptop_off');
  });

  it('is given up on at once with no connection', async () => {
    vi.stubGlobal('navigator', { onLine: false });
    post.mockImplementation(async () => { throw new OfflineError(); });
    const went = ready();
    await vi.advanceTimersByTimeAsync(0);
    expect(went.how).toMatch(/offline/);
  });
});
