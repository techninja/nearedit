# Brief 12 — Server-rendered preview stream

## Status: Phase 1, 2, 3 (preroll + buffering UI) and Phase 4 (frame cache) complete

### Phase 4 — Frame cache + cache status UI

- **Proxy generation** — `preview-stream-proxy.js`: slow sources transcoded
  to 960×540 H.264 beside the source. Cold seek ~200ms (was ~700ms).
- **Flat binary frame cache** — `preview-stream-cache.js`: content-addressed
  hash keys (`sha1(adaptationId|updatedAt|frameIdx|WxH)`). Append-only
  binary + JSON index in `data/previews/`. Read latency median 0.09ms.
  `cachedRanges()` scans index for ground-truth ranges.
- **Background fill job** — `preview-stream-fill.js`: fills from cursor
  outward, isolated hosts/decoders, yields to interactive seeks.
- **Cache-first serving** — `renderOneFrameCached()` checks cache before
  rendering. Cache hit ~1ms. Miss renders and writes async.
- **Cache status band** — loop band in ruler shows cached ranges at real
  timeline positions (zoom/scroll accurate). Red→green as fill increases.
  Minimum 1px per segment.
- **Preroll skip** — `cacheCoversWindow()` resolves preroll immediately
  when server cache covers the play window.
- **Audio gate** — play gate waits for audio voices (`waitForAudio`) in
  parallel with video preroll.

### Known remaining work

- **Cache persistence debugging** — cache may not survive server restart
  as expected; suspect `updatedAt` differs between sessions. Check with
  `DEBUG=preview npm start` and log `updatedAt` at open time.
- **Cache invalidation on edit** — currently coarse (whole edit on
  `updatedAt` bump). A `preview_invalidate { from, to }` message would
  allow range-level invalidation when a clip changes.
- **`cachedRanges()` performance** — O(totalFrames) scan on every progress
  call. Fine for <2000 frames; needs batching or a reverse index for
  longer edits.
- **Proxy cold seek floor** — ~200ms due to FFmpeg startup. Sequential
  frames ~5ms. Acceptable for now.
