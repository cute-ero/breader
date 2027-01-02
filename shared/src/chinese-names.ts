import { SYLLABLES } from './chinese-spellings.ts';
import { ENGLISH_LOOKALIKES } from './english-lookalikes.ts';

/*
 * Chinese names and words in an English book, given to the voice so it says them right. As written it
 * reads them as English: "Qin" is heard as "kin", "Xiu" as "zoo", "Caiyi" as "kai yi". Each is cut
 * into its syllables and spelled a syllable at a time, which gives a long name its time too.
 *
 * A word such as "Lan" or "Mina" alone doesn't say whether it's Chinese. So in any book only words
 * that can't be anything else are spelled ("Zhang", "Qing"), and a book with enough of those is a
 * Chinese one (isChineseBook), where every name made of Chinese syllables is.
 */

/** The longest syllable: "zhuang". */
const LONGEST = 6;
/** More letters than any name has: a longer word, such as a page of laughing, is left as it is. */
const LONGEST_NAME = 40;

/**
 * A word in small letters cut into Chinese syllables, or none when it isn't made of them. Chinese puts
 * an apostrophe before an "a", "e" or "o" that starts a later syllable ("Xi'an"), which tells most
 * English words apart: "Diana" can't be "di a na".
 */
function syllablesOf(word: string): string[] | undefined {
  if (!word) return [];
  if (word.length > LONGEST_NAME) return undefined;
  for (let length = Math.min(LONGEST, word.length); length > 0; length--) {
    const first = word.slice(0, length);
    const rest = word.slice(length);
    if (!SYLLABLES.has(first) || /^[aeo]/.test(rest)) continue;
    const others = syllablesOf(rest.replace(/^'(?=[aeo])/, ''));
    if (others) return [first, ...others];
  }
  return undefined;
}

/** A word in small letters with no tone marks: "Lǚ" is "lv", as pinyin is typed. */
const plain = (word: string) => word.toLowerCase().replace('’', "'").normalize('NFD').replace(/[\u0300\u0301\u0304\u030c]/g, '').replace(/u\u0308/g, 'v').normalize('NFC');

/** A laugh or a cry, not a name: "Hahaha", "Wuwu". */
const LAUGH = /^(ha|he|hei|wu|ya|la)\1+$/;

/** One-syllable words an English book is full of, at the start of a sentence too. */
const ENGLISH_SHORT = new Set([
  'a', 'an', 'ban', 'bang', 'ben', 'can', 'dang', 'den', 'die', 'dun', 'e', 'fan', 'gang', 'gun', 'ha', 'hang', 'he',
  'hen', 'ken', 'lie', 'long', 'man', 'me', 'men', 'nun', 'o', 'pan', 'pen', 'pie', 'pin', 'ping', 'pun', 'ran',
  'rang', 'run', 'sang', 'she', 'shun', 'song', 'sun', 'tan', 'ten', 'tie', 'you',
]);

/** One of those is a common name as well, and then stands right beside another: "He Xuan", "Zheng He". */
const NAME_BY_ANOTHER = 'He';

/** Words of martial arts and cultivation novels that most books leave in small letters, and the voice says better spelled. */
const TERMS = new Set(['dantian', 'gege', 'jianghu', 'li', 'meimei', 'qi']);

/** Letters only Chinese has, of all the words made of such syllables. */
const ONLY_CHINESE = /zh|x|q|[iu]ang|iong|iu$/;

/** A capital starts a name. Shouted, it has to be long: "XU" may be letters that stand for something. */
const CAPITAL = /^\p{Lu}(?:\p{Ll}|['’]|\p{Lu}{4}|$)/u;

/** A word, or a few joined by hyphens, and not the start of "can't" or "you'll". */
const LETTERS = "\\p{L}[\\p{L}\\p{M}]*(?:['’][aeoAEO][\\p{L}\\p{M}]*)*";
const WORD = new RegExp(`(?<![\\p{L}\\p{N}\\p{M}'’])${LETTERS}(?:[-\\u2010\\u2011]${LETTERS})*(?![\\p{L}\\p{N}\\p{M}]|['’](?!s\\b)\\p{L})`, 'gu');
/** One of the words that hyphens join. */
const PART = /[^-\u2010\u2011]+/g;

/** The syllables of a word that's Chinese by its letters, whatever book it's in. */
function surelyChinese(word: string): string[] | undefined {
  const letters = plain(word);
  if (!ONLY_CHINESE.test(letters) || ENGLISH_LOOKALIKES.has(letters)) return undefined;
  // Alone in small letters, "xi" is a Greek letter and "xu" may be anything.
  if (!CAPITAL.test(word) && letters.length < 4) return undefined;
  return syllablesOf(letters);
}

/** The syllables of a word that can be a Chinese name. */
function maybeChinese(word: string): string[] | undefined {
  const letters = plain(word);
  if (!CAPITAL.test(word) || ENGLISH_LOOKALIKES.has(letters) || ENGLISH_SHORT.has(letters) || LAUGH.test(letters)) return undefined;
  return syllablesOf(letters);
}

/** Syllables as the voice is given them: a word apiece, with a capital if the name had one. */
function spelled(word: string, syllables: string[]): string {
  const said = syllables.map((syllable) => SYLLABLES.get(syllable) ?? syllable);
  if (said.every((way, n) => way === syllables[n])) return word;
  const name = said.join(' ');
  if (!CAPITAL.test(word)) return name;
  return name[0].toUpperCase() + name.slice(1);
}

/** A stretch of a text, and how the voice should be given it. */
export interface Said {
  start: number;
  end: number;
  say: string;
}

/** The Chinese names and words in an English text, each spelled so the voice says it right. */
export function chineseIn(text: string, inChineseBook = false): Said[] {
  const chinese = (word: string): string[] | undefined => {
    if (TERMS.has(word)) return syllablesOf(word);
    if (inChineseBook) return maybeChinese(word) ?? surelyChinese(word);
    return surelyChinese(word);
  };
  /** Whether the word right before or after, with one space between, is a Chinese name. */
  const isBesideName = (start: number, end: number): boolean => {
    const before = text.slice(Math.max(0, start - LONGEST_NAME), start).match(/[\p{L}'’]+(?= $)/u);
    const after = text.slice(end, end + LONGEST_NAME).match(/^ ([\p{L}'’]+)/u);
    return [before?.[0], after?.[1]].some((word) => word && CAPITAL.test(word) && chinese(word));
  };
  const out: Said[] = [];
  const add = (start: number, word: string, say: string) => {
    if (say !== word) out.push({ start, end: start + word.length, say });
  };
  for (const { 0: whole, index } of text.matchAll(WORD)) {
    const parts = [...whole.matchAll(PART)];
    const isName = CAPITAL.test(parts[0][0]);
    if (whole === NAME_BY_ANOTHER && isBesideName(index, index + whole.length)) {
      add(index, whole, spelled(whole, [plain(whole)]));
    } else if (isName && parts.length > 1 && parts.some(([part]) => chinese(part)) && parts.every(([part]) => syllablesOf(plain(part)))) {
      // "Lan-gege" and "A-Xu" are names all through: a space for each hyphen, which the voice says aloud.
      add(index, whole, parts.map(([part]) => spelled(part, syllablesOf(plain(part))!)).join(' '));
    } else {
      for (const { 0: part, index: at } of parts) {
        const syllables = chinese(part);
        if (syllables) add(index + at, part, spelled(part, syllables));
      }
    }
  }
  return out;
}

/** An English text as the voice should be given it, its Chinese names and words spelled. */
export function withChineseSaid(text: string, inChineseBook = false): string {
  let out = '';
  let from = 0;
  for (const { start, end, say } of chineseIn(text, inChineseBook)) {
    out += text.slice(from, start) + say;
    from = end;
  }
  return out + text.slice(from);
}

/** The fewest different names, and how often they come, in a Chinese book. */
const NAMES_FROM = 3;
const NAME_IN_WORDS = 1000;

/** Whether an English book is a Chinese one: it's full of names that can't be anything else. */
export function isChineseBook(text: string): boolean {
  const names = new Map<string, boolean>();
  let words = 0;
  let found = 0;
  for (const [word] of text.matchAll(/\p{L}+/gu)) {
    words++;
    if (!CAPITAL.test(word)) continue;
    let isName = names.get(word);
    if (isName === undefined) {
      isName = !!surelyChinese(word);
      names.set(word, isName);
    }
    if (isName) found++;
  }
  const different = [...names.values()].filter(Boolean).length;
  return different >= NAMES_FROM && found * NAME_IN_WORDS >= words;
}
