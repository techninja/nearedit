# Brief 13 — Per-entity render cache + timeline filmstrips

## Problem

The timeline today draws every clip as a coloured rectangle. Video clips
get a filmstrip from a pre-generated contact sheet (FFmpeg thumbnail
extraction, `thumbCache.js`). Generator clips, composition clips and
beat-swap clips get a colour swatch — no pixels, no idea what they
actually show.

The composited preview stream (`preview-stream.js`) caches full-frame
960×540 JPEGs in `data/previews/` — a server-local directory the user
cannot easily inspect, move or delete. It bakes all layers together, so
changing one clip invalidates every frame that clip touches even if
nothing else changed.

These two systems are redundant and incomplete. The right fix is one
cache that serves both.

## Core idea

**One per-entity cache. Two consumers.**

Each clip is rendered in isolation — transparent background, its own
content only, at thumbnail resolution — and stored as a JPEG XL file
beside the project. The timeline draws these per-entity frames stacked
in z-order (same as the EDL) to produce a filmstrip for every clip type.
The composited preview stream composites from the same entity frames
instead of re-rendering from scratch.

The CLI render pipeline is untouched. It runs the full compositor
directly and is the ground truth for final output. The entity cache is
an acceleration layer on top of it, never a replacement.

## What "per-entity" means

A clip's entity cache covers exactly what that clip contributes to the
frame — rendered with a transparent background, at the clip's own
opacity and blend mode, with its own effects applied. It does not
include anything above or below it on the timeline.

- A **video clip** entity: the footage frame, scaled and cropped as the
  clip specifies, transparent outside the clip's bounds. (For plain
  footage this is equivalent to the existing filmstrip contact sheet and
  can reuse it.)
- A **generator or title clip** entity: the generator drawn at thumbnail
  resolution, transparent background. A text clip shows its text; a
  gradient shows its gradient.
- A **composition clip** entity: the composition rendered at thumbnail
  resolution, transparent background. For a beat-swap clip this means
  the active pool slot at each sample time.
- An **audio clip** entity: the waveform peaks (already cached in the
  sidecar; no change needed).

The timeline stacks entity frames back-to-front in z-order with
`globalAlpha` and `globalCompositeOperation` matching each clip's
`opacity` and `blendMode`. This is not pixel-perfect for complex blend
modes (floating-point differences vs the Skia compositor) but is
editorially correct and fast. `normal` blending is identical.

## Cache location

```
<project-folder>/
  .cache/
    entities/
      <clipId>_<contentHash>.jxl   ← per-entity thumbnail strip
    previews/
      <adaptationId>.bin            ← composited frame cache (derived)
      <adaptationId>.idx
```

The `.cache/` folder lives inside the project folder the user chose —
not in `data/` beside the server code. This means:

- The user can inspect, move, archive or delete it alongside their
  project.
- A project folder zipped or tarred carries its cache with it.
- The server's `data/` directory shrinks to server-management concerns
  only (render queue state, registry).

The existing `data/previews/` cache is migrated to this location on
first open of a project that has one.

## File format: JPEG XL

JPEG XL (`.jxl`) is the format for entity cache files.

- **Transparency.** Alpha channel support is first-class, unlike JPEG.
  Entity frames need transparency for correct stacking.
- **Compression.** Lossless JXL is ~35% smaller than lossless WebP for
  photographic content; lossy JXL at quality 80 is comparable to WebP
  at quality 85 with better detail retention.
- **Browser support.** Supported in Chromium since 2023, Firefox since
  2024, Safari since 2024. As of December 2026 it is universally
  available in evergreen browsers. The server uses `@napi-rs/canvas`
  which exposes `canvas.toBuffer('image/jxl')` via the underlying Skia.
- **Future path.** JPEG XL's lossless mode is a candidate for the
  composited preview cache too, replacing the current JPEG-in-binary
  format.

The composited preview cache (`.bin`/`.idx`) continues to use JPEG for
now — it is a derived artifact and can be regenerated; format migration
is a separate step.

## Content hash

The hash for a clip's entity cache entry covers only what affects that
clip's own output:

```
sha1(clipId | sourceFile | sourceIn | sourceOut | generatorParams |
     effectsStack | opacity | blendMode | clipUpdatedAt)
```

Notably absent: the adaptation's `updatedAt`, other clips, track
position. Moving a clip to a different track position, changing a clip
above or below it, or trimming a different clip does not invalidate its
entity cache.

The composited preview cache hash continues to cover the full frame
version (adaptation `updatedAt` + per-composition `updatedAt`) as
today.

## How the composited preview cache changes

`renderOneFrame` today calls `collectFootage` → decodes raw pixels →
`renderFrame` (full compositor). With the entity cache warm:

1. For each visible clip at time T, look up its entity frame in the
   entity cache.
2. If all entity frames are cache hits, composite them in z-order on the
   server canvas — no FFmpeg spawns, no compositor traversal.
3. If any entity frame is a miss, fall back to the full render path for
   that frame and populate the entity cache as a side effect.

This makes the composited preview cache a derived artifact: it can
always be regenerated from entity frames, and entity frames can always
be regenerated from the source files and the compositor.

## Timeline filmstrip rendering

`clipBody.js` today calls `drawFilmstrip` for video/image and
`drawGeneratorSwatch` for everything else. After this brief:

- `drawFilmstrip` is extended to accept entity cache frames as an
  alternative source (same tile layout, same `filmstripTiles` geometry).
- `drawGeneratorSwatch` is replaced by entity-cache filmstrip for
  generator and composition clips when entity frames are available,
  falling back to the colour swatch while they load.
- A new `entityThumbCache.js` (browser-side, mirrors `thumbCache.js`)
  fetches entity frames from the server via a new
  `GET /api/preview/entity?clipId=&time=&w=&h=` endpoint, decodes them
  to `ImageBitmap`, and caches them in memory with LRU eviction.

The server endpoint reads from the entity cache on disk. On a miss it
renders the clip in isolation (a single-clip EDL at the requested time)
and writes the result. This is cheap: a generator frame at 160×90 takes
< 1 ms; a footage frame adds one FFmpeg seek.

## Thumbnail resolution

Entity frames for the timeline filmstrip are rendered at **160×90**
(16:9) or the clip's own aspect ratio scaled to 90px height. This is
enough for a 2× retina display at the default track height (~45px) and
small enough that a 60-minute timeline at 30fps (108,000 frames) would
be ~150 MB uncompressed — in practice far fewer frames are sampled.

The sample interval is zoom-dependent: one frame per `tileWidth` pixels,
same as the existing filmstrip logic. At 100 px/s zoom a 10-second clip
needs ~10 samples; at 10 px/s it needs ~1.

## Beat-swap filmstrip

A beat-swap composition clip's entity filmstrip shows the active pool
slot at each sample time — the same slot `beatSwapSlotAt` would select
during playback. The entity cache key includes the beat-swap params
(`order`, `every`, `playMode`, `seed`, `pool` composition IDs) so
changing any of them invalidates only that clip's entity frames.

## What this brief does not change

- The CLI render pipeline (`nearedit render`, `nearedit frame`). It
  continues to use the full compositor directly.
- The audio waveform cache (sidecar `.nearedit.json` files). No change.
- The filmstrip contact sheet for plain video clips (`thumbCache.js`,
  `stripColumns`). It continues to work as today; entity cache frames
  are an alternative source for clip types that do not have a contact
  sheet.
- The preview stream WebSocket protocol. The server-side change is
  internal to `renderOneFrame`.

## Implementation order

1. **`.cache/` folder + migration** — `src/api/lib/projectCache.js`:
   `openEntityCache(projectFolder)`, `openPreviewCache(projectFolder)`.
   Migrate existing `data/previews/` entries on first open.
2. **Entity render endpoint** — `GET /api/preview/entity`: renders one
   clip in isolation at requested time and resolution, writes to entity
   cache, returns JXL.
3. **`entityThumbCache.js`** (browser) — fetches, decodes, LRU-evicts.
4. **`clipBody.js`** — use entity frames for generator and composition
   clips; fall back to colour swatch while loading.
5. **`renderOneFrame` fast path** — composite from entity cache when all
   clips are warm; fall back to full render on any miss.

Steps 1–4 are independent of step 5 and can ship separately. The
timeline filmstrip improvement is visible immediately after step 4; the
preview stream speedup comes with step 5.

## Known open questions

- `@napi-rs/canvas` JXL encode/decode support: verify `toBuffer('image/jxl')`
  is available in the version pinned in `package.json`. If not, WebP with
  alpha is the fallback until the canvas library is updated.
- Single-clip EDL for entity render: a clip with `sourceIn < 0` (like the
  beat-swap clip in the test project) needs the same `Math.max(0, ...)` clamp
  that `drawSource` applies. Document this in the entity render path.
- Composited preview cache migration: decide whether to keep `.bin`/`.idx`
  format or move to a flat directory of JXL files (simpler, easier to
  inspect, no custom index). The flat directory is preferred if JXL encode
  is fast enough (target < 5 ms per frame at 960×540).
