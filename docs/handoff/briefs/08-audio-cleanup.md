# Brief 8 — Clean Up a Voice, and Export at the Right Loudness

**Agreed with the owner; not built.**

## Why

A phone recording in a kitchen and a headset recording at a desk end up
on one timeline. Today NearEdit can change a clip's volume, fade it, and
duck music under speech when the director scores a piece. It cannot
remove a hum, even out a voice, or promise that the export is as loud as
the platform expects. Viewers forgive a soft picture long before they
forgive bad sound.

## Design to start from

1. **One switch first: "Clean up voice"** on a clip — a fixed, tested
   chain: remove rumble (high-pass), reduce steady noise, tame harsh
   "s" sounds, even out level (gentle compression), then bring the clip
   to a standard loudness. Under it, for those who want them, the stages
   as separate settings with an amount each.
2. **Made once, as a file** — the derived-file pattern
   ([METHOD.md](../METHOD.md)): the cleaned sound is rendered by FFmpeg
   (`highpass`, `afftdn` — or `arnndn` with a model file fetched by an
   explicit install command, `deesser`, `acompressor`, `loudnorm` in two
   passes), cached by a key of the source and the settings, and the clip
   plays that file. This is what makes preview and render **the same
   sound**: a chain rebuilt live in the browser's audio graph would only
   resemble what FFmpeg renders.
3. **Loudness of each clip**, measured by a new step of the analysis
   that already runs on media (integrated loudness and true peak, stored
   in the sidecar — the only measuring code today is test tooling,
   `src/api/director/score/testing/measure.js`), shown in the inspector;
   "match loudness" across selected clips is then only a gain.
4. **Loudness of the whole programme at export**: a target (−14 LUFS for
   video sites, −16 for podcasts, −23 for broadcast, or none), applied
   by a two-pass `loudnorm` over the mixed sound with a true-peak
   ceiling, and the measured result written into the job's summary. The
   export dialog gains the choice ([brief 3](./03-export-formats.md)
   shares that dialog — build the control once).
5. **Ducking as an operation**, not only inside the director's score
   (`src/api/director/actions/score.js` has the logic): "duck this
   track under speech" writes ordinary volume keyframes from the
   transcript's words or the silence analysis.

## Nobody could hear

No session that worked on NearEdit could listen to anything. This
feature most of all needs ears. Until a person has listened:

- verify by measurement — noise floor before and after in a silent
  stretch, loudness and true peak against the target, spectra, no
  clipping, a transcriber's word error rate on the cleaned voice not
  worse than on the original;
- deliver before/after files for the owner to hear, and say plainly that
  the defaults were chosen by numbers and published guidance, not by ear.

## A cut

| Agent | Owns |
| ----- | ---- |
| `audio-core` | `src/utils/audioClean/**` (settings, key, state), `src/utils/edl/**` (block and operations, the duck operation), `src/api/audioClean/**` (the job), loudness in the analysis and the sidecar |
| `audio-render` | programme loudness in `src/api/render/**`, the job summary, `RENDER.md` |
| `audio-ui` | inspector part, badge, the meter in the inspector, the export choice |

Write `docs/app-spec/AUDIO.md` first.

## Acceptance

- A prepared voice with added hum, hiss and level jumps: each measured
  before and after; the numbers in the report.
- An export at −14 LUFS measures within half a unit of it, true peak
  under the ceiling, for a quiet and for a loud timeline.
- The cleaned clip plays the same file in the preview that the render
  mixes (prove it by key, and by comparing decoded samples).
- Changing a setting marks the clip out of date; nothing regenerates by
  itself more than once per description.
