# Brief 10 — Smaller Items, by Area

Things found while building and verifying that are each too small for a
brief of their own. None blocks use. "Report" means the report of the
agent that built the area; those reports lived in the building session's
scratch space and are summarised here.

## Sound and music

- **Nobody has heard any of it** — see
  [REAL-MACHINE.md](../REAL-MACHINE.md) § Listen. Expect levels and a few
  effects to want changing once someone listens.
- **A brand kit cannot carry its own sting.** The brand pass always uses
  the built-in `sting` effect in the kit's key; NearEdit's own kit cannot
  use its audio logo (`examples/logo-sting/sound.js`). Wanted: `sounds`
  in a kit's tokens (a sting, a whoosh), used by
  `src/utils/director/brand/passSound.js`.
- **A motion piece with a named theme uses the theme's key, not the
  kit's** (`src/api/director/actions/motion.js`); a motion piece followed
  by Apply brand can therefore hold two keys.
- `insertMusicClip` has no `intent` option: a sound effect's `intent:
  'sfx'` is set by the callers.
- A sound effect's settings (pitch, brightness, length) have no controls
  in the editor; they exist in `sfxSong(id, settings)`.
- The example `made-from-nothing` is silent for its last second and a
  half.
- The NearEdit kit's logo wipe is one element; the animated logo is
  three clips tied by the cursor bar. A stinger element that draws that
  needs the element language to grow (next item).

## Brand kits and the element language

- An element design cannot hold free paths, groups, per-corner radii, or
  an SVG as a kit's logo (found while drawing NearEdit's own logo as a
  kit).
- Element clips of a built-in kit read "out of date" once after an
  upgrade that changed the kit's revision; one click updates them.
- Kits are folders; there is no zip import or export, and no editor for
  element designs (JSON by hand).

## Themes

- **Derived values proposed by the colour clean-up, not built** — the
  stylesheets find these inks by rule (`lab(from …)`) meanwhile:
  `--color-on-playhead`; `--color-marked` with `--color-on-marked`, and
  the same pair for found words; `--color-shadow`;
  `--color-text-disabled` (would replace `--opacity-dim` in about 17
  rules). Contrast rules to add to the model: quiet text on the strong
  fill; status colours on the quiet fill; the marker as an icon on the
  surface (2.8:1 in Midnight); snap lines on a lane (2.0–2.8:1 in light
  themes).
- Field borders stand at 1.2–1.8:1 except in High contrast. Disabled
  controls in imported schemes stand just under 3:1.
- `THEMES.md` § Roles says the snap colour marks "the word being said";
  the stylesheet uses the playhead's colour. One of the two is wrong.
- No theme editor: colours are changed in a file, or by importing a
  scheme. The theme shortcut works in the editor only.
- Windows' forced-colours mode is not handled. No screen reader was run.
- Not looked at in every theme: an effect dragged onto a clip, step
  reordering in the web editor, keyframe dragging, drop zones, the
  edge-trim bracket, ripple arrows, form validation messages.

## Found pictures and credits

- Unsplash, Pexels and Wikimedia were never exercised live from the
  interface, nor any provider's real "slow down" answer
  ([STOCK-SETUP.md](../../app-spec/STOCK-SETUP.md)).
- A found still added from the media bin (not from the search panel)
  gets its credit but no slow move.
- "n hidden" cannot say whether a result was hidden for its licence or
  its shape: the providers do not report which.
- Copying a picked picture shows a moving bar, not a percentage.
- Dragging a result to the timeline relies on the timeline stage's
  overlay drop (`src/utils/stockUi/drag.js`) — fragile if that changes.

## Generated clips

- **No real generator has run any of it** — see
  [GENERATE-SETUP.md](../../app-spec/GENERATE-SETUP.md) and
  [REAL-MACHINE.md](../REAL-MACHINE.md) § 2. The shipped `still` workflow
  was written from documentation; the import fixtures are converted
  templates, not exports from a running ComfyUI.
- "The look can borrow words from the brand kit" is not built, below the
  interface or in it.
- A Generate request cannot be dragged to the timeline (it lands at the
  cursor); there is no entry in the timeline's right-click menu.
- A video take shows one frame in the takes strip and cannot be played
  there. With generated clips of different kinds selected, the inspector
  shows those of the first one's kind.
- The export dialog gives one reason when pictures and narration are
  blocked for different reasons.
- Generated files are not listed in the media bin. A start picture
  uploaded to ComfyUI stays in its input folder.
- By design, and worth knowing: an undo that goes back past the moment a
  take arrived gets the take put back; a prompt is taken when its box
  loses the keyboard (`Ctrl+Enter` takes it and generates).

## Narration

- Unheard, like all sound: the worker removes everything under 20 Hz and
  levels every take to about −23 LUFS — both chosen by measurement.
- Not run anywhere: the OpenAI-style engine against a real server; the
  macOS (`say`) and Windows voices (the Windows speed mapping is an
  assumption).
- The built-in engine's Python library brings `phonemizer` and
  `espeak-ng`, which are **GPL-3.0**. Nothing of them is in this
  repository — the user's `pip` installs them and the worker runs as a
  separate program — but the owner should decide how the README says it.
- Numbers and symbols are read literally ("$5" → "dollar five"); a
  text-normalising step before the engine would fix the common cases.
- 41 of the model's 54 voices are offered (Japanese and Mandarin need
  another phonemizer). Languages other than English were barely tried.
- Each paragraph starts Python and loads the model again (about a
  second); a worker that stays running would make long scripts quicker.
- A take keeps the word timings it was made with; setting up a
  transcriber later does not re-time it.
- `nearedit validate` prints one warning for each narration clip whose
  length differs from its take's.
- Narration that follows closely (within a second) moves when a take
  changes length, even with ripple off; the one-second threshold is a
  judgment.

## Captions, cutout, web clips

- Captions: one style a timeline, always centred, no dragging in the
  preview; they follow the transcriber's timing.
- Cutout: the Docker image has no Python for it; the small model goes
  wrong on hair, hands and a second person.
- Web clips: video and WebGL inside a page are not stepped with the
  recording; a link that opens a new tab is not followed; exercised on
  Linux only.

## The director

- Actions that talk to a language model were tested against fakes that
  speak the wire formats, never against a model
  ([REAL-MACHINE.md](../REAL-MACHINE.md) § 5).
- The brand pass's tests pin its summary sentence, so the sounds it adds
  are not named in the summary.

## Later, larger ideas that were discussed

Colour look-up tables (a 3D LUT in a Canvas 2D compositor is per-pixel
work in script: decide between that, WebGL, and doing it only in FFmpeg —
parity is the question); multicam and syncing clips by their sound;
automatic reframing from wide to tall (the tracker of
[brief 5](./05-tracking-censor.md) and the person matte both know where
the subject is); translating captions; stabilisation (FFmpeg's
`vidstab`, as a derived file); a plugin interface for effects.
