import { goneLang, isGone } from '@breader/shared/extensions';
import { MOST_COPIES } from '@breader/shared/protocol';
import { mangaLang, namesIn, type MangaFound } from '@breader/shared/manga';
import { downPlaces } from '../../books/down';
import { loadRecord } from '../../books/load';
import { NotBrought, remoteOf, withAlso } from '../../books/remote';
import type { BookRecord, LoadedBook, Position } from '../../books/types';
import { sources } from '../../lib/mangadex';
import { alsoOf, alsoUrls, copiesIn, keptAsPlaces, keptPlaces, lookFor, readyPlace, urlOf, withFound, type Place } from './copies';
import { langOf } from './pageLang';

/*
 * A series opened from any copy that can be read. The copies it knows are tried in turn as it opens
 * (books/remote.ts openRemote); with none of them opening, it's looked for elsewhere, by its names and
 * in its own language, and tried again with what's found till a copy opens or there are no more.
 */

/** Places measured in this long go sharpest first; a reader waits no longer for the rest, which go last. */
const MEASURE_MS = 8_000;
/** A series is searched for again after this long. */
const SEARCH_AGAIN_MS = 5 * 60_000;
/** Copies added at a time, at most. */
const MOST_ADDED = 6;

/** When each series was last searched for and where it was found, by its own copy's id. */
const searched = new Map<string, { at: number; places: Place[] }>();

/** Forgets the searches, for tests. */
export const forgetSearches = () => searched.clear();

/** The language a series is read in, as its own site says; null when it can't be told. */
async function readInOf(own: MangaFound): Promise<string | null> {
  const said = langOf(own);
  if (said !== null || own.kind === 'mangadex') return said;
  // A source taken away can't be asked.
  const gone = goneLang(own.card.id);
  if (gone !== null) return gone;
  try {
    const { readIn } = await sources.series(own.card.id, true);
    return readIn ? mangaLang(readIn) : null;
  } catch {
    return null;
  }
}

/** The places the walk kept the series in, measured already. */
async function placesKept(start: MangaFound[], lang: string): Promise<Place[]> {
  const saved = await keptPlaces(start[0], true, lang);
  if (!saved) return [];
  return keptAsPlaces(saved, lang);
}

/** A place with its copies measured, or as it is when that fails or takes too long. */
async function measuredSoon(found: MangaFound, lang: string): Promise<Place> {
  const late = new Promise<Place>((done) => setTimeout(() => done({ found, state: 'failed' }), MEASURE_MS));
  const measured = copiesIn(found, lang).then(
    (copies) => readyPlace(found, copies),
    (): Place => ({ found, state: 'failed' }),
  );
  return Promise.race([measured, late]);
}

/** The places a search finds the series in now, or found a moment ago. */
async function placesNow(start: MangaFound[], lang: string): Promise<Place[]> {
  const id = start[0].card.id;
  const last = searched.get(id);
  if (last && Date.now() - last.at < SEARCH_AGAIN_MS) return last.places;
  const items = await lookFor(start[0].card.title, namesIn(start), true, lang);
  const at = Date.now();
  const places = await Promise.all(withFound(start, items).map((f) => measuredSoon(f, lang)));
  searched.set(id, { at, places });
  return places;
}

/** The urls of the copies in these places, the sharpest first, then those not measured. */
function urlsOf(places: Place[], own: string, lang: string): string[] {
  const unmeasured = places.filter((p) => p.state !== 'ready' && !p.found.edition);
  const urls = [
    ...alsoUrls(alsoOf(places, own), lang),
    ...unmeasured.map((p) => urlOf(p.found, null, lang)),
  ];
  return urls.slice(0, MOST_ADDED);
}

/** The copies a url names, by their keys. */
const keysIn = (url: string) => url.split('|').map((copy) => remoteOf(copy)?.key);

/** A url with these copies added. With no room for them all, the last of those it had go, never its own. */
function withRoomFor(url: string, urls: string[]): string {
  const [own, ...also] = url.split('|').slice(0, MOST_COPIES - urls.length);
  return withAlso(own, [...also, ...urls]);
}

/**
 * A series' url with the copies found elsewhere added: those the walk kept, else those a search finds
 * now. Null when there are none but those `tried`, by their keys.
 */
export async function withCopiesFound(url: string, start: MangaFound[], tried: Set<string | undefined>): Promise<string | null> {
  const lang = await readInOf(start[0]);
  if (lang === null) return null;
  const own = start[0].card.id;
  const down = await downPlaces();
  const isNew = ({ found: { card } }: Place) => !tried.has(card.id) && !down.has(card.id) && !isGone(card.id);
  for (const look of [placesKept, placesNow]) {
    const places = await look(start, lang).catch(() => []);
    const urls = urlsOf(places.filter(isNew), own, lang);
    if (urls.length > 0) return withRoomFor(url, urls);
  }
  return null;
}

/**
 * A series opened from the first copy that can be read, those found elsewhere coming after those it
 * knows. start: the series as a search has it. moved: told its url each time copies are added to it.
 * others: start with those found elsewhere, as every copy it knows is down.
 */
export async function openAnyCopy(rec: BookRecord, at: Position | undefined, start: MangaFound[], moved: (url: string) => void, others = false): Promise<LoadedBook> {
  let now = rec;
  const tried = new Set(keysIn(rec.url ?? ''));
  /** Adds the copies found elsewhere; says whether there were any. */
  const addOthers = async () => {
    const url = await withCopiesFound(now.url ?? '', start, tried);
    if (!url) return false;
    for (const key of keysIn(url)) tried.add(key);
    now = { ...now, url };
    moved(url);
    return true;
  };
  if (others && !(await addOthers())) throw new Error('No other copy of this series was found.');
  for (;;) {
    try {
      return await loadRecord(now, at);
    } catch (e) {
      if (!(e instanceof NotBrought)) throw e;
      if (!(await addOthers())) throw e;
    }
  }
}
