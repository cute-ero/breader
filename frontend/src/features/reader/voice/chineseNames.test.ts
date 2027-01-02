import { chineseIn, isChineseBook, withChineseSaid } from '@breader/shared/chinese-names';
import { SYLLABLES } from '@breader/shared/chinese-spellings';
import { spokenIn } from '@breader/shared/spoken-newer';
import { LANGS } from '@breader/shared/voices';
import { describe, expect, it } from 'vitest';

/* What Phonon is given to say for the Chinese names in an English book. How each sounds: evals/voice/. */

const inAnyBook = (text: string) => spokenIn('en', text);
const inChineseBook = (text: string) => withChineseSaid(text, true);

describe('a Chinese name in any English book', () => {
  it('is spelled a syllable at a time when its letters can’t be another language’s', () => {
    expect(inAnyBook('Zhang Guoqing met Xiu.')).toBe('Jahng Gwoh ching met Shio.');
    expect(inAnyBook('The Qilin slept.')).toBe('The Chee lin slept.');
  });

  it('is left as written when it could be one', () => {
    const maybe = 'Lan, Mina, Shi, Yang and Li came.';
    expect(inAnyBook(maybe)).toBe(maybe);
  });

  it('never takes an English word, or another language’s name, for one', () => {
    const others = 'Exit, Taxi, Maxi, Boxing, Mexican, Quran, Enrique, Duque, Unique, Antique, Exile, Maximize, Iraqi, Exhale, Roxanne, Hexing, hexing, Lexing, Axie, Que será, ¿Qué pasa?';
    expect(inAnyBook(others)).toBe(others);
    expect(inChineseBook(others)).toBe(others);
  });

  it('is found with "’s", with tone marks, and in curly or straight apostrophes', () => {
    expect(inAnyBook('Xu’s sword, Xu\'s sword')).toBe('Shyoo’s sword, Shyoo\'s sword');
    expect(inAnyBook('Qín Yǔ')).toBe('Chin Yǔ');
    expect(inAnyBook('Xun’er and Xun\'er')).toBe('Shewn er and Shewn er');
  });

  it('isn’t the start of “can’t” or the middle of a longer word', () => {
    const others = 'Xu’ll, Zhou2, Zhangs, MacZhang';
    expect(inAnyBook(others)).toBe(others);
  });

  it('shouted needs to be long, as a few capitals may stand for something', () => {
    expect(inAnyBook('XU, QIN, ZHANG!')).toBe('XU, QIN, Jahng!');
  });

  it('loses its hyphen, which the voice says aloud', () => {
    expect(inAnyBook('Qin-gege, A-Xu')).toBe('Chin guh guh, Ah Shyoo');
    expect(inAnyBook('a Qing-era vase, pro-Zhang')).toBe('a Ching-era vase, pro-Jahng');
  });

  it('is left as written in every other language', () => {
    for (const lang of LANGS) {
      if (lang !== 'en') expect(spokenIn(lang, 'Zhang Qin')).toContain('Zhang Qin');
    }
  });

  it('comes out the same when it’s spelled twice', () => {
    for (const way of SYLLABLES.values()) expect(inAnyBook(`Ah, ${way}.`)).toBe(`Ah, ${way}.`);
  });
});

describe('a word of a cultivation novel', () => {
  it('is spelled in small letters too', () => {
    expect(inAnyBook('He drew qi into his dantian, ten li away.')).toBe('He drew chee into his dan tien, ten lee away.');
    expect(inAnyBook('The jianghu, gege and meimei')).toBe(`The ${withChineseSaid('jianghu')}, guh guh and ${withChineseSaid('meimei')}`);
  });

  it('is left alone where it’s a piece of another', () => {
    expect(inAnyBook('lit, qis, xi')).toBe('lit, qis, xi');
  });
});

describe('a name in a Chinese book', () => {
  it('is spelled whenever it’s made of Chinese syllables', () => {
    expect(inChineseBook('Shi Tianhu bowed to Li Yan.')).toBe('Sher Tien hoo bowed to Lee Yen.');
  });

  it('with ü is “lyu”, not “lu”', () => {
    expect(inChineseBook('Lü Bu and Lǚ Bu')).toBe('Lyu Bu and Lyu Bu');
  });

  it('is found in small letters too when it can’t be anything else', () => {
    expect(inChineseBook('his shixiong')).toBe('his sher shyohng');
  });

  it('has to start with a capital', () => {
    const small = 'the shi, a yang, some wu';
    expect(inChineseBook(small)).toBe(small);
  });

  it('isn’t an English word at the start of a sentence, nor a laugh', () => {
    const english = 'He ran. She sang. Long ago, Men can die. China, Diana, Susan, Lena. Haha! Hahaha! Heihei!';
    expect(inChineseBook(english)).toBe(english);
  });

  it('is He only beside another name', () => {
    expect(inChineseBook('He Xuan left. He left. Zheng He sailed.')).toBe('Heh Shwen left. He left. Jeng Heh sailed.');
    expect(inChineseBook('He, Xuan, left.')).toBe('He, Shwen, left.');
  });

  it('is cut where an apostrophe says, never before a vowel without one', () => {
    expect(chineseIn('Diana and Tianao', true)).toEqual([]);
    expect(chineseIn('Tian’ao', true)).toEqual([{ start: 0, end: 7, say: 'Tien ao' }]);
  });
});

describe('a very long text', () => {
  it('with no end to its word is no name, and is left as written', () => {
    const word = `Xi${'wu'.repeat(20_000)}`;
    expect(inAnyBook(word)).toBe(word);
    expect(isChineseBook(word)).toBe(false);
  });

  it('with He all through takes no longer a word than a short one', () => {
    const line = 'a He '.repeat(20_000);
    const start = performance.now();
    expect(inAnyBook(line)).toBe(line);
    expect(performance.now() - start).toBeLessThan(1000);
  });
});

describe('isChineseBook', () => {
  const names = (n: number) => ['Zhang', 'Qin', 'Xiu', 'Zhou'].slice(0, n).join(' ');
  const filler = (words: number) => 'the rain fell '.repeat(Math.ceil(words / 3));

  it('needs three different names', () => {
    expect(isChineseBook(names(3))).toBe(true);
    expect(isChineseBook(names(2))).toBe(false);
    expect(isChineseBook('Zhang '.repeat(50))).toBe(false);
    expect(isChineseBook('')).toBe(false);
  });

  it('needs them often: one name in a thousand words', () => {
    expect(isChineseBook(`${names(4)} ${filler(3900)}`)).toBe(true);
    expect(isChineseBook(`${names(4)} ${filler(4100)}`)).toBe(false);
  });

  it('counts no English word, and no name that may not be Chinese', () => {
    expect(isChineseBook('Exit Taxi Quran Unique Lan Mina Shi Yang Li Wang '.repeat(20))).toBe(false);
  });
});
