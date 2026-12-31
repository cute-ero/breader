import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { CAST_COLORS, COLORED, type AiFile } from '@breader/shared';
import { seriesId } from '../src/lib/ai.ts';
import { castColorsOf, handOut, type Colors } from '../src/lib/castColors.ts';
import { primary, registered } from './helpers.ts';

/*
 * The colours of a book's people (lib/castColors.ts): to who says most in all of it, once and for good,
 * and the same through its series.
 */

type Voices = AiFile['voices'];

/** A book's marks: who's in it, by how many lines they say in all. */
function book(lines: Record<string, number>): Voices {
  const ids = Object.keys(lines);
  const spans: Voices['spans'] = [];
  for (const [who, id] of ids.entries()) {
    for (let i = 0; i < lines[id]; i++) spans.push([0, spans.length, 0, 1, 'F', who, 0]);
  }
  return { cast: ids.map((id) => ({ id, name: id, g: 'F' })), narration: [], spans };
}

async function library() {
  const { libraryId } = await registered();
  /** Opens a book, `series` and its other books as the app says them: each person's colour by name. */
  return async (bookId: string, lines: Record<string, number>, series?: string, mates: string[] = []): Promise<Colors> => {
    const given = await castColorsOf(primary.db, { libraryId, bookId, series, mates }, book(lines));
    return Object.fromEntries(given!.map(([key, n]) => [Object.keys(lines)[key], n]));
  };
}

const people = (n: number, from = 0) => Array.from({ length: n }, (_, i) => ({ id: `p${from + i}` }));

describe('colours given to a book’s people', () => {
  it('go to those with most to say, one each, and no one else', () => {
    const out = handOut(people(CAST_COLORS + 5), {}, {});
    expect(Object.keys(out)).toEqual(people(COLORED).map((p) => p.id));
    expect(Object.values(out)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  });

  it('are one nobody in the series has, and then one nobody in the book has', () => {
    const series = { a: 0, b: 1, c: 2 };
    expect(handOut([{ id: 'new' }, { id: 'b' }], {}, series)).toEqual({ b: 1, new: 3 });
    const all = Object.fromEntries(Array.from({ length: CAST_COLORS }, (_, n) => [`old${n}`, n]));
    expect(handOut([{ id: 'new' }, { id: 'old0' }], {}, all)).toEqual({ old0: 0, new: 1 });
  });

  it('are none once the people in the book have them all', () => {
    const here = Object.fromEntries(Array.from({ length: CAST_COLORS }, (_, n) => [`old${n}`, n]));
    const out = handOut([{ id: 'new' }, ...Object.keys(here).map((id) => ({ id }))], here, {});
    expect(out).toEqual(here);
  });

  it('are the book’s own before the series’', () => {
    expect(handOut([{ id: 'ann' }, { id: 'new' }], { ann: 0 }, { ann: 1, bob: 2 })).toEqual({ ann: 0, new: 3 });
  });

  it('stay when the book is marked again and others say more', async () => {
    const open = await library();
    const first = await open('one', { ann: 5, bob: 3 });
    expect(first).toEqual({ ann: 0, bob: 1 });
    expect(await open('one', { cat: 9, bob: 8, ann: 1 })).toEqual({ ann: 0, bob: 1, cat: 2 });
  });

  it('are the same in every book of the series, whichever is opened first', async () => {
    const open = await library();
    const second = await open('two', { bob: 9, cat: 5 }, 'saga');
    expect(second).toEqual({ bob: 0, cat: 1 });
    const first = await open('one', { ann: 9, bob: 2 }, 'saga');
    expect(first).toEqual({ bob: 0, ann: 2 });
    expect(await open('two', { bob: 9, cat: 5 }, 'saga')).toEqual(second);
    expect(await open('three', { ann: 1, cat: 1, dan: 9 }, 'saga')).toEqual({ ann: 2, cat: 1, dan: 3 });
  });

  it('are a book’s own in another series, in none, and in another library', async () => {
    const open = await library();
    await open('one', { ann: 9, bob: 2 }, 'saga');
    expect(await open('other', { bob: 1 }, 'tale')).toEqual({ bob: 0 });
    expect(await open('alone', { bob: 1 })).toEqual({ bob: 0 });
    // Two in no series are no series.
    expect(await open('alone too', { cat: 2, bob: 1 })).toEqual({ cat: 0, bob: 1 });
    const elsewhere = await library();
    expect(await elsewhere('two', { bob: 1 }, 'saga')).toEqual({ bob: 0 });
  });

  it('are taken from a book opened before it was in the series, or while that had another name', async () => {
    const open = await library();
    const one = await open('one', { ann: 9, bob: 2 });
    const two = await open('two', { cat: 9, bob: 2 }, 'saga', ['one']);
    expect(two).toEqual({ bob: 1, cat: 2 });
    expect(await open('three', { dan: 9, cat: 5, ann: 3 }, 'the saga', ['one', 'two'])).toEqual({ ann: one.ann, cat: two.cat, dan: 3 });
    expect(await open('one', { ann: 9, bob: 2 }, 'the saga', ['two', 'three'])).toEqual(one);
  });

  it('are never another library’s, whatever books are named', async () => {
    const mine = await library();
    await mine('one', { ann: 9, bob: 2 });
    const theirs = await library();
    expect(await theirs('two', { bob: 1 }, 'saga', ['one'])).toEqual({ bob: 0 });
  });

  it('keep their series for an app that doesn’t say it', async () => {
    const open = await library();
    await open('one', { ann: 9, bob: 2 }, 'saga');
    await open('one', { ann: 9, bob: 2 });
    expect(await open('two', { bob: 1 }, 'saga')).toEqual({ bob: 1 });
  });

  it('stay each book’s own once books already opened are put in a series, and a new one takes the first given', async () => {
    const open = await library();
    const one = await open('one', { ann: 9, bob: 2 });
    const two = await open('two', { bob: 9, ann: 2 });
    expect(two).toEqual({ bob: 0, ann: 1 });
    expect(await open('two', { bob: 9, ann: 2 }, 'saga')).toEqual(two);
    expect(await open('one', { ann: 9, bob: 2 }, 'saga')).toEqual(one);
    expect(await open('three', { bob: 9, ann: 2 }, 'saga')).toEqual(one);
  });

  it('are the first kept, for two devices that open a book at once', async () => {
    const { libraryId } = await registered();
    const where = { libraryId, bookId: 'one', series: undefined, mates: [] };
    let asked = 0;
    // The other device's are kept between this one's look and its own.
    const slow = {
      execute: async (query: Parameters<typeof primary.db.execute>[0]) => {
        asked += 1;
        if (asked === 2) await castColorsOf(primary.db, where, book({ ann: 2, bob: 1 }));
        return primary.db.execute(query);
      },
    } as unknown as typeof primary.db;
    expect(await castColorsOf(slow, where, book({ bob: 2, ann: 1 }))).toEqual([[0, 1], [1, 0]]);
  });

  it('say nothing of names, not in the database either', async () => {
    const { libraryId } = await registered();
    await castColorsOf(primary.db, { libraryId, bookId: 'one', series: undefined, mates: [] }, book({ ann: 2 }));
    const { rows } = await primary.pool.query('SELECT colors FROM cast_colors WHERE library_id = $1', [libraryId]);
    expect(rows).toEqual([{ colors: { [seriesId('ann')]: 0 } }]);
  });

  it('are left out while the database is away, and any other error is still one', async () => {
    const where = { libraryId: randomUUID(), bookId: 'one', series: undefined, mates: [] };
    const failing = (message: string) => ({ execute: async () => { throw new Error(message); } }) as unknown as typeof primary.db;
    expect(await castColorsOf(failing('Connection terminated'), where, book({ ann: 1 }))).toBeUndefined();
    await expect(castColorsOf(failing('syntax error'), where, book({ ann: 1 }))).rejects.toThrow('syntax error');
  });
});
