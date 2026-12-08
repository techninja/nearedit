# Brief 12 — Server-rendered preview stream

## The problem

The browser preview compositor (`src/utils/playback/`) manages `<video>`
elements, `ImageBitmap` caches, and a `requestAnimationFrame` loop to
drive the same `drawFrame` function the server uses for export. This
parallel host implementation exists entirely to solve media decode — the
browser must seek `<video>` elements to the right frame before painting.

For 4K and HEVC sources this decode latency is the dominant cost of
playback. Beat-swap compositions make it worse: every slot switch requires
the browser to decode a new source from a cold `<video>` element.

The server already has a fast, correct render path. The browser's job
should be to display frames, not to decode them.

## The direction

Replace the browser compositor with a WebSocket frame stream:

```
browser  →  WS: seek / play / stop
server   →  renders frame at preview resolution → JPEG → WS binary frame
browser  →  createImageBitmap(blob) → drawImage to canvas
```

Audio stays browser-side (Web Audio API, existing clock). The server
handles picture only.

## Phase 1 — proof of concept (one session)

Validate the timing claim before migrating anything.

Add a preview channel to the existing `/ws` connection:

**Client → server**

```
{ type: 'preview_open',  projectId, adaptationId, width, height }
{ type: 'preview_seek',  time }
{ type: 'preview_play',  time, fps }
{ type: 'preview_stop' }
```

**Server → client**

```
{ type: 'preview_frame', time, ms: { decode, compose, encode } }
<binary JPEG frame — next WS message after preview_frame>

{ type: 'preview_ready' }
{ type: 'preview_dropped', time }
```

The two-message pair (JSON metadata then raw binary) avoids base64
overhead. Client matches them by arrival order on the same socket.

**What to measure** — for N=20 frames at random times across a test EDL:

| Interval | Measures |
| -------- | -------- |
| t1 − t0  | WS round-trip + server render |
| t2 − t1  | `createImageBitmap` in browser |
| t3 − t2  | `drawImage` to canvas |
| t3 − t0  | Total seek-to-paint latency |

Report median, p95, max. **Pass criterion: p95 of (t3 − t0) < 100 ms on
localhost.**

New files: `src/api/preview-stream.js` (server WS handler),
`src/utils/playback/previewStream.js` (client). No existing files changed
in phase 1.

## Phase 2 — migration (separate session, after PoC passes)

Only if phase 1 passes the timing criterion.

1. Replace `video-preview` component's compositor call with
   `previewStream` — scrub and play both go over the socket
2. Remove `src/utils/playback/compositor.js`, `videoPool.js`,
   `videoSlot.js`, `pictureSource.js`, `paintFrame.js`,
   `paintFrameClips.js`, `paintFrameEdls.js`, `imageCache.js`
3. Keep `src/utils/playback/` audio modules untouched
4. The preroll buffer feature (brief 12a) becomes trivial: the server
   renders ahead and the browser just paints what arrives

## What the spec document should decide

- Preview resolution strategy: fixed (960×540), user-selectable, or
  derived from the preview panel's pixel size
- Frame drop policy during play: skip silently, show last good frame, or
  show a stale indicator
- Seek latency budget on LAN (localhost < 100 ms; LAN target TBD from PoC
  data)
- Whether `preview_play` streams at a fixed fps cap or as-fast-as-possible
  with the client dropping late frames
- How the existing overlay/handle layer (transform handles, crop handles)
  composites over the server-rendered frame — it is drawn by the browser
  on a canvas above the picture canvas and is unaffected by this change

## What is already there

- `/ws` — `src/api/ws.js`, server-only push today; needs bidirectional
  message handling added
- `src/utils/api/ws.js` — client WS module, receive-only; needs a `send`
  path added
- `src/api/render/canvas/` — the full server render pipeline; `segment.js`
  and `host.js` are the entry points for single-frame render
- `src/utils/compose/drawFrame.js` — isomorphic; already used by both
  sides, no changes needed
- Audio: `src/utils/playback/audioGraph.js`, `audioMixer.js`,
  `transportEngine.js` — stays entirely browser-side, no changes
