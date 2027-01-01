/*
 * Some sites read marks in a search as their own language: on Koakuma a comma makes a list, a colon
 * names a tag, a minus leaves a word out. A title with one may then be refused. So a search goes to
 * its site as typed, and only when the site refuses it is it asked again by its words alone. Every
 * other site gets the marks as they are, as some find a title by them.
 */

/** What isn't part of a word: all but letters, their marks, numbers, and the hyphens and apostrophes inside one. */
const BETWEEN_WORDS = /[^\p{L}\p{M}\p{N}\p{Join_Control}'’-]+/u;

/** Hyphens and apostrophes at a word's ends, where they say something to a site ("-not", "'quoted'"). */
const AT_ENDS = /^['’-]+|['’-]+$/g;

/** A search's words alone, with no mark a site may read as its own; '' when it's all marks. */
export function plainWords(q: string): string {
  const words = q.split(BETWEEN_WORDS).map((word) => word.replace(AT_ENDS, ''));
  return words.filter((word) => word !== '').join(' ');
}

/**
 * Searches as typed, and by its words alone when the site refused that. refused: whether an error is
 * the site's no, rather than it being slow, busy or away, which other words wouldn't change.
 */
export async function searchPlainly<T>(q: string, search: (q: string) => Promise<T>, refused: (err: unknown) => boolean): Promise<T> {
  try {
    return await search(q);
  } catch (err) {
    if (!refused(err)) throw err;
    const words = plainWords(q);
    if (words === '' || words === q) throw err;
    return search(words);
  }
}
