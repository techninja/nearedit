# Brief 9 — The Director Covers a Narration

**Agreed with the owner; not built.** It is where found pictures,
generated clips and narration from text were always heading.

## Why

The owner: "how to turn your possibly boring narration into something
more when you don't have enough B roll to cover it." Each piece now
exists by hand — search a picture and it lands with a slow move and its
credit (`docs/app-spec/STOCK.md`); describe a picture or a clip and it
stands in until a generator has made it (`GENERATE.md`); type a script
and it is spoken, with every word timed (`SPEECH.md`). The director does
none of it yet.

## What to build

1. **An action, "Cover the narration"** (`src/utils/director/`,
   `src/api/director/` — `DIRECTOR.md` says how actions are declared and
   run in place): for a stretch of timeline with speech and nothing, or
   too little, to look at —
   - split the speech into beats by sentence and pause (the transcript
     and `src/utils/director/phrases.js`, `tighten.js` know both);
   - for each beat choose what to show, in this order of preference:
     **the project's own media** that fits (file names, tags and
     descriptions when a vision provider made them — `INTELLIGENCE.md`);
     **a found picture**; **a generated picture or clip** as a
     description on the timeline; **a brand element** (a chapter card for
     a new topic, a quote card for a sentence worth reading);
   - place it above the speaker for the length of the beat, cut on the
     word, slow moves alternating in direction
     (`src/utils/inspector/kenBurns.js`), never the same picture twice,
     credits attached (`attachCredits`), captions on.
2. **Consent stays where it is.** Nothing is sent anywhere by running an
   action. The plan shows, per beat, the words it *would* search for and
   the provider; one press sends them. Generated clips are placed as
   descriptions with their stand-ins — whether and when they are
   generated remains the person's decision.
3. **Without a language model**: search words by rule — the nouns and
   names of a sentence (`src/utils/director/keywords.js`), the project's
   title as context. **With one** (the director's existing provider):
   better search words, prompts for generated pictures in one consistent
   style (and here the brand kit's colours and mood may lend words —
   the idea the generation framework left unbuilt), and the choice of
   which sentences deserve a card.
4. **"Narrate a script"** as the first half of the same pipeline: a
   script → spoken paragraphs on a voice track (`insertSpeech`) → cover
   them → brand pass → score. From text to a finished, credited,
   captioned video without a camera.
5. **Run again without wrecking**: like the brand pass, a second run
   replaces only what the first run placed and a person did not touch.

## Notes

- Found pictures need a network and, for two providers, keys; generated
  clips need a generator. The plan must degrade in the open: "4 beats
  have nothing to show: no provider answered" — not silent gaps.
- Rate limits: one search per beat can be twenty requests. Ask a
  provider for a page of results for a *topic* and deal them over
  several beats.
- The found-picture interface alternates slow moves; a still added from
  the media bin does not get one yet — a known gap, fix it on the way.

## A cut

One agent below the interface (`src/api/director/cover/**`,
`src/utils/director/cover/**`, the action's declaration), with stand-ins
for stock and generation in tests; then a small interface agent for the
plan view (what will be searched, sent, generated) in the director panel.
`DIRECTOR-COVER.md` first.

## Acceptance

- Unit tests of the beat split and the choices, on prepared transcripts.
- For real: the test narration covered using the two providers that need
  no key, with neutral words; every placed picture credited; the export's
  credits file read; contact sheets of the result looked at, every cell.
- With every provider unavailable: a plan that says so, a timeline left
  as it was.
- With a stand-in language model, and — on a machine that has one — a
  real one: say plainly which was run.
- A second run after moving one picture keeps that picture.
