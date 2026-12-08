# Session: Compositions — Step 4 (Clip Embedding)

## Context

NearEdit is a browser-based Vegas-style video editor at
`/home/techninja/web/nearedit`, Node 24, no build step, plain ES modules.
Full spec: `docs/app-spec/COMPOSITIONS.md`. Read it before starting.

## What was working at end of last session

- Steps 1–3 complete and green (162 tests passing)
- `POST /projects/:id/compositions` creates a composition with a blank EDL on disk
- `/editor/:projectId/composition/:compositionId` opens the composition in the
  full editor via `composition-view.js` (its own hybrids component, separate from
  `editor-view.js` — the router does not support multiple URLs per component)
- `composition-tree` card on the project page lists compositions, links to the
  editor, and has New/Edit/Delete
- `beat_switcher` director action registered and tested (7 tests) — fills a
  composition's video track with clips cycled on beat boundaries
- `ProjectState` has `compositionId: ''` — set when a composition is open,
  empty when an adaptation is open
- Editor bar shows "Composition" chip and hides Export when `compositionId` is set

## What to build this session

**Step 4: Clip embedding** — drop a composition onto an adaptation's timeline
as a single clip; it renders its output into the parent frame.

### 4a. `clipKind` — add `'composition'` return value

File: `src/utils/edl/clipKind.js`

Add a check **before** `generator`, **after** `element`:

```js
if (clip.composition?.compositionId) return 'composition';
```

### 4b. EDL clip shape — `composition` block

File: `src/utils/edl/factory.js` → `createClip`

Add `composition: null` to the default clip shape (alongside `generator`,
`text`, `transform`). The block when set:

```json
{
  "projectId": "6cf366c0-…",
  "compositionId": "comp_abc123"
}
```

### 4c. EDL normalisation / validation

- `src/utils/edl/normalize.js` — pass `composition` through (like `generator`)
- `src/utils/edl/validate.js` — accept `composition` block (object or null)
- `src/api/projects/edlGuard.js` — allow `composition` block on clips

### 4d. Media bin — Compositions section

File: `src/utils/media/binParts.js` (or wherever the bin sections are built)

- Read `projectPageState` (or `ProjectState`) for the project's compositions list
- Render a "Compositions" section below the media list
- Each row is draggable with `MEDIA_DRAG_TYPE` payload shaped like a
  `MediaItem` but with `type: 'composition'` and `filePath: ''`,
  plus a `composition: { projectId, compositionId }` extra field

The drag payload needs to carry enough for `insertMediaItem` (or a new
`insertCompositionClip` command) to place it on the timeline.

### 4e. Insert command — `insertCompositionClip`

File: `src/utils/commands/insert.js`

New export `insertCompositionClip(composition, at)`:

- `composition` = `{ id, name, projectId, resolution, fps, duration? }`
- Calls `editAndSelectNew` with a doc mutation that pushes a clip with
  `composition: { projectId, compositionId: composition.id }` onto the
  first unlocked video track at `at.playheadPosition`
- `sourceOut` defaults to the composition's duration (or a fallback of 5s)

### 4f. Compositor — render a composition clip

File: `src/api/compose/renderFrame.js` (and/or `env.js`)

When `clipKind(clip) === 'composition'`:

1. Resolve the composition's EDL from `project.compositions` (already in
   memory via the project file)
2. Read the EDL from disk (`readCompositionEdl`)
3. Render it at `sourceIn + (time − timelineStart)` into an offscreen canvas
   at the composition's resolution
4. Composite that canvas into the parent frame using the clip's `transform`
   (same as an image or generator clip)

This is the hardest part. Read `src/api/compose/renderFrame.js` and
`src/api/compose/env.js` carefully before touching them.

### 4g. Timeline thumbnail

The timeline draws a thumbnail for each clip. For a composition clip it
should show the composition name (like a placeholder) until a real thumbnail
is available. Check `src/utils/timeline/draw/` for where clip thumbnails
are drawn.

## Implementation order within Step 4

1. `clipKind` + `createClip` defaults (pure, no risk)
2. Normalisation + validation + edlGuard (server-side, testable)
3. `insertCompositionClip` command (pure EDL mutation, testable)
4. Media bin Compositions section + drag (UI only, no compositor needed)
5. Compositor rendering (most complex — read the code first)
6. Timeline thumbnail (cosmetic, last)

Steps 1–4 are shippable without touching the compositor.

## Key files to read first

- `src/utils/edl/clipKind.js` — where to add `'composition'`
- `src/utils/edl/factory.js` — `createClip` default shape
- `src/utils/edl/normalize.js` — how `generator` block is passed through
- `src/utils/edl/validate.js` — how `generator` block is validated
- `src/api/projects/edlGuard.js` — structural pre-check before validate
- `src/utils/commands/insert.js` — `insertMediaItem` pattern to follow
- `src/utils/media/binParts.js` — where bin sections are assembled
- `src/api/compose/renderFrame.js` — compositor entry point
- `src/api/compose/env.js` — how the compositor resolves media

## Constraints

- 150-line file limit (`SPEC_CODE_MAX_LINES=150` in `.env`)
- No build step — plain ES modules throughout
- `clipKind` is isomorphic (browser + server) — no Node APIs
- The compositor runs server-side (Node + canvas) — no DOM
- `composition-view.js` is the editor for compositions; `editor-view.js`
  is for adaptations — they share `enterEditor` / `leaveEditor`
- `ProjectState.compositionId` is set when a composition is open

## Tests to write

- `clipKind` returns `'composition'` for a clip with `composition.compositionId`
- `insertCompositionClip` places a clip with the right block and timeline times
- Compositor renders a composition clip without throwing (integration-level,
  can use a blank composition EDL)
- EDL round-trip preserves the `composition` block
