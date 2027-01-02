import { numberSaid } from './last-number.ts';

/*
 * What a game-like novel writes in short ("5 HP", "Lv. 3", "ATK +50"), given to the English voices so
 * they say it right. After a number they take capitals for a unit: "5 HP" is heard as "five ounce
 * pounds", "30 MP" as "30 miles per hour". How each way was picked: docs/voice-eval.md, Short forms.
 */

/** Short forms said a letter at a time, and how the voice says those letters wherever they stand. */
const LETTERS: Record<string, string> = {
  HP: 'aitch pee',
  MP: 'em pee',
  SP: 'es pee',
  XP: 'ex pee',
  EXP: 'E X P',
  DPS: 'D P S',
  AOE: 'A O E',
  MMORPG: 'M M O R P G',
};

/** A character's numbers, each a word cut short. Only beside a number: "INT." opens a film's scene too. */
const STATS: Record<string, string> = {
  ATK: 'attack',
  DEF: 'defense',
  STR: 'strength',
  AGI: 'agility',
  INT: 'intelligence',
  VIT: 'vitality',
  DEX: 'dexterity',
  CON: 'constitution',
  WIS: 'wisdom',
  CHA: 'charisma',
  LUK: 'luck',
};

const anyOf = (words: Record<string, string>) => Object.keys(words).join('|');

const LETTER_FORM = new RegExp(`\\b(?:${anyOf(LETTERS)}|AoE)\\b`, 'g');
const STAT_BEFORE_NUMBER = new RegExp(`\\b(${anyOf(STATS)})(?=\\s?[:+\\-−]?\\s?\\d)`, 'g');
const STAT_AFTER_NUMBER = new RegExp(`(?<=[+\\-−]\\d+%?\\s)(${anyOf(STATS)})\\b`, 'g');
const LEVEL = /\b(?:lvl?|LVL?|Lvl?)(?:\.\s?|\s)?(?=\d)/g;

/** What a character has a number of, as a game names it. */
const COUNTED = [
  'HP', 'MP', 'SP', 'XP', 'EXP', 'Health', 'Life', 'Mana', 'Stamina', 'Energy', 'Spirit', 'Qi', 'Experience', 'Durability', 'Progress',
  'Attack', 'Defense', 'Strength', 'Agility', 'Intelligence', 'Vitality', 'Dexterity', 'Constitution', 'Wisdom', 'Charisma', 'Luck',
  ...Object.values(STATS),
];
/** Its name and the number, up to billions, as a longer one is a joke, and not in "Life 24/7". */
const COUNT = `\\b((?:${COUNTED.join('|')})\\s?:?\\s?)(?!24\\/7\\b)(\\d[\\d,]{0,12})(?!\\d)`;

/** How much is left of how much: "HP: 350/500". Without its name beside it, "1/2" is a half and "24/7" itself. */
const LEFT_OF = new RegExp(`${COUNT}\\s?\\/\\s?(?=\\d)`, 'g');
/** One that ends a line, which would be read as a year: "HP: 7100". */
const LAST_COUNT = new RegExp(`${COUNT}(?=[.!?)\\]]*$)`);

/** An English line with its short forms written as they're said. */
export function withShortForms(text: string): string {
  return text
    .replace(STAT_BEFORE_NUMBER, (stat) => STATS[stat])
    .replace(STAT_AFTER_NUMBER, (stat) => STATS[stat])
    .replace(LEFT_OF, (_, name: string, left: string) => `${name}${numberSaid(left)} out of `)
    .replace(LAST_COUNT, (_, name: string, count: string) => `${name}${numberSaid(count)}`)
    .replace(LEVEL, 'level ')
    .replace(LETTER_FORM, (form) => LETTERS[form.toUpperCase()]);
}
