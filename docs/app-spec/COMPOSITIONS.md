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
   at correct `outWidth/outHeight`), drag-to-timeline from Create tab.
5. **Beat-switcher — pool UI** — `composition-inspector` shows pool slots
   with "Open in editor" / "Add slot". `paramsJson` string in `ProjectState`
   sidesteps Hybrids nested-object stripping.
6. **Beat-switcher — live preview** — `beatSwapSlotAt()` resolves the active
   pool slot from beat data at render time. Browser host (`paintFrame.js`)
   fetches project composition entries and slot EDLs, samples upcoming beat
   slots within `VIDEO_PREROLL` lookahead. Server host (`env.js`) resolves
   slots synchronously via `readSidecar`. `compositor.js` acquires video
   slots for inner composition clips via `painter.compositionClips()`.
7. **Beat-switcher — Create tile** — synthetic `beat_swap` catalog entry
   under Auto Editor category, thumbnail via `beatSwapThumb()`, click/drop
   creates composition server-side then places clip.
8. **Beat tick marks** — `drawBeatTicks()` on audio clips in the timeline.
9. **Icon generator** — `icon.js` generator, `icon-nodes.json` build script,
   6 presets.

### Not yet done

- **Server-side render of composition clips** — the FFmpeg render pipeline
  (`src/api/render/`) has no handling for `kind === 'composition'`. A
  composition clip in an adaptation causes a "Cannot read source file" error
  at render time. The fix is to pre-render each composition to a temp video
  file (or render it frame-by-frame through the canvas path) before the
  main encode. See § Render below.
- **Back-button history** — navigating back from a composition slot editor
  to the parent adaptation editor doesn't always restore the correct state.
- **Preroll buffer for slow sources** — 4K native files inside pool slots
  decode slowly; a rendered frame buffer (render-ahead, store `ImageBitmap`s,
  play from store) would fix smooth playback. Spec separately.
- **Brand kit integration** — kit compositions registered on apply.
- **Double-click to open** — double-clicking a composition clip in the
  timeline should open the composition editor.

## Render pipeline — composition clips

The render pipeline (`src/api/render/`) currently handles: video, audio,
image, title, generator, element, cutout. It does not handle `composition`.

The correct approach for the server render:

1. **Pre-render pass** — before the main encode, walk the EDL for
   composition clips. For each unique `compositionId`, render the
   composition's EDL to a temp MP4 in `workDir` using the existing canvas
   render path (`parts.js` / `canvas/`). For beat-swap compositions, render
   each pool slot separately and stitch them at the beat boundaries (or
   render the full beat-swap duration as one pass using `beatSwapSlotAt` to
   pick the right slot per frame — the canvas path already does this via
   `env.compositionEdl`).
2. **Substitute** — replace each composition clip in the EDL with a video
   clip pointing at the pre-rendered temp file, same `sourceIn`/`sourceOut`.
3. **Main encode** — proceeds as normal with no composition clips remaining.

Alternatively, the canvas render path already handles composition clips
correctly (it calls `drawFrame` recursively). The issue is only in the
FFmpeg path. Segments that contain composition clips could be forced onto
the canvas path by `segmentRules.js` — the simplest fix.

The canvas path is already used for segments with text, generators, effects
and keyframes. Adding `'composition'` to that condition in `segmentRules.js`
would make composition clips render correctly with no other changes.
