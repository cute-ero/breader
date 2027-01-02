# Voices and panels

Reading aloud, a book's language, audiobooks and manga panels, on the device and in the engine. Main folders:
`server/src/engine/`, `server/src/panels/`, `shared/src/speech.ts`, `frontend/src/features/reader/`.

Decisions: ADRs [0002](../adr/0002-one-engine.md), [0005](../adr/0005-phonon-voices.md) and
[0006](../adr/0006-book-languages.md).

## On the device or the server

- Reading aloud and finding panels run on the reader's device when it can (`frontend/src/features/reader/able.ts`,
  checked as a book opens, nothing sent). Only a device too weak for one uses the server for it, by itself.
- Two switches: phones and tablets get Read on server in the voice sheet, on by default (`readsOnServer`,
  `voice/prefs.ts`); every device that can find panels gets Panels on server in Aa, in the Panels layout, off by
  default (`serverPanels.ts`).

## The engine

- The ThinkPad's voices and panel model run in the `engine` service (ADR 0002, `docs/adr/0002-one-engine.md`,
  `server/src/engine/`). The API's scheduler hands it each job: reading aloud first, then panels.
- The server image is Debian (`node:24-trixie-slim`) for native ONNX.
- The engine runs a worker for each core but one unless `ENGINE_WORKERS` says (home's 6); panels only as many as
  their threads fit. The admin page's Infra part shows the voice's speed there.
- A crash in Phonon breaks every language in its worker for good, so the pool ends that worker and says the sentence once
  more in a new one in its slot (`run` in `threadPool`, `serve.ts`; `crashed`, `shared/src/speech.ts`). Measured on a
  busy Mac with real crashes: 0.3 to 0.4 s more than the sentence takes, with 1 worker or 6, and 2 s at the very worst; not
  measured on the ThinkPad. Crashed twice, the sentence fails (`speech_failed`). A text with no words is only refused, and its worker stays.
- Engine scheduling lives inside `server/src/engine/serve.ts` (`/v1/submit`, ADR 0008), with a `/v1/run` fallback in
  `server/src/engine/index.ts` for older engines without `info.scheduler` (e.g. Modal before redeploy).

How many cores it gets: [servers.md](servers.md).

## The voices

- Every voice is Phonon (ADR 0005, `docs/adr/0005-phonon-voices.md`, `shared/src/speech.ts`), WebAssembly on one
  thread, the same code on devices and in the engine; letting go of it ends its worker.
- Each clip's first 30 ms fade in (`softStart`): Phonon starts every clip with a small click. A voice already speaking by
  then (the ten newer languages) fades in over 10 ms, so its first letter stays whole.
- English is Phonon 31M: 37 voices, the list shows 25 readers, the 12 character voices are for the AI cast.
- 14 more languages (`LANGS`, `shared/src/voices.ts`) are Phonon 40m, a model each, 123 readers (ADR 0006,
  `docs/adr/0006-book-languages.md`). The language picks the model, never the country (`langFor`): Portugal's and
  Brazil's books read in one, Nynorsk in the Norwegian one.
- Text is cut into sentences by the book's language (`reader/sentences.ts`): its own full stops (。 । ؟), short forms
  (sig., bijv., np.) and how long a piece may be. The first five languages keep one set of rules.
- Japanese has no spaces: two letters count as a word (`lib/words.ts`), and the browser cuts the words that light up.
- Chrome cuts a letter straight down where the lit colour ends, so words in italics get a shadow with no blur, the
  letter whole in its own colour (`narrate-lean`, `light` in `narration.ts`). Never in Safari: it cuts nothing, and
  that light would take the words' colour away (`e2e/tests/italics.spec.ts`).
- The ten newer languages' lines are made ready before Phonon reads them (`shared/src/spoken-newer.ts`): each rule there
  is a slip the voice eval heard. A Japanese word's furigana is drawn over it, no part of the text, and said in its
  place (`books/furigana.ts`).
- How fast a language's voices speak at 1x is `SPOKEN_WPM` (`shared/src/voices.ts`), measured; every time left and
  audiobook length goes by it.
- Every voice choice is kept per language (`voice/prefs.ts`).
- Only a voice the reader waits on shows as loading (`prepare`, `voice/speaker.ts`). One loaded for a sentence made
  ahead, the cast's next speaker, is quiet (`synth`), or Immersive's controls would come up each time.
- A word tapped while a voice reads is said the reader's way from then on, in every book (`chrome/SayAs.tsx`,
  `voice/sayas.ts`, a synced setting). A name's ending is a word of its own (`voice/tapped.ts`, the endings in
  `shared/src/honorifics.ts`): kept with its hyphen ("-san"), it's said after any name and never changes "San Francisco".
- Japanese names in an English book are spelled for the voice (`withNamesSaid`, `shared/src/japanese-names.ts`), for English
  alone: as written, "Kaede" is heard as "K-day" and "Ayanokoji-san" as "Ayanokoji dash san". A known name has a spelling
  that was measured (`shared/src/japanese-spellings.ts`); any other is spelled a syllable at a time, only with an ending
  ("-san"), as "Arizona" looks Japanese too. The page shows the name as it's written, and the reader's own way
  (`voice/sayas.ts`) always wins. How they were picked: [voice-eval.md](../voice-eval.md), Japanese names.
- So are Chinese names (`withChineseSaid`, `shared/src/chinese-names.ts`): "Qin" is heard as "kin". In any English book only
  those that can't be anything else; in a Chinese one (`readsAsChinese`, `voice/chineseBook.ts`, told from its names once as a
  voice first reads it) every name made of Chinese syllables. An audiobook's too (`audiobook/plan.ts`).
- A game's short forms ("5 HP", "Lv. 5"), a number that ends a line and Chinese brackets are made ready for English voices in
  `spokenIn` (`shared/src/spoken-newer.ts`), on devices and the server alike: [voice-eval.md](../voice-eval.md), Short forms.
- Models come from R2 `breader-models` (`infra/models.mjs`). No uploads.
- A new `phonon-tts` changes only its small runtime (`RUNTIME`, `voice/catalog.ts`), never the models. A device fetches it
  by itself, with no download asked about (`missingAll`, `voice/speaker.ts`).
- The player sets the speed.

The voices of the AI's cast are picked by the marker: [ai-marker.md](ai-marker.md).

## The cast's colours

- The 8 people with most to say in the whole book (never up to the reader's mark, or they'd swap as others overtake
  them) get a colour each, for their face and their lines; everyone else is lit in hers or his (`COLORED`,
  `CAST_COLORS`, `shared/src/ai.ts`).
- The server gives them out once a library and keeps them (`cast_colors`, `server/src/lib/castColors.ts`): a later
  volume, new marks or another device never changes one. A book takes the colours its series has; the app names the
  series and its other books by id (`?series=`, `&mates=`), as it may be guessed from the title, or known only once a
  second volume is in, after the first was read. Someone new gets one nobody in the series has, else one
  nobody in the book has, else none.
- They come with the voice marks (`colors` on `GET /v1/books/:id/voices`), by key like the voices picked, no names. Marks
  kept without them are fetched again (`loadVoiceMarks`, `reader/ai.ts`); till then, or offline, the app counts the lines
  itself (`byLines`, `voice/two.ts`).
- A number is a place in `COLOR_ORDER` (`voice/cast.ts`): never move one. Made hers or his in Aa, a colour's owner gets
  the one she or he had before.
- Colours picked by hand win over the given ones: kept as voices are, below.

## Picked by hand

- Colours and voices picked by hand, swapped or reshuffled are kept by series, or by the book's id in none, in two
  synced settings, `castColors` and `castVoices` (`shared/src/castPicks.ts`, `prefs.ts`, `reader/voice/cast.ts`), so they follow the
  reader to their other devices. Whether Characters is on stays on the device.
- Ones picked in a book before it was in the series go to the series for all its books once a sync is in, and so do
  ones from before they were synced (`breader.cast.v3`; `settlePicks`). Till then its books have them all the same
  (`pickedFor`), taken in one order, so every volume gives a person the same.
- Voices are kept as an id for each person, a reshuffle's too: a list of voices that changes with a new version then
  changes nobody. About 2.7 KB for 100 people.
- A reshuffle and Back to the AI's picks start a series' voices over (`startOver`): its `round` goes up, and each of its
  books' own does too. The server keeps the higher round (`withPrefs`), so a device that comes back with older picks
  never brings them back.
- With the same round, and for colours always, both devices' picks are kept, person by person, the last changed first
  (`newer`, `withPrefs`). A key library moving into an account's joins the same way (`moveLibrary.ts`).
- The server refuses settings over 32 KB whole, so picks go when they'd be longer, a series at a time (`fitting`, on
  both sides): the oldest times first, then voices, as a reshuffle picks one for everyone, then colours. The series
  picked in last goes last.
- The sentence being read starts again only when the reader, here, gives someone in the book another voice (`castSig`,
  `changes`). Picks from another device, or from a series the book is put in, wait for the next sentence.

## Each sentence once

The loop is `features/reader/narration.ts`; `narrationOnce.test.ts` and `e2e/tests/said-once.spec.ts` hold it to this.

- A sentence whose sound didn't come is asked for afresh once it's reached (`TRIES`), never skipped for a failure from
  when it was made ahead. If reading stops, play goes on from the first sentence not said, never the one before.
- The server is asked again while it's busy, starting again or away, 25 times for a sentence (`AWAY_TRIES`,
  `voice/server.ts`), with nothing shown. `speech_failed` is only for a sentence it can't make, tried 3 times: an engine
  that's busy, stopping, off or not reached answers `speech_busy` (`mayWorkSoon`, `server/src/routes/speech.ts`).
- Home away for under 20 s is waited for, before the sleeping standby is woken for a sentence (`api.laptop.say`).
- What stands still is noticed by counting seconds, not by the clock, as a locked phone stops the page (`whenStill`,
  `lib/whenStill.ts`): sound still for 5 s is loaded again and goes on from where it was; an engine silent for 2 minutes, or
  failing twice in a row, is ended and another started; the browser's own voice counts as finished once it's quiet.
- What changes with nobody asking (new marks, the server's voice opening, the book put in another series, voices picked
  on another device) waits for the next sentence (`byItself`, and `changes` in `voice/cast.ts`).
  What the reader changes (a voice, the speed, Read on server) says the sentence again with it.
- A page laid out again where it was (a phone turned sideways) goes to the voice, or to Immersive's light (`pacing.ts`).
  Only a page the reader turns takes them with it. The voice asks for no second turn while one is still coming (`follow`, `FlowView.tsx`).
- Its place is kept at each new sentence (`keepStop`, `Reader.tsx`), so a page the phone loads again goes on from there.
  Paused before the voice is ready, it keeps its place too. One kept while the page couldn't be seen (a locked phone) and
  newer than the place takes the page to it as the book opens (`readPast`, `stops.ts`).
- Play pressed before the server has said its voice is open waits for that answer, 3 seconds at most (`speechTold`,
  `voice/server.ts`): a phone isn't asked to download a voice the server reads with.

## A book's language

- A book reads in its own language's voices: the `ai-langs` job (`server/src/jobs/langs.ts`) tells it from a few
  passages (`ai/tools/cli/sample.ts`, its stdout the JSON answer alone) into `library_items.lang`; play waits for it
  (`voice/lang.ts`); another language gets the browser's own voice if it has one (`voice/browser.ts`).
- When a book's language can't be told (`und`: both models unreachable, `ModelsOffline` in `lib/tidier.ts`, or no
  words), the app asks the reader, kept on that device (`chrome/AskLanguage.tsx`); they change it in Read aloud's
  Language step or the book's ⋯ (`langByHand`, `gallery/LanguageField.tsx`).
- Play waits 20 s for a book's language at most, then asks (`voice/lang.ts`).
- A PDF reads as other books do, as text or lit on its printed pages. One with no words to read never names Immersive
  (`setCanLight`, `voice/prefs.ts`), and can't be made an audiobook (`NO_WORDS`, `audiobook/plan.ts`).

## The voice eval

- The voice eval (`evals/voice/`, `docs/voice-eval.md`, `npm run eval:voice`): 25 cases said as the reader says them
  (`sentencesIn` in `reader/sentences.ts`, `inTwo`, Phonon, `framed` in `voice/frame.ts`), 3 runs each, graded by
  gaps, loudness and Whisper's words; `--against evals/voice/results/dev.json` lists what broke. Mac only. Any change
  to how Phonon reads runs it first. Ideas and measurements: `docs/voice-natural-research.md`.

## Audiobooks

- Audiobooks are made on readers' devices only, in Phonon (`MAKER`, `audiobook/made.ts`); old Piper and Kokoro ones
  still play. The server never makes them.

## Panels

- Panels are found ahead only in the Panels layout (`pagesAhead`); elsewhere only on a tap to zoom.
- Kept panels (`page_panels`) from an earlier model round move to `page_panels_archive` as the API starts
  (`archiveOlder`, `server/src/panels/kept.ts`), so readers get only the live round's.
- The owner's accounts (`SPEECH_EMAILS`) get thumbs in the Panels layout: on a panel (`panel_votes`) and on the page
  whole (`page_votes`), also on a page the model gave no panels for (`frontend/src/features/reader/panelVotes.ts`,
  `server/src/routes/panels.ts`).
- Panel votes in Settings turns them off and on, on that device.
- Panel votes only check a round, by their own corners; page votes are to learn from (`ai/panels/README.md`, The
  owner's votes).
