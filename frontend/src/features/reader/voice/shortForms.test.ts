import { spokenIn } from '@breader/shared/spoken-newer';
import { describe, expect, it } from 'vitest';

/* What Phonon is given to say for a game's short forms, a number that ends a line, and Chinese brackets. */

const said = (text: string) => spokenIn('en', text);

describe('a game’s short forms', () => {
  it('are said a letter at a time', () => {
    expect(said('It cost 5 HP and 30 MP.')).toBe('It cost 5 aitch pee and 30 em pee.');
    expect(said('900 DPS, an AoE, an AOE, an MMORPG')).toBe('900 D P S, an A O E, an A O E, an M M O R P G');
  });

  it('are left alone inside another word, and in small letters', () => {
    const others = 'HPV, shp, 5 hp, Exp, SPF, MPs';
    expect(said(others)).toBe(others);
  });

  it('that name a character’s numbers are words, beside a number alone', () => {
    expect(said('ATK +50, DEF: 20 more, STR 15 now')).toBe('attack +50, defense: 20 more, strength 15 now');
    expect(said('You got +3 INT today.')).toBe('You got +3 intelligence today.');
    const others = 'INT. HOUSE. A CON man. The CHA and the DEF jam.';
    expect(said(others)).toBe(others);
  });

  it('say a level as one', () => {
    for (const way of ['Lv. 5 Goblin', 'Lv.5 Goblin', 'LV5 Goblin', 'Lvl 5 Goblin', 'lvl. 5 Goblin', 'Lv 5 Goblin']) {
      expect(said(way)).toBe('level 5 Goblin');
    }
    expect(said('The lv was high.')).toBe('The lv was high.');
  });

  it('say how much is left of how much, only after its name', () => {
    expect(said('HP 350/500 left')).toBe('aitch pee three hundred and fifty out of 500 left');
    expect(said('Mana: 1,200 / 3,000 left')).toBe('Mana: one thousand two hundred out of 3,000 left');
    const others = 'Life 24/7 is hard, open 24/7, half is 1/2 there, on 3/4/2026 too';
    expect(said(others)).toBe(others);
    const joke = `Mana ${'9'.repeat(400)}/5 left`;
    expect(said(joke)).toBe(joke);
  });
});

describe('a number that ends a line', () => {
  it('is in words', () => {
    const ways = {
      1: 'one', 10: 'ten', 13: 'thirteen', 20: 'twenty', 47: 'forty-seven', 250: 'two hundred and fifty', 900: 'nine hundred',
      '1,000': 'one thousand', '1,250': 'one thousand two hundred and fifty', '100,000': 'one hundred thousand',
      '2,000,001': 'two million one', '3,000,000,000': 'three billion',
    };
    for (const [digits, words] of Object.entries(ways)) expect(said(`We lost ${digits}.`)).toBe(`We lost ${words}.`);
  });

  it('is found before closing quotes, brackets and no full stop', () => {
    expect(said('“I count 6!”')).toBe('“I count six!”');
    expect(said('(there were 12)')).toBe('(there were twelve)');
    expect(said('He was 30')).toBe('He was thirty');
  });

  it('is with its minus or its percent', () => {
    expect(said('Strength -100!')).toBe('Strength minus one hundred!');
    expect(said('Life −10,000')).toBe('Life minus ten thousand');
    expect(said('[HP increased by 10%]')).toBe('[aitch pee increased by ten percent]');
  });

  it('is when it would be a year, after what a character has a number of', () => {
    expect(said('HP: 7100')).toBe('aitch pee: seven thousand one hundred');
    expect(said('INT 1300.')).toBe('intelligence one thousand three hundred.');
    expect(said('Vitality: 1300')).toBe('Vitality: one thousand three hundred');
    expect(said('HP: 7100 and rising')).toBe('aitch pee: 7100 and rising');
  });

  it('is left in digits anywhere else', () => {
    const others = 'Only 250 of 300 came.';
    expect(said(others)).toBe(others);
  });

  it('is left when it’s a year, a price, a time, a score, a decimal or a name', () => {
    for (const line of ['Born in 1920.', 'It cost $250.', 'It cost £20.', 'At 9:30.', 'They won 3-2.', 'It was 3.14.', 'A Boeing 747.', 'Call 911!', 'Agent 007.', 'Room 101.', 'An F-150.', 'It was 3.5%.', 'On 3/4.', 'It cost -$20.', 'On 2026-12-30.', 'See pages 10–20.', 'Or 10—20.', 'I paid € 50.', 'It cost $ 20.', 'It cost £ 20.', 'About ~20.', 'Number #20.', 'A B52.']) {
      expect(said(line)).toBe(line);
    }
  });
});

describe('Chinese brackets and marks', () => {
  it('are English ones, or a space', () => {
    expect(said('「 Stop！ 」 he said')).toBe('“Stop!” he said');
    expect(said('『Who？』')).toBe('“Who?”');
    expect(said('【Reward：gold】').trim()).toBe('Reward: gold');
    expect(said('《The Nine Winds》（rare）').trim()).toBe('The Nine Winds  (rare)');
  });

  it('change nothing in a line with none', () => {
    const line = '“Well,” she said [quietly], “no (or yes)… perhaps?”';
    expect(said(line)).toBe(line);
  });
});
