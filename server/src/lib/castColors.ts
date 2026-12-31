import { sql } from 'drizzle-orm';
import { CAST_COLORS, COLORED, type AiCastMember, type AiFile } from '@breader/shared';
import type { Db } from '../db/client.ts';
import { castFor } from './ai.ts';
import { isLostConnection } from './lostConnection.ts';

/*
 * The colours of a book's people, for their faces and their lines (frontend voice/cast.ts). They go to
 * who says most in the whole book, not up to the reader's mark: counted that way, people overtook each
 * other as the reader read on and swapped colours. Each is given once and kept (cast_colors), so
 * nothing changes it: not a new device, nor another volume marked or added later. A colour is a number,
 * as which colours the app has is its own to say.
 */

/** Which colour each person has, by their id across the series. */
export type Colors = Record<string, number>;

const ALL = Array.from({ length: CAST_COLORS }, (_, n) => n);

/**
 * The colours of a book's people, the most to say first: the ones they have already, `here` or in
 * another book of the `series`, then one each for those with most to say who have none. One nobody in
 * the series has goes first, then one nobody in this book has; with none left, they go without.
 */
export function handOut(people: Pick<AiCastMember, 'id'>[], here: Colors, series: Colors): Colors {
  const out: Colors = {};
  for (const { id } of people) {
    const had = here[id] ?? series[id];
    if (had !== undefined) out[id] = had;
  }
  const inBook = new Set(Object.values(out));
  const inSeries = new Set(Object.values(series));
  for (const { id } of people.slice(0, COLORED)) {
    if (out[id] !== undefined) continue;
    const free = ALL.filter((n) => !inBook.has(n));
    const mine = free.find((n) => !inSeries.has(n)) ?? free[0];
    if (mine === undefined) break;
    out[id] = mine;
    inBook.add(mine);
  }
  return out;
}

/** A book of a library, and the series the app has it in, if any. */
interface Where {
  libraryId: string;
  bookId: string;
  series: string | undefined;
  /** The series' other books, as the app has them now: they may have been opened before it was known, or by another name. */
  mates: string[];
}

/** The colours kept for a book, and for the others of its series: where two differ, the first given. */
async function kept(db: Db, { libraryId, bookId, series, mates }: Where): Promise<{ here: Colors; others: Colors }> {
  const { rows } = await db.execute<{ book_id: string; colors: Colors }>(sql`
    SELECT book_id, colors FROM cast_colors
     WHERE library_id = ${libraryId} AND (book_id IN ${[bookId, ...mates]} OR series = ${series ?? null})
     ORDER BY at, book_id
  `);
  const here = rows.find((r) => r.book_id === bookId)?.colors ?? {};
  let others: Colors = {};
  for (const r of rows) others = { ...r.colors, ...others };
  return { here, others };
}

/** Keeps a book's colours. Asked by two devices at once, both get the ones kept first. */
async function keep(db: Db, { libraryId, bookId, series }: Where, colors: Colors): Promise<Colors> {
  const { rows: [row] } = await db.execute<{ colors: Colors }>(sql`
    INSERT INTO cast_colors AS c (library_id, book_id, series, colors)
    VALUES (${libraryId}, ${bookId}, ${series ?? null}, ${JSON.stringify(colors)}::jsonb)
    ON CONFLICT (library_id, book_id) DO UPDATE
      SET series = coalesce(excluded.series, c.series), colors = excluded.colors || c.colors
    RETURNING colors
  `);
  return row.colors;
}

/**
 * The people of a book with a colour of their own, by key (AiVoicesResponse). None said while the
 * database is away: the voices can do without, and the app asks again.
 */
export async function castColorsOf(db: Db, where: Where, voices: AiFile['voices']): Promise<Array<[number, number]> | undefined> {
  const { people } = castFor({ made: '', voices, people: [] }, null);
  let colors: Colors;
  try {
    const { here, others } = await kept(db, where);
    colors = await keep(db, where, handOut(people, here, others));
  } catch (e) {
    if (!isLostConnection(e)) throw e;
    return undefined;
  }
  const out: Array<[number, number]> = [];
  for (const { key, id } of people) {
    if (colors[id] !== undefined) out.push([key, colors[id]]);
  }
  return out;
}
