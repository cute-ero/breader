/*
 * A number that ends an English line, in words. In digits the voices take it for money or a measure and
 * add a piece of one: "We lost 250." is heard as "250 points" or "250 pounds" in every voice, and "350
 * out of 500" the same. In words it's always right (docs/voice-eval.md, Short forms).
 */

const SMALL = [
  'zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve',
  'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen',
];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const SCALES: Array<[number, string]> = [[1_000_000_000, 'billion'], [1_000_000, 'million'], [1000, 'thousand']];

/** A whole number in words: 1,250 is "one thousand two hundred and fifty". */
function inWords(n: number): string {
  for (const [size, name] of SCALES) {
    if (n < size) continue;
    const rest = n % size;
    const start = `${inWords(Math.floor(n / size))} ${name}`;
    return rest ? `${start} ${inWords(rest)}` : start;
  }
  if (n >= 100) {
    const rest = n % 100;
    const start = `${SMALL[Math.floor(n / 100)]} hundred`;
    return rest ? `${start} and ${inWords(rest)}` : start;
  }
  if (n < 20) return SMALL[n];
  const one = n % 10;
  const ten = TENS[Math.floor(n / 10)];
  return one ? `${ten}-${SMALL[one]}` : ten;
}

/** What ends a line after its last word: a full stop, closing quotes and brackets. */
const LINE_END = '(?=[\\s.!?…"”’\')\\]]*$)';
/** What a number on its own doesn't follow: it's the end of a price, a time, a decimal, a range (10–20), a score (3-2) or a name (F-150). */
const NOT_AFTER = '(?<![\\p{L}\\d.,:/#~\u2013\u2014]|[$€£¥] ?|[\\p{L}\\d][-\u2212])';
/** A whole number: not a year, nor one such as 747 or 911, whose digits are said in a way of their own. */
const WHOLE = '[1-9]\\d?|[1-9]\\d0|[1-9]\\d{0,2}(?:,\\d{3}){1,3}';
const LAST_NUMBER = new RegExp(`${NOT_AFTER}([-\u2212]?)(${WHOLE})(%?)${LINE_END}`, 'u');

/** A whole number's digits, with commas or not, in words. */
export const numberSaid = (digits: string) => inWords(Number(digits.replace(/,/g, '')));

export function withLastNumberSaid(text: string): string {
  return text.replace(LAST_NUMBER, (_, minus: string, digits: string, percent: string) => {
    const before = minus ? 'minus ' : '';
    const after = percent ? ' percent' : '';
    return before + numberSaid(digits) + after;
  });
}
