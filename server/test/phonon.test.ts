import { describe, expect, it, vi } from 'vitest';

/** Phonon's runtime, faked: each sentence gives one frame, and one may fail part way. */
const calls: string[] = [];
let failNext = false;

vi.mock('phonon-tts/raw', () => {
  class Model {
    private chunks = 0;
    private steps = 0;
    static async load() {
      return new Model();
    }
    add_voice() {
      return 0;
    }
    start_generation() {
      calls.push('start');
      this.chunks = 1;
      this.steps = 1;
    }
    next_chunk() {
      if (this.chunks === 0) return undefined;
      this.chunks--;
      return 1;
    }
    async generation_step() {
      if (failNext) {
        failNext = false;
        throw new Error('The sentence broke.');
      }
      if (this.steps === 0) return undefined;
      this.steps--;
      return new Float32Array([0.5, 0.5]);
    }
    stop_generation() {
      calls.push('stop');
    }
  }
  return { initSync: () => {}, Model };
});

const { crashed, Phonon, softStart } = await import('@breader/shared/speech');
const none = new Uint8Array(0);

describe('Phonon', () => {
  it('ends each sentence, so the next starts clean, even one that failed', async () => {
    const phonon = await Phonon.load({ wasm: none, model: none, tokenizer: none, config: none }, 'en');
    phonon.addVoice('phonon:everly', none);
    failNext = true;
    await expect(phonon.say('phonon:everly', 'One.')).rejects.toThrow('The sentence broke.');
    const said = await phonon.say('phonon:everly', 'Two.');
    // The clip comes faded in (softStart), as every clip does.
    const clip = new Float32Array([0.5, 0.5]);
    softStart(clip);
    expect(said).toEqual(clip);
    expect(calls).toEqual(['start', 'stop', 'start', 'stop']);
  });
});

describe('a crash', () => {
  // WebAssembly with two functions: `a` traps, and `b` calls itself for ever.
  const bytes = new Uint8Array([
    0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00, 0x01, 0x04, 0x01, 0x60, 0x00, 0x00, 0x03, 0x03, 0x02, 0x00, 0x00,
    0x07, 0x09, 0x02, 0x01, 0x61, 0x00, 0x00, 0x01, 0x62, 0x00, 0x01, 0x0a, 0x0a, 0x02, 0x03, 0x00, 0x00, 0x0b, 0x04, 0x00, 0x10, 0x01, 0x0b,
  ]);
  // The server's types have no WebAssembly.
  interface Wasm { Module: new (b: Uint8Array) => object; Instance: new (m: object) => { exports: Record<string, () => void> } }
  const { Module, Instance } = (globalThis as unknown as { WebAssembly: Wasm }).WebAssembly;
  const { a, b } = new Instance(new Module(bytes)).exports;
  const errorOf = (f: () => void) => {
    try {
      f();
    } catch (err) {
      return err;
    }
  };

  it('is told from a text Phonon only refuses', () => {
    expect(crashed(errorOf(a))).toBe(true);
    expect(crashed(errorOf(b))).toBe(true);
    expect(crashed(new Error('nothing to synthesize: the text is empty'))).toBe(false);
    expect(crashed('nothing to synthesize')).toBe(false);
  });
});
