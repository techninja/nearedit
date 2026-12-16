# Brief 5 — Follow Something in the Picture, and Cover It

**Agreed with the owner; not built.**

## Why

The owner: "some kind of basic 'track this image/censor to this visual
shape over time in x/y space on the clip' is going to be a general
expectation considering tiktok has a realtime filter for it."

Two features that share one engine: **a tracker** (where is this thing in
every frame?) and **a censor** (hide what is inside this shape). The
tracker also serves pinning a title or a picture to something that moves.

## Design agreed

1. **Tracking writes ordinary keyframes.** No new kind of animation: a
   tracker job follows a region through a clip's frames and writes keys
   on whatever was asked to follow it — a clip's `transform.x` /
   `transform.y` / scale, or the position and size of an effect's shape.
   Keys are thinned (a straight run needs two), editable like any others,
   and a person can correct one frame and track onward from there.
2. **The censor is an effect** (`docs/app-spec/EFFECTS.md`): a shape
   (rectangle or ellipse, feathered) and what happens inside it —
   pixelate, blur, a solid bar — drawn by the shared compositor, so
   preview and render agree. Its shape's parameters are keyframable.
   Several on one clip.
3. **In the preview**: draw a box on the thing; *Track forward* /
   *Track back*; progress on the clip; the path shown as a trail; a
   frame where the tracker was unsure is marked, and the job stops there
   instead of drifting.
4. **Faces without drawing**: an optional detector, run as a worker like
   the person cutout (`workers/`, an explicit `npm run install-…`, a
   status that says what is missing) → "cover every face" places one
   censor per face track. Optional; the tracker must work without it.

## The tracker itself

Start simple and measured: template matching on reduced frames
(normalised cross-correlation in a search window around the last
position, with the template refreshed slowly), in the server from frames
FFmpeg decodes — no new dependency. Then measure on real footage: a face
turning, something leaving the frame, a cut inside the clip (stop at
scene changes — the analysis knows them). If that is not good enough, a
small tracking model through `onnxruntime` in the worker is the next
step; decide on numbers, not on taste.

## A warning the interface must carry

A censor that slips for three frames has not censored anything. The
feature must never suggest certainty: show the frames where confidence
was low; offer "grow the shape by n %"; and the export dialog names
clips whose tracks have unreviewed low-confidence stretches. Hiding a
face is not anonymising a person — say so in the documentation.

## A cut

| Agent | Owns |
| ----- | ---- |
| `track-core` | `src/utils/track/**` (matching, thinning, confidence), `src/api/track/**` (the job), tests with synthetic moving targets of known position |
| `censor-engine` | the effect in `src/utils/compose/**` and its parity tests, `EFFECTS.md` |
| `track-ui` | the preview overlay's box and trail (a component of its own beside `preview-overlay`), inspector part, badge, export note |
| `faces` (optional, later) | `workers/face_detect.py`, `src/api/track/faces*.js`, the install script |

Write `docs/app-spec/TRACK.md` first.

## Acceptance

- Synthetic clips where the truth is known (a patch moved along a known
  path over noise, with scale change, with a short occlusion): mean and
  worst error in pixels, per case.
- Real footage (public-domain; never committed): a contact sheet of the
  censor over the subject every half second — looked at, every cell.
- Parity for the effect; a render of a tracked censor equals the preview.
- Stops at a scene cut; stops when the target leaves; a corrected frame
  re-tracks only what follows.
