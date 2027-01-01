import { randomUUID } from 'node:crypto';
import type { BrowserContext, Page, Route } from '@playwright/test';
import { chaptersRead, newLibraryKey, placeChapter, type PullResponse, type ReadState } from '@breader/shared';
import { API, WEB } from '../stack/places.ts';
import { someoneElse } from './address.ts';
import { picture } from './picture.ts';

/* A series made here, on MangaDex or a source of its own, and the API's answers about it, so no test asks a real site. */

export interface Chapter {
  id: string;
  /** Null for an extra, which has a title instead. */
  number: string | null;
  title: string | null;
  pages: number;
}

export interface Series {
  id: string;
  title: string;
  chapters: Chapter[];
  /** The name of the source it's on; null for MangaDex. */
  source: string | null;
  /** Whether its site sends its pages. */
  up: boolean;
}

/** A series on MangaDex, every chapter as long as the next. */
export function makeSeries(title: string, chapters: number, pages: number): Series {
  const made = Array.from({ length: chapters }, (_, i) => ({ id: randomUUID(), number: String(i + 1), title: null, pages }));
  return { id: randomUUID(), title, chapters: made, source: null, up: true };
}

/** A series on a source, which says how many pages a chapter has only once it's asked: this many in each, chapter 1 first. */
export function makeSourceSeries(title: string, pages: number[], source = 'First Site'): Series {
  const id = `sw:1:${source.toLowerCase().replace(' ', '-')}`;
  const made = pages.map((count, i) => ({ id: `${id}:c${i + 1}`, number: String(i + 1), title: null, pages: count }));
  return { id, title, chapters: made, source, up: true };
}

const DAY = 86_400_000;
const WIDTH = 400;
const HEIGHT = 600;

function chapterList(s: Series) {
  return s.chapters.map((c, i) => ({
    id: c.id,
    chapter: c.number,
    volume: null,
    title: c.title,
    // A source's list doesn't say.
    pages: s.source === null ? c.pages : 0,
    external: null,
    groups: [{ id: 'group', name: 'Group' }],
    at: Date.now() - (s.chapters.length - i) * DAY,
  }));
}

function about(s: Series) {
  const both = { id: s.id, title: s.title, cover: null, status: 'ongoing', kind: 'manga', side: false, authors: ['Someone'], description: 'A series.' };
  if (s.source !== null) return { ...both, source: s.source, adult: false, readIn: 'en', genres: [], link: null };
  return {
    ...both, rating: 'safe', year: 2020, langs: ['en'], original: 'ja', altTitles: [], tags: [], demographic: null, artists: [], links: [],
    page: 'https://series.example',
  };
}

/** What the API says of an address under a series' own, or null when it has no such thing. */
function answerOf(path: string, s: Series): unknown {
  switch (path) {
    case '': return about(s);
    case '/chapters': return { lang: 'en', chapters: chapterList(s) };
    case '/places': return { saved: null };
    case '/copies': return { chapters: s.chapters.length, copies: [{ group: null, chapters: s.chapters.length, width: WIDTH, height: HEIGHT }] };
  }
  return null;
}

/** What the API says of an address under /v1/manga/, or null when it has no such thing. */
function answerTo(path: string, all: Series[]): unknown {
  switch (path) {
    case '': return { on: true, sources: [] };
    case 'down': return { places: [] };
    case 'anilist/find': return { about: null };
  }
  if (/^(anilist|saved|search)/.test(path)) return { items: [], next: null, found: {} };
  for (const s of all) {
    const own = s.source === null ? `series/${s.id}` : `source/${s.id}`;
    if (path === own || path.startsWith(`${own}/`)) return answerOf(path.slice(own.length), s);
  }
  return null;
}

/** Read by the app's page alone, its asks with a cookie and without. */
export const HEADERS = { 'access-control-allow-origin': WEB, 'access-control-allow-credentials': 'true' };

const notHere = { status: 404, headers: HEADERS, json: { code: 'manga_not_found', message: 'Not here.' } };
const siteDown = { status: 503, headers: HEADERS, json: { code: 'manga_source_down', message: 'That source isn’t answering just now.' } };

/** What a chapter's site says of it: how many pages it has, or one of them. */
function chapterAnswer(s: Series, chapter: string, page: string | undefined) {
  if (!s.up) return siteDown;
  const i = s.chapters.findIndex((c) => c.id === chapter);
  if (page === undefined) return { headers: HEADERS, json: { pages: s.chapters[i].pages } };
  return { contentType: 'image/png', headers: HEADERS, body: picture(WIDTH, HEIGHT, i * 50 + Number(page)) };
}

/** Each series' answers, as it is at each ask. */
export async function pretendManga(context: BrowserContext, ...all: Series[]) {
  await context.route((url) => url.origin === API && /^\/v1\/manga(\/|$)/.test(url.pathname), async (route: Route) => {
    const path = decodeURIComponent(new URL(route.request().url()).pathname).replace(/^\/v1\/manga\/?/, '');
    const asked = /^(?:source\/)?chapter\/([^/]+)(?:\/(\d+))?$/.exec(path);
    const of = all.find((s) => s.chapters.some((c) => c.id === asked?.[1]));
    if (asked && of) return route.fulfill(chapterAnswer(of, asked[1], asked[2]));
    const answer = answerTo(path, all);
    if (answer === null) return route.fulfill(notHere);
    return route.fulfill({ headers: HEADERS, json: answer });
  });
}

/** Every page's panels, as the server keeps them: this many, one under another. */
export async function pretendPanels(context: BrowserContext, count: number) {
  const tall = HEIGHT / count;
  const panels = Array.from({ length: count }, (_, i) => [[0, i * tall], [WIDTH, i * tall], [WIDTH, (i + 1) * tall], [0, (i + 1) * tall]]);
  const kept = { round: 1, w: WIDTH, h: HEIGHT, panels, sure: panels.map(() => 1) };
  const pages = Object.fromEntries(Array.from({ length: 60 }, (_, n) => [n, kept]));
  await context.route(/\/v1\/panels\/[^/]+\/kept$/, (route) => route.fulfill({ headers: HEADERS, json: { pages } }));
}

/** A series' url in a library: on a source, its id there. */
const urlOf = (s: Series) => (s.source === null ? `mangadex:${s.id}` : s.id);

/** A library made through the API with this series in it, paused, read from `url` and as far as `read`; gives its key and the series' id there. */
export async function libraryWith(page: Page, s: Series, url = urlOf(s), read?: ReadState): Promise<{ key: string; bookId: string }> {
  const key = newLibraryKey();
  const bookId = `b${randomUUID().replaceAll('-', '').slice(0, 16)}`;
  const request = page.context().request;
  const headers = someoneElse();
  const made = await request.post(`${API}/v1/libraries`, { headers, data: { libraryId: randomUUID(), key } });
  if (!made.ok()) throw new Error(await made.text());
  const book = {
    id: bookId, title: s.title, author: 'Someone', format: 'CBZ', source: 'remote', url, shared: false,
    addedAt: Date.now() - DAY, words: 0, color: 'rose', progress: 0, line: '', lastOpened: Date.now() - DAY, adult: false,
  };
  const mutations: unknown[] = [
    { id: 1, type: 'book.put', book },
    { id: 2, type: 'edit.put', bookId, edit: { status: 'paused' } },
  ];
  if (read) mutations.push({ id: 3, type: 'read.put', bookId, read });
  const sent = await request.post(`${API}/v1/sync/push`, { headers, data: { clientId: 'browser-tests-seed', mutations } });
  const { rejected } = await sent.json() as { rejected: unknown[] };
  if (!sent.ok() || rejected.length > 0) throw new Error(await sent.text());
  // The page starts as a new browser, which only the key opens it on.
  await page.context().clearCookies();
  return { key, bookId };
}

/** All the library the page has open holds on the server. */
async function pulled(page: Page): Promise<PullResponse> {
  const answer = await page.context().request.get(`${API}/v1/sync/pull?since=0`, { headers: { origin: WEB } });
  return await answer.json() as PullResponse;
}

/** A series' list status, as it's kept on the server. */
export async function statusOf(page: Page, bookId: string): Promise<string | undefined> {
  const { books } = await pulled(page);
  return books.find((b) => b.id === bookId)?.edit.status ?? undefined;
}

/** The chapter a series is open at, as it's kept on the server, the chapters its reader's lists are told are read, and whether it's finished. */
export async function readOf(page: Page, bookId: string) {
  const { reads } = await pulled(page);
  const read = reads.find((r) => r.bookId === bookId)?.read;
  return { at: placeChapter(read?.pos), told: chaptersRead(read?.mark), finished: read?.mark?.progress === 1 };
}
