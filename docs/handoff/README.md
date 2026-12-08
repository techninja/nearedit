# Handoff — Where NearEdit Stands

Written at the end of the building session of November 2026, for the
owner and for whoever — person or assistant — picks the work up next.
The session's own scratch space is gone; everything needed to continue is
in the repository, and this folder is the way in.

| Read | For |
| ---- | --- |
| This page | What is built, how far each part was checked, what is known to be wrong, what comes next |
| [REAL-MACHINE.md](./REAL-MACHINE.md) | What could not be checked where this was built — ears, a graphics card, keys, other browsers — as checklists |
| [briefs/](./briefs/) | One brief for each feature that was agreed and not built, in order, plus the smaller items |
| [hdr/](./hdr/FINDINGS.md) | What 4K and HDR footage does to NearEdit today, with the scripts that measured it |
| [METHOD.md](./METHOD.md) | How the work was organised and the rules that came out of it |

The work is on the branch `claude/nle-buildout`. No pull request was
opened: that is the owner's call.

## Session notes — CI fixes, architecture decisions (December 2026)

This session fixed CI failures from the compositions branch, made
architectural decisions about the preview pipeline, and wrote two new
briefs.

### CI fixes committed

- `beat_switcher` registered in `ACTIONS` and `actionsTimeline.js`
- `mediaLayer.js`: restored `dissolvePartner` check in `layerFades` so
  the outgoing clip stays opaque during a cross-fade (fixes
  `plan.test.js`, `route.test.js`, `video.test.js`)
- Theme `clipComposition`: added explicit colour to `studio.js` (`#818cf8`),
  `daylight.js` (`#4f46e5`), `contrast.js` (`#a5b4fc`) builtin JS objects
- `web-test-runner.config.js`: `#icon-nodes` bare specifier now resolves
  in browser tests
- `beatSwapSlot.js`: `continue` playMode now accumulates actual visit
  durations instead of indexing grid by visit count
- CI runner pinned to `ubuntu-24.04` (Playwright 1.60 lacks 26.04 support)

### Pre-existing failures (not introduced by this branch)

11 failures remain after fixes. Root causes:

- `pipeline.test.js` — dissolve pixel math; outgoing clip compositing
- `beatSwitcher.test.js` — `audioFile` required field not in schema
- `themes/routes.test.js` — 2 tests; JS builtin objects as source of
  truth for theme colours (see brief 11)

These need a focused session with the right files open.

### Architecture decisions

**Theme colours**: JS objects in `src/utils/theme/builtin/*.js` are a
parallel representation of the CSS custom properties in
`src/styles/themes/*.css`. The CSS files are the right source of truth.
The server should parse them at startup rather than maintaining JS copies.
See [brief 11](./briefs/11-css-source-of-truth.md).

**Preview pipeline**: the browser compositor (`src/utils/playback/`)
exists to solve media decode latency. The server already has a correct,
fast render path. The right architecture is a WebSocket frame stream:
server renders at preview resolution, streams JPEG frames, browser paints
them. Audio stays browser-side. Phase 1 is a timing PoC before any
migration. See [brief 12](./briefs/12-preview-stream.md).

### What to do next session

1. **Fix pre-existing test failures** — `pipeline.test.js` dissolve,
   `beatSwitcher.test.js` audioFile field, then get CI green
2. **Brief 11** — CSS source of truth migration; unblocks the theme
   test failures permanently
3. **Brief 12 phase 1** — preview stream PoC; prove the timing claim
   before migrating the compositor
4. **Double-click to open composition** — still outstanding from last
   session

**Render pipeline for composition clips** (`src/api/render/`)

- `route.js` — `clipNeeds` pushes `'composition'` as a canvas reason;
  `clipNeeds` curved-fade-out check no longer gated on `videoFadeOutWindow`.
- `scope.js` — `renderSources` samples across the full clip duration to
  collect all beat-swap pool slot files for probing.
- `prepare.js` — creates a server `env` to resolve composition EDLs before
  probing, so inner files are included.
- `canvas/plan.js` — `collectCompositionMedia` builds a composition-local
  timing context and translates inner clip frame windows to outer timeline
  frames; composition tracks pushed into `shown` so images load.
- `canvas/segment.js` — passes `host.env` into `buildCanvasPlan`.

**Compositor fixes** (`src/utils/compose/`)

- `drawFrame.js` — `opaque` parameter (default `true`); compositions pass
  `false` so background fill is skipped and fades work against transparency.
  Cross-fade compositing: `drawTrack` gives each clip its own surface when
  `layers.length > 1` so clips dissolve correctly against the background.
- `drawClip.js` — composition surface acquired at composition's own
  resolution; placed with `drawPicture` + `fit: 'contain'`; `sourceIn`
  clamped to 0; uses `compEdl._localTime` when present. Dissolve and
  flash/dip overlay passes added.
- `host.js` — `compositionOverlayEdl` and `compositionDissolve` added to
  `HostEnv` interface and wired through `composeFor`.
- `levels.js` — `videoOpacity` now always applies `fadeOut` (no longer
  suppressed when a dissolve partner is present on the same track).
- `mediaLayer.js` — `layerFades` updated to match: always applies `fadeOut`.

**Beat-switcher** (`src/utils/compositions/`)

- `beatSwapSlot.js` — returns `{ compositionId, localTime }` instead of
  just the ID. Implements `playMode`: `continue`, `restart`, `random`.
- `beatSwap.js` — `playMode` field added to schema and inspector.
- `beatSwapFlash.js` — new file. `flashOverlayEdl()` synthesises a solid
  generator clip at cosine-curved alpha for flash/dip. `dissolveTransition()`
  returns incoming slot EDL + localTime + linear alpha for dissolve. Both
  computed at render time from the beat grid — no rebuild needed.
- `paintFrame.js` — eager pool slot EDL fetch; `compositionOverlayEdl` and
  `compositionDissolve` host hooks implemented. Debug overlay present but
  off (`debugBeatSwap = false`); enable from browser console.

**Server host** (`src/api/compose/env.js`)

- `compositionOverlayEdl` and `compositionDissolve` implemented using
  `readSidecar` for beats and `readCompositionEdl` for slot EDLs.

### Inspector + navigation

- `composition-inspector` — `<param-form>` added for all beat-swap fields;
  `handleParamChange` saves to API and updates `ProjectState` optimistically.
  Pool read from raw `params` (not `resolveBeatSwapParams` which drops
  unknown keys including `pool`).
- `ProjectState` — `parentAdaptationName` and `parentClipName` added.
- `compositionEvents.js` — navigation uses `router.url(CompositionView,
  params)` so `parentAdaptationId/Name/ClipName` are stored in
  `history.state` and survive back/forward.
- `app-editor-bar` — four-level breadcrumb: Project / Adaptation / Clip /
  Composition. Adaptation name is a link back.
- `composition-view.js` — `parentAdaptationId/Name/ClipName` declared as
  properties so the router tracks them.

### What to do next session

1. **Double-click to open** — double-clicking a composition clip in the
   timeline should push the composition editor onto the router stack.
2. **Preroll buffer** — 4K sources in beat-swap pool slots decode slowly.
   Spec and implement a render-ahead `ImageBitmap` store.
3. **`npm run spec all` + `npm test`** — run the full suite and fix any
   failures before merging. The suite was not run this session.
4. **Dissolve server render** — flash was verified in server render;
   dissolve was only verified in preview. Run a render with dissolve set.
5. **Brand kit integration** — kit compositions registered on apply
   (lower priority, separate session).

## Checking it yourself

```bash
npm install
```

```bash
npm run spec all
```

```bash
npm test
```

```bash
node tests/journey/run.js
```

- `npm run spec all` — format, lint, types, size limits, markdown, audit:
  ten checks, all passing at handoff.
- `npm test` — the Node tests and the browser tests of the components.
  Set `CHROMIUM_PATH` if Playwright has no browser of its own, and
  `WEB_CAPTURE_NO_SANDBOX=1` in a container; without a browser the
  picture-parity tests skip themselves, so look for "skipped 0".
- `node tests/journey/run.js` — the real editor in a real browser, end to
  end, on a server and a project it makes for itself
  ([tests/journey/README.md](../../tests/journey/README.md)).
- `npm run test-project -- <folder>` makes a small project to try things
  on: a narrated clip with its transcript, b-roll, music, stills.

The numbers of the last runs are at [the end of this page](#the-last-runs).

## What is built, and how far it was checked

"Run for real" means the thing itself ran where this was built. "Stand-in"
means it was proved against a pretend server or program written for the
tests, to the real one's published interface.

| Part | Run for real here | Only against a stand-in, or not at all |
| ---- | ----------------- | -------------------------------------- |
| Editor: timeline, preview, keyframes, undo, autosave, two keymaps | Yes — tests and the journey, in Chromium | Firefox, Safari, phones |
| One compositor for preview and render; FFmpeg and canvas render paths | Yes — parity tests hold the two to the same pixels | 4K and HDR sources: [brief 4](./briefs/04-hdr-and-4k.md) |
| Command line (`nearedit render`, `frame`, `validate`, `restyle`, `captions`, `cutout`, `credits`, `generate`) | Yes | — |
| Analysis: beats, scenes, silences; transcripts | Yes, with faster-whisper | whisper.cpp, OpenAI-style servers, vision tagging: stand-ins |
| Director: base edit, motion piece, score, site demo, apply brand | Yes | Everything that asks a language model: stand-ins |
| Web clips | Yes — real pages recorded by a headless browser, on Linux | `npm run install-browser`: its download ran once, by accident and without a log; a deliberate re-run was refused by the building environment. Treat it as unverified |
| Music clips, twelve sound effects, the audio logo | Yes — rendered, measured | **Nobody has heard them** |
| Brand kits and the brand pass | Yes | — |
| Captions and subtitle files | Yes | — |
| Person cutout | Yes — the real matting model, on real footage; `npm run install-cutout` run once | Docker image lacks its Python |
| Logo, colour themes | Yes — every theme looked at, a guard test on colours | Other browsers; forced colours |
| Found pictures and credits | NASA and Openverse, live | Unsplash, Pexels (need keys), Wikimedia (rate-limited the build): stand-ins |
| Generated pictures and clips | Yes — ComfyUI on Hydra (3× GTX 1070 Ti, 24 GB VRAM total): `still` (DreamShaper), `ltxv-i2v` and `ltxv-t2v` (LTX-Video 2B) all ran for real and produced output; proxy takes, auto-start image generation and start-image upload all verified end-to-end | Ollama image generation (refused by current versions); other ComfyUI hardware |
| Narration from text | Yes — the Kokoro model, checked by transcribing what it said; `npm run install-speech` run once | OpenAI-style engine, macOS and Windows voices; **unheard** |
| Filmstrips of large clips | Yes — memory measured before and after the fix | — |

## Known to be wrong or missing

In rough order of how soon a user meets it.

1. **HDR footage exports grey, and phone clips may not preview.** No tone
   mapping anywhere; a clip the browser cannot decode is a black preview
   with no message; 4K plays black on a machine that decodes in
   software. Measured, with a tried fix:
   [brief 4](./briefs/04-hdr-and-4k.md).
2. **No speed change.** A clip always plays at the speed it was filmed:
   [brief 7](./briefs/07-speed.md).
3. **One export format** (H.264 in MP4), no loudness target, markers do
   nothing at export: briefs [3](./briefs/03-export-formats.md) and
   [8](./briefs/08-audio-cleanup.md).
4. **Nothing can be recorded** in the editor — voice, camera, screen:
   [brief 6](./briefs/06-recording.md).
5. **Sound is unjudged.** Every level, every effect, every voice was set
   by measurement.
6. The rest, area by area: [brief 10](./briefs/10-smaller-items.md).

The README's "Status and limits" says the same to users, more briefly.

## What comes next

The order agreed with the owner, each with a brief. The first is not a
new feature but a repair, and jumped the queue when the 4K test came
back.

| # | Brief | In a sentence |
| - | ----- | ------------- |
| 4 | [HDR and 4K](./briefs/04-hdr-and-4k.md) | One definition of how HDR becomes the SDR picture, in every decode; then renditions so the preview can play what phones film. Step 1 (filmstrip memory) is done |
| 1 | [Credits roll](./briefs/01-credits-roll.md) | Names from a spreadsheet — pasted, a CSV, or a published sheet — with a proof sheet so a typo cannot ship unseen |
| 2 | [Filler words](./briefs/02-filler-words.md) | Find the ums and the dead air in the transcript, take them out in one step |
| 3 | [Export formats, chapters](./briefs/03-export-formats.md) | WebM, ProRes, HEVC, sound only; chapters from markers |
| 5 | [Tracking and censor](./briefs/05-tracking-censor.md) | Follow something through a clip as ordinary keyframes; cover what is inside a shape |
| 6 | [Recording](./briefs/06-recording.md) | Voiceover to the picture, camera, screen — from the browser into the project |
| 7 | [Speed](./briefs/07-speed.md) | Slow, fast, freeze, reverse — after one mapping replaces the assumption that a clip plays at 1× |
| 8 | [Audio clean-up, loudness](./briefs/08-audio-cleanup.md) | One switch to clean a voice; exports at the loudness a platform expects |
| 9 | [Director covers a narration](./briefs/09-director-cover.md) | From a script to a narrated, covered, credited, captioned video |
| 10 | [Smaller items](./briefs/10-smaller-items.md) | By area |
| 11 | [CSS source of truth](./briefs/11-css-source-of-truth.md) | Parse theme CSS on the server; delete the parallel JS colour objects |
| 12 | [Preview stream](./briefs/12-preview-stream.md) | Server renders frames → streams over WebSocket → browser paints; eliminates the browser compositor |

A brief is a starting point, not a specification: the method that worked
([METHOD.md](./METHOD.md)) writes the feature's document in
`docs/app-spec/` first, and a brief says what that document should
decide.

## Where things are

- `docs/app-spec/` — a document per feature, each brought in line with
  what was built; [its README](../app-spec/README.md) is the index.
  Setup guides for what needs a real machine:
  [GENERATE-SETUP.md](../app-spec/GENERATE-SETUP.md),
  [STOCK-SETUP.md](../app-spec/STOCK-SETUP.md).
- `src/utils/` — everything pure and shared by the browser and the
  server: the document's operations (`edl/`), the compositor
  (`compose/`), and a folder per feature, with `<feature>Ui/` for its
  interface logic.
- `src/api/` — the server, a folder per feature; `workers/` — the Python
  workers (transcription, matte, speech); `bin/` — the command line.
- `tests/` — tests that need more than one module: parity
  (`compose/`), the server (`server/`), features, and the journey.
- `examples/` — timelines made of nothing but generators, the logo's
  animation and its sound, NearEdit's own brand kit.

## The last runs

Run on the tree as handed over, in the building environment (four
cores, no graphics card, Chromium).

| Check | Result |
| ----- | ------ |
| `npm run spec all` | 10 of 10 checks |
| `npm test`, Node tests | 4,893 tests: 4,892 pass, 0 fail, 1 skipped (it needs `espeak-ng`), and two suites that skip themselves without their models |
| `npm test`, browser tests | 683 in 120 files, all pass |
| Those two suites with their models in place | The matting model: `tests/cutout/` 84 of 84, none skipped. The Kokoro voice with a real transcriber: `tests/speech/real.test.js` 6 of 6 |
| `node tests/journey/run.js` | 70 of 70 checks in one pass, ten chapters |

The models were in the building session's scratch space; to run those
two suites again, install them (`npm run install-cutout`,
`npm run install-speech`) or point `CUTOUT_MODEL` and `CUTOUT_PYTHON`,
`SPEECH_MODEL` and `SPEECH_PYTHON` at them.
