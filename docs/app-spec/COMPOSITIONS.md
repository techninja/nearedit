# Compositions

Compositions are reusable mini-timelines that live inside a project and can
be dropped into any adaptation as a single clip. A logo sting, a beat-synced
clip switcher, a transition wipe, a 4-up camera layout — each is a fully
editable timeline at its own resolution, rendered into the parent frame as
if it were a media file, but always live and re-editable.

They sit alongside Adaptations in the project, not inside them.

## Data model

### In `project.json`

```json
{
  "compositions": [
    {
      "id": "comp_abc123",
      "name": "Logo sting",
      "path": "/abs/path/to/.nearedit/compositions/logo-sting.json",
      "resolution": "500x500",
      "fps": 30,
      "createdAt": "2026-11-30T20:00:00.000Z",
      "updatedAt": "2026-11-30T20:00:00.000Z"
    }
  ]
}
```

Each composition's EDL is a standard v3 EDL file stored at `path`, which
must lie inside the project folder or a registered `mediaFolder`. The
`resolution` and `fps` on the entry mirror the EDL and are updated on every
`PUT …/edl`.

Default storage: `.nearedit/compositions/<slugified-name>.json`, created by
the server on `POST /projects/:id/compositions`.

### Clip block — `composition`

A clip in an adaptation that embeds a composition:

```json
{
  "clipId": "clip_xyz",
  "sourceFile": "",
  "sourceIn": 0,
  "sourceOut": 3.6,
  "timelineStart": 20.0,
  "timelineEnd": 23.6,
  "composition": {
    "projectId": "6cf366c0-…",
    "compositionId": "comp_abc123"
  }
}
```

- `sourceIn`/`sourceOut` map into the composition's own timeline (same
  source-window semantics as every other clip).
- `clipKind` returns `'composition'` when `clip.composition?.compositionId`
  is set (checked before `generator`, after `element`).
- The compositor resolves the composition's EDL, renders it at
  `sourceIn + (time − timelineStart)` into an offscreen canvas at the
  composition's resolution, then composites that canvas into the parent
  frame using the clip's `transform`.
- Alpha is preserved — a composition with a transparent background
  composites over the tracks below it.

## API

| Method | Route | Notes |
| ------ | ----- | ----- |
| GET | `/projects/:id/compositions` | `{ data: Composition[] }` |
| POST | `/projects/:id/compositions` | `{ name, resolution?, fps? }` → `201 Composition`. Creates the EDL file. |
| PUT | `/projects/:id/compositions/:cid` | Shallow update of `name`, `resolution`, `fps` |
| DELETE | `/projects/:id/compositions/:cid` | Removes the entry; optionally deletes the file |
| GET | `/projects/:id/compositions/:cid/edl` | The composition's EDL (normalised v3) |
| PUT | `/projects/:id/compositions/:cid/edl` | Replace the EDL → `{ ok, compositionId, updatedAt }` |

The editor opens a composition via
`/project/:projectId/composition/:compositionId` — same stack as the
adaptation editor, same `EditorView`, different route param.

## UI — project page

A new `composition-tree` card sits below `adaptation-tree` in the left
column of the project page.

```
┌─ Compositions ──────────────────────── [+ New composition] ─┐
│  Reusable mini-timelines — a logo sting, a beat switcher,    │
│  a transition — that can be dropped into any adaptation      │
│  as a single clip.                                           │
│                                                              │
│  ▶  Logo sting          500×500  30fps   [edit] [delete]    │
│  ▶  Beat switcher      1920×1080  30fps  [edit] [delete]    │
└──────────────────────────────────────────────────────────────┘
```

- Each row opens the composition in the editor (same `EditorView`).
- "New composition" opens `composition-dialog` — name, resolution, fps.
- No nesting (compositions are flat, unlike adaptations).
- Component pattern: mirrors `adaptation-tree` / `adaptation-dialog`.

## UI — editor (dropping a composition into an adaptation)

- The Media tab lists compositions under a "Compositions" section alongside
  media files.
- Dragging one onto the timeline creates a composition clip.
- The clip renders its output in the preview and on the timeline thumbnail.
- Double-clicking a composition clip opens the composition in the editor
  (push onto the router stack, back button returns).
- "Slide media" (slip) adjusts `sourceIn`/`sourceOut` within the
  composition's duration — same as any other clip.

## Beat-switcher composition (first use-case)

A composition whose single video track contains clips arranged on beat
boundaries, driven by beat data from a nominated audio file. The
beat-switcher is not a new clip type — it is a composition built by a
wizard:

1. User picks an audio file (e.g. Lima.mp3) whose sidecar has `beats`.
2. User drags media into the composition's clip pool (shown as a panel
   inside the composition editor, or as a drop target on the timeline).
3. The wizard fills the video track with those clips trimmed to beat
   boundaries, cycling through the pool.
4. The result is an ordinary composition — every clip is editable, the
   beat grid is just how the cuts were placed.

The wizard lives in the composition editor as a "Beat sync" action in the
Director tab (no LLM needed — pure deterministic placement).

## Brand kit integration

A brand kit can ship compositions in a `compositions/` subfolder alongside
`kit.json`. When a kit is applied to a project, its compositions are
registered in the project's `compositions` array (copied into
`.nearedit/compositions/` or referenced in place, TBD). This replaces the
current pattern of baking logo stings into the kit as pre-rendered video.

## Implementation status

### Done

1. **Data + API** — `compositions` array in `project.json`, CRUD routes
   (`compositions.js`), EDL file read/write, `internal: true` flag for pool
   slots hidden from the project page.
2. **Project page UI** — `composition-tree` + `composition-dialog`,
   internal compositions filtered out.
3. **Editor route** — `composition-view.js`, CSS layout fixed with
   `:is(editor-view, composition-view)` selectors, back button returns to
   parent adaptation via `parentAdaptationId` in `ProjectState`.
4. **Clip embedding** — `composition` block in EDL, `clipKind`, compositor
   rendering in `drawClip.js` (recursive `drawFrame` into offscreen canvas
   at the composition's own resolution), drag-to-timeline from Create tab.
   Composition placed with `fit: 'contain'`; `sourceIn < 0` clamped to 0;
   background fill skipped (`opaque: false`) so fades and alpha work.
5. **Beat-switcher — pool UI** — `composition-inspector` shows pool slots
   with "Open in editor" / "Add slot". `paramsJson` string in `ProjectState`
   sidesteps Hybrids nested-object stripping.
6. **Beat-switcher — live preview** — `beatSwapSlotAt()` resolves the active
   pool slot and local time from beat data at render time. Browser host
   (`paintFrame.js`) fetches project composition entries and slot EDLs
   eagerly (all pool slots fetched as soon as entries load), samples upcoming
   beat slots within `VIDEO_PREROLL` lookahead. Inner clips prerolled even
   when `sourceIn` is negative. Server host (`env.js`) resolves slots
   synchronously via `readSidecar`. `compositor.js` acquires video slots for
   inner composition clips via `painter.compositionClips()`.
7. **Beat-switcher — Create tile** — synthetic `beat_swap` catalog entry
   under Auto Editor category, thumbnail via `beatSwapThumb()`, click/drop
   creates composition server-side then places clip.
8. **Beat tick marks** — `drawBeatTicks()` on audio clips in the timeline.
9. **Icon generator** — `icon.js` generator, `icon-nodes.json` build script,
   6 presets.
10. **Server-side render** — composition clips routed to canvas path;
    inner source files probed via `renderSources` (samples full clip
    duration to catch all beat-swap slots); inner footage frame windows
    translated to outer timeline frames in `collectCompositionMedia`.
11. **Beat-switcher — playback position** — `playMode` param
    (`continue` / `restart` / `random`); `beatSwapSlotAt` returns
    `{ compositionId, localTime }`; `_localTime` threaded through
    `compositionEdl` to `drawClip`.
12. **Cross-fade compositing fix** — `drawTrack` gives each clip its own
    surface during a cross-fade so clips composite independently against
    the background. `videoOpacity` now always applies `fadeOut` (no longer
    suppressed when a dissolve partner is present).
13. **Beat-switcher — transitions (runtime)** — all four transition modes
    work without requiring a rebuild step. `beatSwapFlash.js` computes
    transitions at render time from the beat grid:
    - `cut` — hard cut, no overlay (default).
    - `flash` / `dip` — `flashOverlayEdl()` synthesises a solid generator
      clip at the correct cosine-curved alpha each frame; rendered via
      `compositionOverlayEdl` host hook; `screen` blend for flash,
      `source-over` for dip. Verified in preview and server render.
    - `dissolve` — `dissolveTransition()` returns the incoming slot EDL +
      localTime + alpha (linear ramp over `transitionDuration` leading into
      each beat); rendered in `drawSource` by compositing incoming on top
      of outgoing at the dissolve alpha. Verified in preview.
    Both hooks (`compositionOverlayEdl`, `compositionDissolve`) implemented
    in browser host (`paintFrame.js`) and server host (`env.js`).
14. **Beat-switcher — inspector params** — `composition-inspector` renders
    a `<param-form>` for all beat-swap fields (transition, playMode, order,
    stutter, etc.); changes saved to API and optimistically reflected in
    `ProjectState`. Pool read from raw `params` (not `resolveBeatSwapParams`
    which drops unknown keys).
15. **Editor breadcrumb + back button** — `parentAdaptationId`,
    `parentAdaptationName`, `parentClipName` stored in `ProjectState` and
    as router-tracked properties on `composition-view` (persisted in
    `history.state`). Back button returns to the parent adaptation. Breadcrumb
    shows full four-level path: Project / Adaptation / Clip / Composition.
    Navigation uses `router.url(CompositionView, params)` so state survives
    browser back/forward.

### Not yet done

- **Double-click to open** — double-clicking a composition clip in the
  timeline should open the composition editor.
- **Preroll buffer for slow sources** — 4K native files inside pool slots
  decode slowly; a rendered frame buffer (render-ahead, store `ImageBitmap`s,
  play from store) would fix smooth playback. Spec separately.
- **Brand kit integration** — kit compositions registered on apply.

## Render pipeline — composition clips

Composition clips are routed to the canvas path by `clipNeeds` in
`route.js` (pushes `'composition'` as a canvas reason). The canvas path
handles them via recursive `drawFrame`. Inner source files are collected
by `renderSources` (samples across the clip's duration to catch all
beat-swap slots) and probed before the render starts. Inner footage frame
windows are translated from composition-local time to outer timeline frames
in `collectCompositionMedia` so `footage.advance(at)` delivers the right
frame at the right moment.

Key behaviours:

- `drawFrame` takes an `opaque` parameter (default `true`). Compositions
  rendered as clips pass `false` so the background fill is skipped and
  fades work correctly against a transparent surface.
- `drawClip` forces `fit: 'contain'` for composition clips so a 900×900
  composition in a 1920×1080 frame is not cropped.
- `sourceIn < 0` on a composition clip is clamped to 0 — negative source
  offsets have no meaning for compositions.
- Transitions are applied in `drawSource` via two `HostEnv` hooks:
  `compositionOverlayEdl` (flash/dip) and `compositionDissolve` (dissolve).
  Both are implemented in the browser host (`paintFrame.js`) and server
  host (`env.js`). No rebuild step is required.

## Beat-switcher — playback position (`playMode`)

`beatSwapSlotAt` now returns `{ compositionId, localTime }` instead of
just the ID. `localTime` is computed according to `params.playMode`:

| Value | Behaviour |
| ----- | --------- |
| `continue` | Accumulates time across all previous visits to this slot — resumes where it left off |
| `restart` | Always starts from `t = 0` each time the slot is activated |
| `random` | Jumps to a seeded-random offset each visit; deterministic per beat index so scrubbing is stable |

`localTime` is stored on the returned EDL object as `_localTime` and read
by `drawClip` in place of the standard `sourceIn + (time − timelineStart)`
calculation.

## Beat-switcher — transitions

All four transition modes are computed at render time from the beat grid
by `beatSwapFlash.js` — no rebuild step is needed.

| Mode | Behaviour |
| ---- | --------- |
| `cut` | Hard cut at each beat. No overlay. |
| `flash` | `flashOverlayEdl()` synthesises a white solid generator clip at cosine-curved alpha, composited with `screen` blend. Peaks on the beat, fades over `transitionDuration`. |
| `dip` | Same as flash but black solid, `source-over` blend. |
| `dissolve` | `dissolveTransition()` returns the incoming slot EDL + localTime + alpha (linear 0→1 over `transitionDuration` leading into the beat). `drawSource` composites incoming on top of outgoing at that alpha. |

The `HostEnv` interface has two hooks:

- `compositionOverlayEdl(clip, doc, time)` — returns a synthetic EDL for
  flash/dip, or null.
- `compositionDissolve(clip, doc, time)` — returns
  `{ edl, localTime, alpha }` for dissolve, or null.

Both are implemented in the browser host (`paintFrame.js`) and server
host (`env.js`).
