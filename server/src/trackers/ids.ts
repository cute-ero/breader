import { mainTitle, seriesName, type MangaLink } from '@breader/shared';
import { ApiError } from '../lib/errors.ts';
import { copyOf } from '../manga/keeper.ts';
import { NoSuchSeries } from './sites.ts';

/*
 * A series' ids on AniList and MyAnimeList, for one in My manga that no import gave them, or gave
 * only one. The surest way first: AniList knows one by the other; the series' MangaDex page links to
 * both; AniList's series, or MangaDex's, goes by the same whole name.
 */

/** What finding ids asks of the sites: apart, so it can be tried without them. */
export interface IdHands {
  /** A MangaDex series' links. */
  mangadexLinks(seriesId: string): Promise<MangaLink[]>;
  /** The MangaDex series one read from other sites alone was found to be too, as far as it's kept; null when it isn't. */
  mangadexOf(url: string): Promise<string | null>;
  /** MangaDex's closest series for a title, by every name each goes by. */
  mangadexNamed(title: string): Promise<Array<{ names: string[]; links: MangaLink[] }>>;
  /** AniList's closest series for a title, by every name each goes by. */
  findByName(title: string): Promise<Array<{ id: number; names: string[] }>>;
  /** A series' MyAnimeList id by its AniList id; null when AniList knows none. */
  malIdOf(anilistId: number): Promise<number | null>;
  /** And the other way. */
  anilistIdOf(malId: number): Promise<number | null>;
  /** The last chapter out, by the sites it's read from; 0 when none has a number. */
  chaptersOut(url: string): Promise<number>;
}

export interface FoundIds {
  anilist: number | null;
  mal: number | null;
}

/** The number in a link to a series on AniList or MyAnimeList; null for any other link. */
export function idIn(url: string, tracker: 'anilist' | 'mal'): number | null {
  let pattern = /^https?:\/\/(?:www\.)?anilist\.co\/manga\/(\d+)/;
  if (tracker === 'mal') pattern = /^https?:\/\/(?:www\.)?myanimelist\.net\/manga\/(\d+)/;
  const m = pattern.exec(url);
  if (!m) return null;
  return Number(m[1]);
}

/** Both ids, as a MangaDex page links to them. */
function idsIn(links: MangaLink[]): FoundIds {
  const found: FoundIds = { anilist: null, mal: null };
  for (const link of links) {
    found.anilist ??= idIn(link.url, 'anilist');
    found.mal ??= idIn(link.url, 'mal');
  }
  return found;
}

/** Whether AniList's series goes by the same name as ours, the way a series' page tells (MangaPage). */
export function sameName(title: string, names: string[]): boolean {
  const ours = seriesName(title).key;
  if (ours === '') return false;
  return names.some((n) => seriesName(n).key === ours);
}

/** Whether a lookup failed for good: the series is gone from the site that was asked, or the site never takes such a title. */
export function gone(err: unknown): boolean {
  if (err instanceof NoSuchSeries) return true;
  return err instanceof ApiError && (err.status === 404 || err.status === 422);
}

/** What a site says, or `none` when it hasn't got it. One that's away is another matter: that's thrown. */
async function orNone<T>(asked: Promise<T>, none: T): Promise<T> {
  try {
    return await asked;
  } catch (err) {
    if (!gone(err)) throw err;
    return none;
  }
}

/** The one id still missing, by the other. */
async function byTheOther(found: FoundIds, hands: IdHands): Promise<void> {
  if (found.anilist !== null && found.mal === null) found.mal = await orNone(hands.malIdOf(found.anilist), null);
  else if (found.mal !== null && found.anilist === null) found.anilist = await orNone(hands.anilistIdOf(found.mal), null);
}

/** The series on MangaDex: wherever it is among its copies, as the one read first may be another site's. */
async function onMangadex(url: string, hands: IdHands): Promise<string | null> {
  for (const place of url.split('|')) {
    const copy = copyOf(place);
    if (copy?.kind === 'mangadex') return copy.series;
  }
  return hands.mangadexOf(url);
}

async function byItsPage(url: string, hands: IdHands): Promise<FoundIds> {
  const series = await onMangadex(url, hands);
  if (series === null) return idsIn([]);
  return idsIn(await orNone(hands.mangadexLinks(series), []));
}

/**
 * By its name, whole. AniList's search misses one spelt another way ("Tensai-tachi" for
 * "Tensaitachi"), but finds it by its main title; MangaDex knows more names than either.
 */
async function byItsName(title: string, hands: IdHands): Promise<FoundIds> {
  for (const asked of [title, mainTitle(title)]) {
    if (asked === null) continue;
    const close = await orNone(hands.findByName(asked), []);
    const same = close.find((s) => sameName(title, s.names));
    if (same) return { anilist: same.id, mal: null };
  }
  const close = await orNone(hands.mangadexNamed(title), []);
  const same = close.find((s) => sameName(title, s.names));
  return idsIn(same?.links ?? []);
}

/** Puts in the ids still missing; says whether any was. */
function fill(found: FoundIds, more: FoundIds): boolean {
  const before = { ...found };
  found.anilist ??= more.anilist;
  found.mal ??= more.mal;
  return found.anilist !== before.anilist || found.mal !== before.mal;
}

/**
 * A series' ids by where it's read from (url) and its title, with those `known` already. All found
 * are sure: each site names them itself, and a name must match whole.
 */
export async function idsOf(url: string, title: string, hands: IdHands, known: FoundIds = { anilist: null, mal: null }): Promise<FoundIds> {
  const found = { ...known };
  await byTheOther(found, hands);
  if (found.anilist !== null && found.mal !== null) return found;
  if (fill(found, await byItsPage(url, hands))) await byTheOther(found, hands);
  if (found.anilist !== null) return found;
  if (fill(found, await byItsName(title, hands))) await byTheOther(found, hands);
  return found;
}
