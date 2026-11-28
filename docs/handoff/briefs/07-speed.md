# Brief 7 — Speed: Slow, Fast, Freeze, Reverse

**Agreed with the owner; not built.** The largest gap against any other
editor: a clip in NearEdit always plays at the speed it was filmed.

## Why it is not a small change

A clip maps timeline time to source time in a straight line of slope one
(`sourceIn … sourceOut` ↔ `timelineStart … timelineEnd`), and that
assumption is everywhere: trimming, splitting, slipping, the transcript's
word times, captions, waveforms and thumbnails on the timeline, playback,
both render paths, the director. Speed changes the slope. Do it in one
place — the mapping — and make everything else ask.

## Design to start from

1. **In the document**: `clip.speed` — a number, 1 by default, 0.1–10;
   negative is not used: `clip.reverse: true` says backwards. The clip's
   length on the timeline is `(sourceOut − sourceIn) / speed`.
   **Freeze** is not a speed: it is an operation that puts a still of the
   frame at the cursor into the timeline (a still clip is already a
   thing), splitting the clip around it.
2. **One mapping**, in `src/utils/edl/time.js`: source time ↔ timeline
   time for a clip. Every place that computes it by hand today moves to
   it (find them: grep for `sourceIn` beside `timelineStart`). Do this as
   a first, behaviour-preserving commit with the whole test suite green
   before `speed` exists at all.
3. **Operations**: `setSpeed(edl, clipIds, speed, { ripple, pitch })`,
   "fit to this length" (rate stretch — drag an edge with a modifier),
   trim and split under speed, linked picture and sound change together.
4. **Sound**: slower or faster with the pitch kept (FFmpeg `atempo`,
   chained outside 0.5–2; the browser's `preservesPitch`) or not kept, a
   choice per clip; beyond about 4× and under 0.25× say that speech will
   not survive it. Reverse sound is `areverse`.
5. **Preview**: the media element's `playbackRate` (browsers allow
   roughly 0.07–16; check, do not assume). **Reverse cannot be played
   live** — a video element does not play backwards smoothly — so a
   reversed clip is a derived file (the pattern in
   [METHOD.md](../METHOD.md)): reversed once by a job, cached by key,
   stand-in until ready. FFmpeg's `reverse` holds the whole clip in
   memory: do it in pieces and join.
6. **Render**: `setpts` and `atempo` on the FFmpeg path; the canvas path
   asks the mapping for each frame's source time.
7. **Words follow**: transcript times of a clip go through the mapping,
   so captions and cutting by words still work on a clip at 1.5×.
8. **Smooth slow motion** (made-up in-between frames, `minterpolate`) is
   a derived file too, optional, slow, and labelled as invented frames.
9. **Later**: speed that changes over a clip (ramps). The mapping
   becomes a curve; the same single function is why step 2 comes first.

## A cut

One agent for step 2 alone (the whole of `src/utils/edl/**`,
`src/utils/playback/**`, `src/api/render/**`, `src/utils/compose/**` —
nothing else may run in those meanwhile). Then: `speed-core` (document,
operations, mapping with speed), `speed-engine` (preview, both render
paths, the reverse job), `speed-ui` (inspector, rate-stretch drag, the
timeline's label and the stretched waveform and thumbnails).

Write `docs/app-spec/SPEED.md` first; update `EDL.md`'s clip table by
moving something out — it is full.

## Acceptance

- Step 2: no test changed, all green, parity "skipped 0".
- A clip with a burnt-in frame counter at 0.5×, 2× and reversed: the
  frame shown at each timeline frame is the one the mapping says, in the
  preview and in both render paths.
- Sound: length exact to a sample-accurate tolerance, pitch measured kept
  or shifted as asked; picture and sound in step at the end of a
  two-minute clip at 1.25×.
- Captions on a clip at 1.5× appear with the words (measured against the
  transcript through the mapping).
- Trim, split, slip, ripple, undo on clips with speed: document valid
  after each, lengths as defined.
