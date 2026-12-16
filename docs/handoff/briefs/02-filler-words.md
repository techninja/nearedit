# Brief 2 — Remove Filler Words and Dead Air

**Agreed with the owner; not built.** Small, and expected of any editor
that edits by transcript.

## Why

NearEdit already cuts by words (the transcript panel) and tightens pauses
(`src/utils/director/tighten.js`, the director's tighten option). The
obvious next button — "take out the ums" — is missing.

## What to build

1. **Find them** (`src/utils/transcript/` or a new `src/utils/filler/`,
   pure): from a clip's word timings —
   - filler words by a list per language (`um`, `uh`, `er`, `ah`, `hmm`;
     phrases such as `you know`, `I mean`, `sort of` in a second, **off by
     default** group; `like` never by default);
   - a word said twice in a row (stutters, restarts);
   - gaps between words longer than a threshold (dead air), which the
     existing silence analysis also knows.
2. **Show them**: marked in the transcript panel, with a count per kind;
   each can be unticked.
3. **Remove them** in one undo step: ripple cuts on the linked picture
   and sound, each cut placed in the silence beside the word (not on its
   edge), with a very short fade on the sound at every joint so there is
   no click. Captions follow because they are drawn from the same words.
4. **The director**: an option of the existing tighten action.
5. **Command line**: `nearedit` gains nothing new; the operation is in
   `#utils/edl/` and scriptable like the rest.

## The honest difficulty

Speech recognisers trained on clean text **leave fillers out**: a
transcript made by Whisper often has no `um` in it although the sound
does. So detection by word list alone finds too little. Two things help,
and both are needed:

- ask the transcriber for a verbatim transcript where it can (an initial
  prompt that itself contains fillers is the usual way with Whisper
  models — measure whether it works with the model sizes NearEdit
  offers, and at what cost in accuracy);
- treat **an unexplained gap that is not silent** — sound between two
  words that the transcript does not account for — as a likely filler,
  to be offered, not removed blindly.

Say in the interface what was found by which method.

## Acceptance

- Unit tests of detection on prepared word lists, in two languages.
- A real recording with real fillers (make one with the speech engine
  once [narration from text](../../app-spec/SPEECH.md) exists, or record
  one): how many were in the sound, how many were found, how many false
  finds — the numbers in the report.
- The exported file measured at every joint: no click (no step in the
  waveform above a stated level), picture and sound still in step.
- Undo restores the document exactly.
