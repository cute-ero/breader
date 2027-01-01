import { describe, expect, it } from 'vitest';
import { extensionsClient } from '../src/extensions/client.ts';
import { runTrial } from '../src/extensions/trial.ts';
import type { Covers } from '../src/manga/covers.ts';
import type { Disk } from '../src/manga/disk.ts';
import { plainWords } from '../src/manga/plainSearch.ts';
import { makeSuwayomi } from '../src/manga/suwayomi.ts';

/*
 * Some sites read marks in a search as their own language: Koakuma takes a comma as a list, so a
 * title with one was refused, in a trial and in a reader's search alike. Both ask such a site again
 * by the title's words alone.
 */

const PKG = 'eu.kanade.tachiyomi.extension.all.koharu';
const TITLE = 'A Good Rest, Again';
/** What Koakuma says of that title, as Suwayomi gives it. */
const COMMA = '"Rest," has an empty value. Write a value, or remove the extra comma.';

const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });
const refuse = (said: string) => ({ data: null, errors: [{ message: `Exception while fetching data (/fetchSourceManga) : ${said}\r\n\r\njava.lang.Exception` }] });

/** A Suwayomi with one source, whose site refuses a search by what refusal says of it. */
function suwayomiWith(refusal: (q: string) => string | null) {
  /** Every search asked, as it was asked. */
  const searches: string[] = [];

  function answer(query: string, v: Record<string, any>): unknown {
    if (query.includes('updateExtension')) return { data: { updateExtension: { extension: { name: 'Koakuma', versionName: '1' } } } };
    if (query.includes('sources {')) {
      return { data: { sources: { nodes: [{ id: '11', name: 'Koakuma', lang: 'en', supportsLatest: true, extension: { pkgName: PKG } }] } } };
    }
    if (query.includes('fetchSourceManga')) {
      if (v.input.type === 'SEARCH') {
        searches.push(v.input.query);
        const said = refusal(v.input.query);
        if (said !== null) return refuse(said);
      }
      return { data: { fetchSourceManga: { hasNextPage: false, mangas: [{ id: 1, title: TITLE, url: '/g/1' }] } } };
    }
    if (query.includes('fetchManga')) {
      const manga = { id: 1, title: TITLE, url: '/g/1', status: 'COMPLETED', genre: ['Manga'], author: '', artist: '', description: '', realUrl: null, source: { id: '11', name: 'Koakuma', isNsfw: false } };
      return { data: { fetchManga: { manga } } };
    }
    if (query.includes('fetchChapters')) {
      return { data: { fetchChapters: { chapters: [{ id: 5, url: '/g/1', name: 'Chapter 1', chapterNumber: 1, scanlator: null, uploadDate: '1700000000000', sourceOrder: 1 }] } } };
    }
    if (query.includes('fetchChapterPages')) return { data: { fetchChapterPages: { pages: ['/api/v1/manga/1/chapter/5/page/0'] } } };
    return { data: { mangas: { nodes: [{ id: 1 }] }, chapters: { nodes: [] } } };
  }

  const fetch = (async (input: string | URL | Request, init: RequestInit = {}) => {
    if (new URL(String(input)).pathname !== '/api/graphql') return new Response(new Uint8Array([1]));
    const { query, variables } = JSON.parse(String(init.body));
    return json(answer(query, variables));
  }) as typeof globalThis.fetch;
  return { fetch, searches };
}

/** A site that reads commas as its own, as Koakuma does. */
const readsCommas = (q: string) => (q.includes(',') ? COMMA : null);

/** A reader's search by name: the titles found. */
async function readerFinds(fetch: typeof globalThis.fetch, q: string): Promise<string[]> {
  const suwayomi = makeSuwayomi({ url: 'http://suwayomi.test', disk: {} as Disk, covers: {} as Covers, fetch, pace: [1000, 1000] });
  const [place] = await suwayomi.places({ q, adult: true, doujinshi: true, kinds: ['manga'] });
  const lot = await place.lot('0');
  return lot.found.map((f) => f.names[0]);
}

describe('a search in a site’s own language', () => {
  it('passes a trial whose title has a comma', async () => {
    const sw = suwayomiWith(readsCommas);
    const r = await runTrial(extensionsClient('http://suwayomi.test', sw.fetch), PKG, 1_000);
    expect(r.steps.filter((s) => !s.ok)).toEqual([]);
    expect(r.ok).toBe(true);
    expect(sw.searches).toEqual(['A Good Rest,', 'A Good Rest']);
  });

  it('finds a reader’s title with a comma', async () => {
    const sw = suwayomiWith(readsCommas);
    expect(await readerFinds(sw.fetch, TITLE)).toEqual([TITLE]);
    expect(sw.searches).toEqual([TITLE, 'A Good Rest Again']);
  });

  it('asks a site that takes the marks once, as typed', async () => {
    const sw = suwayomiWith(() => null);
    expect(await readerFinds(sw.fetch, 'Re:Zero, "Part 2"')).toEqual([TITLE]);
    expect(await extensionsClient('http://suwayomi.test', sw.fetch).listOf('11', 'SEARCH', 'Oh, No!')).toHaveLength(1);
    expect(sw.searches).toEqual(['Re:Zero, "Part 2"', 'Oh, No!']);
  });

  it('fails as the site said when the words alone are refused too, or are all there was', async () => {
    const sw = suwayomiWith(() => 'HTTP error 500');
    const client = extensionsClient('http://suwayomi.test', sw.fetch);
    await expect(client.listOf('11', 'SEARCH', 'One, Two')).rejects.toThrow('Suwayomi said: ');
    await expect(readerFinds(sw.fetch, 'Plain')).rejects.toMatchObject({ code: 'manga_source_down' });
    expect(sw.searches).toEqual(['One, Two', 'One Two', 'Plain']);
  });

  it('never searches for nothing, nor asks twice for a title all marks', async () => {
    const sw = suwayomiWith(() => COMMA);
    await expect(readerFinds(sw.fetch, '!!')).rejects.toMatchObject({ code: 'manga_source_down' });
    await expect(extensionsClient('http://suwayomi.test', sw.fetch).listOf('11', 'SEARCH', '!!')).rejects.toThrow('empty value');
    expect(sw.searches).toEqual(['!!', '!!']);
  });

  it('asks nothing more of a site that said to slow down', async () => {
    const sw = suwayomiWith(() => 'HTTP error 429');
    await expect(readerFinds(sw.fetch, TITLE)).rejects.toMatchObject({ code: 'manga_busy' });
    expect(sw.searches).toEqual([TITLE]);
  });

  it('asks nothing more when it’s Suwayomi that is away', async () => {
    let asked = 0;
    const away = (async (_input: string | URL | Request, init: RequestInit = {}) => {
      if (String(init.body).includes('sources {')) return suwayomiWith(() => null).fetch('http://suwayomi.test/api/graphql', init);
      asked += 1;
      throw new TypeError('fetch failed');
    }) as typeof globalThis.fetch;
    await expect(readerFinds(away, TITLE)).rejects.toThrow();
    await expect(extensionsClient('http://suwayomi.test', away).listOf('11', 'SEARCH', TITLE)).rejects.toThrow('fetch failed');
    expect(asked).toBe(2);
  });
});

describe('a search’s words alone', () => {
  it('drop the marks a site may read as its own, in any writing', () => {
    expect(plainWords('A Good Rest,')).toBe('A Good Rest');
    expect(plainWords('tag:"maid$" -[Group] (C99) >=4')).toBe('tag maid Group C99 4');
    expect(plainWords('Re:Zero')).toBe('Re Zero');
    expect(plainWords('進撃の巨人、ラブ・ライブ！')).toBe('進撃の巨人 ラブ ライブ');
    expect(plainWords('나 혼자만 레벨업')).toBe('나 혼자만 레벨업');
    expect(plainWords('รักนะ, ครับ')).toBe('รักนะ ครับ');
  });

  it('keep a word’s own hyphen and apostrophe, and a letter’s marks', () => {
    expect(plainWords("Spider-Man, Don't 'Quote' Me -not –")).toBe("Spider-Man Don't Quote Me not");
    expect(plainWords('Journey’s End: Café')).toBe('Journey’s End Café');
    expect(plainWords('Cafe\u0301')).toBe('Cafe\u0301');
    expect(plainWords('می\u200Cخواهم، تو')).toBe('می\u200Cخواهم تو');
  });

  it('are none for a title all marks', () => {
    expect(plainWords('!!')).toBe('');
    expect(plainWords(" - ' ♥ ")).toBe('');
  });
});
