// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Reply, Request } from './tts.worker';

/*
 * Sound that stops with nothing said (speaker.ts, browser.ts): an engine that dies or hangs, a
 * phone's audio that stands still, a browser's voice that never says it finished. None is waited on
 * for ever, and none says the sentence from its start again.
 */

vi.mock('../../../lib/api', () => ({ api: { onVia: () => {} }, ApiError: class extends Error {}, OfflineError: class extends Error {} }));
vi.mock('./store', async (from) => ({ ...(await from<object>()), has: async () => true }));
vi.mock('./prefs', () => ({ onServer: () => false }));
vi.mock('./frame', () => ({ framed: () => ({ blob: new Blob(), shift: 0 }), wav: () => new Blob() }));

type Asked = Request & { id: number };
/** The engine's worker: it answers all but what `hangs`. */
class FakeWorker {
  static all: FakeWorker[] = [];
  static hangs = false;
  static fails = 0;
  onmessage: ((e: { data: Reply }) => void) | null = null;
  onerror: ((e: { message: string }) => void) | null = null;
  ended = false;
  constructor() { FakeWorker.all.push(this); }
  postMessage({ id, type }: Asked) {
    if (type === 'say' && FakeWorker.hangs) return;
    let data: Reply = { id, ok: true, audio: new Float32Array(1), rate: 24000 };
    if (type === 'say' && FakeWorker.fails > 0) {
      FakeWorker.fails--;
      data = { id, ok: false, error: 'Broken.' };
    }
    queueMicrotask(() => this.onmessage?.({ data }));
  }
  terminate() { this.ended = true; }
}

/** The page's one <audio>: it plays only as the test says. */
class FakeAudio extends EventTarget {
  static last: FakeAudio;
  /** A sound put in starts from 0, as browsers have it. */
  set src(_: string) { this.currentTime = 0; }
  loads = 0;
  currentTime = 0;
  paused = true;
  ended = false;
  constructor() {
    super();
    FakeAudio.last = this;
  }
  /** Loaded again before it began, a play is refused, as browsers do. */
  slow = false;
  private refuse = () => {};
  async play() {
    this.refuse();
    this.paused = false;
    this.loads++;
    if (this.slow) await new Promise<void>((_, no) => { this.refuse = () => no(new DOMException('Loaded again.', 'AbortError')); });
  }
  pause() {
    this.paused = true;
    this.dispatchEvent(new Event('pause'));
  }
}
vi.stubGlobal('Worker', FakeWorker);
vi.stubGlobal('Audio', FakeAudio);
URL.createObjectURL = () => 'blob:sound';
URL.revokeObjectURL = () => {};

const speaker = await import('./speaker');
const { sayInBrowser } = await import('./browser');
const { voiceByKey } = await import('./catalog');
const everly = voiceByKey('phonon:everly')!;
const clip = { audio: new Float32Array(24_000 * 10), rate: 24_000 };

const later = (seconds: number) => vi.advanceTimersByTimeAsync(seconds * 1000);
function follow<T>(p: Promise<T>) {
  const went: { how: T | string } = { how: 'waiting' };
  p.then((how) => { went.how = how; }, (e: Error) => { went.how = e.message; });
  return went;
}

beforeEach(() => {
  vi.useFakeTimers();
  FakeWorker.all = [];
  FakeWorker.hangs = false;
  FakeWorker.fails = 0;
});
afterEach(() => {
  speaker.release(true);
  vi.useRealTimers();
});

describe('this device’s engine', () => {
  const say = () => follow(speaker.synth(everly, 'One.').then(() => 'said'));

  it('that answers nothing for two minutes is ended, and the next ask has a new one', async () => {
    FakeWorker.hangs = true;
    const went = say();
    await later(110);
    expect(went.how).toBe('waiting');
    await later(15);
    expect(went.how).toBe('The voice engine stopped.');
    expect(FakeWorker.all[0].ended).toBe(true);
    FakeWorker.hangs = false;
    const next = say();
    await later(1);
    expect(next.how).toBe('said');
    expect(FakeWorker.all).toHaveLength(2);
  });

  it('with nothing asked of it is left alone', async () => {
    say();
    await later(240);
    expect(FakeWorker.all[0].ended).toBe(false);
  });

  it('that died is ended at once', async () => {
    FakeWorker.hangs = true;
    const went = say();
    await later(1);
    FakeWorker.all[0].onerror!({ message: 'Out of memory.' });
    await later(1);
    expect(went.how).toBe('Out of memory.');
    FakeWorker.hangs = false;
    expect(say()).toBeDefined();
    await later(1);
    expect(FakeWorker.all).toHaveLength(2);
  });

  it('stays after one sentence it can’t say, and goes after two in a row', async () => {
    FakeWorker.fails = 1;
    say();
    await later(1);
    say();
    await later(1);
    expect(FakeWorker.all[0].ended).toBe(false);
    FakeWorker.fails = 1;
    say();
    await later(1);
    expect(FakeWorker.all[0].ended).toBe(false);
    FakeWorker.fails = 2;
    say();
    await later(1);
    say();
    await later(1);
    expect(FakeWorker.all[0].ended).toBe(true);
  });
});

describe('the page’s audio', () => {
  /** Plays for so many seconds. */
  async function plays(seconds: number) {
    for (let n = 0; n < seconds; n++) {
      FakeAudio.last.currentTime += 1;
      await later(1);
    }
  }

  it('that stands still goes on from where it was, not from the start', async () => {
    const went = follow(speaker.play(clip).done);
    const a = FakeAudio.last;
    const loads = a.loads;
    await plays(4);
    await later(4);
    expect(a.loads).toBe(loads);
    await later(2);
    expect(a.loads).toBe(loads + 1);
    a.dispatchEvent(new Event('loadedmetadata'));
    expect(a.currentTime).toBe(4);
    await plays(6);
    a.dispatchEvent(new Event('ended'));
    await later(0);
    expect(went.how).toBe('ended');
  });

  it('that stands still again before its sound is back still goes on from where it was', async () => {
    void speaker.play(clip).done;
    const a = FakeAudio.last;
    await plays(4);
    await later(6);
    // Loaded again, it's back at the start, and its sound hasn't come by the next time it's looked at.
    expect(a.currentTime).toBe(0);
    await later(6);
    a.dispatchEvent(new Event('loadedmetadata'));
    expect(a.currentTime).toBe(4);
    a.dispatchEvent(new Event('ended'));
  });

  it('that breaks goes on at once', async () => {
    const went = follow(speaker.play(clip).done);
    const a = FakeAudio.last;
    const loads = a.loads;
    await plays(2);
    a.dispatchEvent(new Event('error'));
    await later(0);
    expect(a.loads).toBe(loads + 1);
    expect(went.how).toBe('waiting');
  });

  it('that never began is started again, and only that counts', async () => {
    const a = FakeAudio.last;
    a.slow = true;
    const went = follow(speaker.play(clip).done);
    await later(4);
    a.dispatchEvent(new Event('error'));
    a.slow = false;
    await plays(2);
    expect(went.how).toBe('waiting');
    a.dispatchEvent(new Event('ended'));
    await later(0);
    expect(went.how).toBe('ended');
  });

  it('that finished and never said so counts as finished', async () => {
    const went = follow(speaker.play(clip).done);
    FakeAudio.last.ended = true;
    await later(6);
    FakeAudio.last.ended = false;
    expect(went.how).toBe('ended');
  });

  it('that never goes on is given up on', async () => {
    const now = speaker.play(clip);
    const went = follow(now.done);
    await later(30);
    expect(went.how).toBe('refused');
    expect(now.refusal).toBe('the sound stopped');
  });

  it('paused by the reader or the phone isn’t started again', async () => {
    const went = follow(speaker.play(clip).done);
    await plays(1);
    FakeAudio.last.pause();
    const loads = FakeAudio.last.loads;
    await later(30);
    expect(went.how).toBe('paused');
    expect(FakeAudio.last.loads).toBe(loads);
  });
});

describe('the browser’s own voice', () => {
  const voice = { lang: 'cy' } as SpeechSynthesisVoice;
  const speech = { speaking: false, pending: false, said: null as { onstart: () => void; onend: () => void } | null, cancel: vi.fn(), speak(u: never) { this.said = u; this.speaking = true; } };
  beforeEach(() => {
    vi.stubGlobal('speechSynthesis', speech);
    vi.stubGlobal('SpeechSynthesisUtterance', class {});
    speech.speaking = false;
  });
  const say = () => follow(sayInBrowser('Un.', voice, []).done);

  it('that went quiet with nothing said has finished', async () => {
    const went = say();
    speech.said!.onstart();
    await later(10);
    expect(went.how).toBe('waiting');
    speech.speaking = false;
    await later(5);
    expect(went.how).toBe('ended');
  });

  it('that never began didn’t say it', async () => {
    const went = say();
    speech.speaking = false;
    await later(5);
    expect(went.how).toBe('stopped');
  });

  it('that says it speaks for ever is ended', async () => {
    const went = say();
    speech.said!.onstart();
    speech.cancel.mockClear();
    await later(25);
    expect(went.how).toBe('ended');
    expect(speech.cancel).toHaveBeenCalled();
  });
});
