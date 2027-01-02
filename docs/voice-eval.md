# The voice eval

A golden set for reading aloud: 31 English cases in `evals/voice/cases.json` and 141 in the other
14 languages in `cases-langs.json` (ADR 0006), each said 3 times the way the reader says it, then
graded. Any change to how Phonon reads (pauses, loudness, text prep,
seed or temperature) runs it first and after. Why it exists: `docs/voice-natural-research.md`.

## Run it

```bash
npm run eval:voice -- --against evals/voice/results/dev.json
```

- `--lang <code>` one language, `--only <id>` one case, `--runs <n>` other than 3, `--save <name>` keeps `results/<name>.json`.
- `--against <file>` lists every case that passed all its runs there and doesn't now, and exits 1
  on any, or on a lower score over the cases both have. That list is the regression report.
- Mac only (Apple silicon): Whisper runs on MLX. Needs `uv`; the first run fetches `mlx-whisper`
  (pinned in `run.ts`) and, if it isn't cached, Whisper large-v3-turbo (about 1.6 GB).
- Phonon's files come from where the server gets them (`server/src/speech/files.ts`) into
  `evals/voice/.files/`; the sound it made stays in `evals/voice/out/` to listen to. Both ignored.
- Grader tests: `npx vitest run evals/voice`. Type check: `npx tsc -p evals/voice`.

## How a case is said

`speak.ts` uses the app's own code, never a copy: `sentencesIn` (`reader/sentences.ts`), `inTwo`
for spoken lines in other voices (`voice/two.ts`), Phonon as `shared/src/speech.ts` runs it, and
each clip framed as the player plays it (`framed`, `voice/frame.ts`), at 1x. A change has to go
through those, or before them, for the eval to hear it. Not covered: audiobooks (`joined`), the
browser's own voice, the moment a phone takes to start each clip.

## Graders, strictest first

1. Gaps (code): seconds of quiet where two pieces meet, by kind: inside a sentence, between
   sentences, paragraphs, or past a scene break (`* * *`). Ranges in `targets.json`.
2. Loudness (code): each voice's speech level in dB, within `targets.json`'s tolerance.
3. Cuts (code): `pieces`, exactly how a case's paragraphs are cut into sentences.
4. Words (Whisper large-v3-turbo, another family than Phonon): `say` (any one way of each must be
   heard), `never` (none may be), `maxWer` (word error rate) or `maxCer` (letter error rate, for
   languages Whisper spaces or spells its own way). Each voice's turn is heard alone, as
   Whisper drops a line it hears twice, and a newer language's 15 seconds at a time, as Whisper
   writes only so much for each 30 and Hindi's letters are more than that. A case with `names` is
   Japanese names in an English voice: each is heard alone, as Japanese, and `maxCer` is over how
   they sound, not how they're spelled (`soundsOf`: Ryuuen and Ryūen are the same).

Whisper writes numbers its own way ("the eighth" as VIII), so a word check proves the right thing
was said, not its style. It was checked against speech made wrong on purpose: each case's `wrong`
text runs every time, and the run fails if the word checks pass any of them.

## Baseline (dev, 2026-12-11, `results/dev.json`)

Score 52, the same in all 3 runs; 6 of 6 wrong readings caught. Fails today: every gap case (all
gaps 0.66 to 1.04 s), every loudness case (voices -16.4 to -23.5 dB), "St. James St." heard as
"Saints", and "WWII" said letter by letter. Phonon takes about 9.7x faster than speech on the Mac.

## The other 14 languages (2026-12-23, `results/langs.json`)

The same in all 3 runs. Every language passes its story, long line, dialogue and every-voice cases.
Every gap and dialogue-cast case fails, and every loudness case but Swedish, as in English. Words
that fail:

- Dutch `nl-short`: "enz." comes out garbled in 5 of 6 voices; written out, "enzovoort" is right in all.
- Hindi `hi-danda`: "रुक गई" in a very short line is unclear, most in Neha.
- Japanese `ja-classic`, `ja-kanji-soseki`: old novels' rare kanji, with no furigana, are misread.
- Polish `pl-one-word`, Swedish `sv-one-word`: some voices say a one-word line twice ("Tak.", "Tack.").
- Norwegian `no-numbers`: the voice is right. "3. mai" sounds the same as "tredje mai" written out,
  which Whisper hears as 30 in 2 of 5 voices.

## Japanese names (2026-12-26, the cases starting `n-`)

An English voice reads "Kaede" as "K-day", "Saori" as "sorry" and "Ayanokoji-san" as "Ayanokoji
dash san". `shared/src/japanese-names.ts` spells them for it. Five of the six cases fail without it, and
all six pass with it; `n-english`, whose English names must stay as they are, passes either way.

- How a spelling was picked: a few for each name, said in 4 voices, heard as Japanese. Then as
  written against the pick, in 4 voices that had no part in picking (share of letters heard wrong):

  | | As written | Spelled |
  | --- | --- | --- |
  | 247 listed names and family words | 0.257 | 0.075 |
  | 39 names not on the list, a syllable at a time | 0.294 | 0.136 |

- 48 of the 247 were heard no better spelled, so they're off the list and said as written.
- Endings sound as the voice already said them, but for "dash" and "san", which rhymed with "can":
  60 lines in 8 voices. "Yamada-kun" said alone is unclear in some voices, as it was before.
- Words that aren't names: of 237,284 in an English dictionary only Ito, Saya, Taiga and Takeuchi change,
  and only with a capital. With an ending, a word made of Japanese syllables is taken for a name, so those a
  character is called by ("Penguin-san") are listed (`ENGLISH`): add one there when it's heard wrong.
- Heard as Japanese, Whisper writes "dash" as a hyphen, so only `n-endings-heard`, heard as English, can catch it.

## Chinese names (2027-01-02, the cases starting `h-`)

An English voice reads "Qin" as "kin", "Qilin" as "kylan", "Zhou Enlai" as "Zhu and Lai" and "qi" as "key".
`shared/src/chinese-names.ts` cuts a name into its syllables and spells each for it (`chinese-spellings.ts`).

- In any English book only a word that can't be another language's is spelled: one with zh, x, q, iang, uang, iong
  or a last iu, all of Chinese syllables. A book with 3 such names, one in every 1,000 words, is a Chinese one
  (`isChineseBook`): there every capitalised word made of Chinese syllables is a name ("Shi Yan").
- English words and other languages' names made of the same letters ("taxi", "Quran", "Susan") are listed in
  `english-lookalikes.ts`. Add one there when it's heard wrong.
- How a spelling was picked: a few for each of 396 syllables, in 10 voices, heard as Chinese. Then as written against
  the pick, in 4 voices that had no part in picking (0 is the same sound, 1 is nothing like it; a Chinese voice gets 0.19):

  | | As written | Spelled |
  | --- | --- | --- |
  | 120 names that had no part in picking | 0.635 | 0.566 |
  | Words of the genre (qi, dantian, gege) | 0.654 | 0.565 |

- An English voice has no tones, and no sound for some letters, so names come nearer, never to how a Chinese voice says them.
- Over 480 sentences of a real book, the words that aren't names are heard as before.
- Names take about as long as before (3 syllables: 1.76 s, now 1.82 s). Slowing Phonon itself (`duration_delta`)
  by 8% or 15% made no word clearer: 4.2% heard wrong as it is, 5.4% and 3.7% slower.

## Short forms (2027-01-02, the cases starting `g-`)

- After a number the voices take capitals for a unit: "5 HP" was heard as "five ounce pounds", "30 MP" as "30 miles per
  hour". `shared/src/short-forms.ts` spells the letters out, and says ATK, STR and the like as words, beside a number only.
- "Lv. 5" is one piece, not the end of a sentence (`ABBREV`, `reader/sentences.ts`), and "HP 350/500" is "350 out of 500".
- A whole number that ends a line got a piece of a word after it in all 8 voices: "We lost 250." as "250 points" or
  "250 pine". In words it's right in all 8 (`shared/src/last-number.ts`). So do a last percent ("10%]" as "10 per d")
  and a last count that looks like a year, only after its name ("HP: 7100"). Years, prices, times, scores and numbers
  such as 747 stay in digits, as they're said in ways of their own.
- Chinese brackets and marks (【】「」《》！) made the voice babble: they're English ones, or a space (`spoken-newer.ts`).

## What Whisper can't judge

- Nynorsk: Whisper writes it as Bokmål. That case only checks that nothing is lost.
- Japanese kanji: a right reading may come back as another word that sounds the same, and digits for
  numbers. A `say` list names each right way.
- How natural a voice sounds, its accent, and the tone a question ends on, in any language. Nobody
  who speaks the ten newer languages has listened yet.

## Adding a case

Every slip heard by ear becomes a case before it's fixed. Add it to `cases.json` with a `wrong`
text where the word checks need proving, run it alone, then save a new `dev.json` once merged.
