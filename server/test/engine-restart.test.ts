import { access, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { makeEngineApp, threadPool, type Pool } from '../src/engine/serve.ts';
import { frame, unframe, type Answered, type Submit } from '../src/engine/wire.ts';
import type { Body } from '../src/engine/worker.ts';

/*
 * A voice that breaks on the server is started again by itself. The engine's real worker and pool,
 * with Phonon's runtime faked: as the real one does, it refuses a text with no words and carries on,
 * and after a crash every call to it fails. Each sentence's length says which runtime said it.
 */

let dir = '';
let worker: URL;
let pool: Pool;

/** Phonon's runtime, faked. What it says it did goes in `log`, a line each, from whichever worker. */
const fakePhonon = (log: string) => `
import { appendFileSync, readFileSync } from 'node:fs';
import { threadId } from 'node:worker_threads';
const log = (what) => appendFileSync(${JSON.stringify(log)}, what + '\\n');
const crash = () => { broken = true; log('crash'); return new WebAssembly.RuntimeError('unreachable'); };
let broken = false;
export const initSync = () => log('start');
export class Model {
  static async load() { return new Model(); }
  add_voice() { this.check(); return 0; }
  check() { if (broken) throw new WebAssembly.RuntimeError('memory access out of bounds'); }
  start_generation(_voice, text) {
    this.check();
    if (text === '') {
      log('refused');
      throw new Error('nothing to synthesize: the text is empty');
    }
    const crashed = readFileSync(${JSON.stringify(log)}, 'utf8').includes('crash');
    if (text.startsWith('Always')) throw crash();
    if (text.startsWith('Once') && !crashed) throw crash();
    this.dies = text.startsWith('Dies once') && !crashed;
    this.chunks = 1;
  }
  next_chunk() { this.check(); this.steps = 1; return this.chunks-- > 0 ? 1 : undefined; }
  generation_step() {
    // A crash in a step that waits: nobody is told, and the worker's thread ends.
    if (this.dies) { queueMicrotask(() => { throw crash(); }); return new Promise(() => {}); }
    return Promise.resolve(this.steps-- > 0 ? new Float32Array(1000 + threadId) : undefined);
  }
  stop_generation() { this.check(); }
}`;

const files = () => {
  const any = join(dir, 'file');
  return { wasm: any, model: any, tokenizer: any, config: any, voice: any, lang: 'en' as const };
};
const log = () => join(dir, 'log');
const happened = async () => (await readFile(log(), 'utf8')).trim().split('\n');
const say = (text: string): Body => ({ type: 'say', voice: 'phonon:everly', files: files(), text });

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'breader-restart-'));
  await writeFile(join(dir, 'file'), 'x');
  await writeFile(join(dir, 'phonon.mjs'), fakePhonon(log()));
  // The panel model has no part here.
  await writeFile(join(dir, 'ort.mjs'), 'export const InferenceSession = {}; export class Tensor {}');
  await build({
    entryPoints: [fileURLToPath(new URL('../src/engine/worker.ts', import.meta.url))],
    outfile: join(dir, 'worker.mjs'),
    bundle: true,
    platform: 'node',
    format: 'esm',
    alias: { 'phonon-tts/raw': join(dir, 'phonon.mjs'), 'onnxruntime-node': join(dir, 'ort.mjs') },
    logLevel: 'error',
  });
  worker = pathToFileURL(join(dir, 'worker.mjs'));
  await access(worker);
});
afterAll(() => rm(dir, { recursive: true, force: true }));

beforeEach(async () => {
  await writeFile(log(), '');
  pool = threadPool(1, worker);
  return () => pool.close();
});

describe('a voice that breaks', () => {
  it('says the sentence all the same, in a new worker', async () => {
    const before = await pool.run(0, say('Fine.'), [], []);
    const said = await pool.run(0, say('Once it breaks.'), [], []);
    expect(said.mp3!.length).toBeGreaterThan(0);
    expect(said.samples).not.toBe(before.samples);
    expect(await happened()).toEqual(['start', 'crash', 'start']);
    // The new worker stays.
    expect((await pool.run(0, say('Fine.'), [], [])).samples).toBe(said.samples);
  });

  it('says it all the same when the crash ends the worker’s thread', async () => {
    const before = await pool.run(0, say('Fine.'), [], []);
    const said = await pool.run(0, say('Dies once.'), [], []);
    expect(said.samples).not.toBe(before.samples);
    expect(await happened()).toEqual(['start', 'crash', 'start']);
  });

  it('is tried once more and no further, and the next sentence is still said', async () => {
    await expect(pool.run(0, say('Always breaks.'), [], [])).rejects.toMatchObject({ message: 'unreachable', stopped: true });
    expect(await happened()).toEqual(['start', 'crash', 'start', 'crash']);
    expect((await pool.run(0, say('Fine.'), [], [])).samples).toBeGreaterThan(0);
    expect(await happened()).toEqual(['start', 'crash', 'start', 'crash', 'start']);
  });

  it('leaves the other workers as they were', async () => {
    const other = await pool.run(1, say('Fine.'), [], []);
    await expect(pool.run(0, say('Always breaks.'), [], [])).rejects.toThrow();
    expect((await pool.run(1, say('Fine.'), [], [])).samples).toBe(other.samples);
  });

  it('keeps its worker for a text with no words, which it only refuses', async () => {
    const before = await pool.run(0, say('Fine.'), [], []);
    await expect(pool.run(0, say(''), [], [])).rejects.toThrow('the text is empty');
    expect((await pool.run(0, say('Fine.'), [], [])).samples).toBe(before.samples);
    expect(await happened()).toEqual(['start', 'refused']);
  });

  it('loses no job sent to the same worker behind it', async () => {
    const all = await Promise.all([pool.run(0, say('Once it breaks.'), [], []), pool.run(0, say('Fine.'), [], []), pool.run(0, say('Fine too.'), [], [])]);
    expect(all.every((a) => a.samples! > 0)).toBe(true);
    // The three share one new worker.
    expect(await happened()).toEqual(['start', 'crash', 'start']);
  });
});

describe('an engine whose voice breaks', () => {
  const submit = async (app: ReturnType<typeof makeEngineApp>, who: string, text: string) => {
    const head: Submit = { kind: 'live', who, model: { key: 'phonon', mb: 400 }, ask: { type: 'say', voice: 'phonon:everly', text } };
    const r = await app.request('/v1/submit', { method: 'POST', body: frame(head) });
    return unframe<Answered>(new Uint8Array(await r.arrayBuffer())).head;
  };

  it('with one worker, still reads to everyone waiting', async () => {
    const app = makeEngineApp({
      pool,
      size: { workers: 1, panelWorkers: 1, threads: 1, budgetMb: 1_000, lowMb: 0 },
      cores: 1,
      speechDir: dir,
      panel: null,
      files: { ensure: async () => files(), progress: async () => ({ loaded: 1, total: 1 }) },
    });
    const heads = await Promise.all([submit(app, 'a', 'Once it breaks.'), submit(app, 'b', 'Fine.'), submit(app, 'c', 'Always breaks.'), submit(app, 'd', 'Fine.')]);
    expect(heads.map((h) => h.ok)).toEqual([true, true, false, true]);
  });
});
