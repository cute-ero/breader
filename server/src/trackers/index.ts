import { MANGA_KINDS, numberOf } from '@breader/shared';
import type { Env } from '../env.ts';
import type { Manga } from '../manga/index.ts';
import { askCopies, copyOf } from '../manga/keeper.ts';
import type { IdHands } from './ids.ts';
import { makeAniListSite, makeMalSite, makeMangaBakaSite, type AniListSite, type Sites } from './sites.ts';

type SiteKeys = 'ANILIST_CLIENT_ID' | 'ANILIST_CLIENT_SECRET' | 'MAL_CLIENT_ID' | 'MAL_CLIENT_SECRET' | 'MANGABAKA_CLIENT_ID' | 'MANGABAKA_CLIENT_SECRET';

/**
 * AniList, MyAnimeList and MangaBaka, each where this server has its app's id and secret. AniList is
 * made either way: it tells a series' MyAnimeList id with no login, so a server with MyAnimeList
 * alone still finds them.
 */
export function makeTrackerSites(env: Pick<Env, SiteKeys>): { sites: Sites; anilist: AniListSite } {
  const sites: Sites = {};
  const anilist = makeAniListSite({ clientId: env.ANILIST_CLIENT_ID ?? '', clientSecret: env.ANILIST_CLIENT_SECRET ?? '' });
  if (env.ANILIST_CLIENT_ID && env.ANILIST_CLIENT_SECRET) sites.anilist = anilist;
  if (env.MAL_CLIENT_ID && env.MAL_CLIENT_SECRET) {
    sites.mal = makeMalSite({ clientId: env.MAL_CLIENT_ID, clientSecret: env.MAL_CLIENT_SECRET });
  }
  if (env.MANGABAKA_CLIENT_ID && env.MANGABAKA_CLIENT_SECRET) {
    sites.mangabaka = makeMangaBakaSite({ clientId: env.MANGABAKA_CLIENT_ID, clientSecret: env.MANGABAKA_CLIENT_SECRET });
  }
  return { sites, anilist };
}

/** Finding a series' ids through the manga module's MangaDex and AniList, and AniList's own site for MyAnimeList ids. */
export function trackerIds(manga: Manga, anilist: AniListSite): IdHands {
  return {
    async mangadexLinks(seriesId) {
      const series = await manga.series(seriesId, true);
      return series.links;
    },
    async mangadexOf(url) {
      for (const place of url.split('|')) {
        const copy = copyOf(place);
        if (copy?.kind !== 'source') continue;
        const saved = await manga.placesOf(copy.id);
        const there = saved?.places.find((p) => p.found.kind === 'mangadex');
        if (there) return there.found.card.id;
      }
      return null;
    },
    async mangadexNamed(title) {
      return manga.named(title);
    },
    async findByName(title) {
      const close: Array<{ id: number; names: string[] }> = [];
      const closest = await manga.anilist.find(title, true);
      if (closest) close.push(closest);
      const { items } = await manga.anilist.search({ q: title, adult: true, adultOnly: false, kinds: [...MANGA_KINDS] });
      return [...close, ...items];
    },
    async malIdOf(anilistId) {
      return anilist.malIdOf(anilistId);
    },
    async anilistIdOf(malId) {
      const cards = await manga.anilist.byMal([malId]);
      return cards[malId]?.id ?? null;
    },
    async chaptersOut(url) {
      const out = await askCopies(url, async (copy) => {
        if (copy.kind === 'mangadex') return manga.chapters(copy.series, copy.lang);
        return manga.sourceChapters(copy.id);
      });
      const numbers = (out?.chapters ?? []).map((c) => numberOf(c) ?? 0);
      return Math.floor(Math.max(0, ...numbers));
    },
  };
}
