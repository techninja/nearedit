# Brief 4 — HDR and 4K: Make Phone Footage Work

**Step 1 is done; the rest is not built, and is the first thing to do.**
The owner asked for NearEdit to
be tried against 4K HDR footage ("sounds a hard problem!"). A read-only
test run did that; what it found is in
[the findings](../hdr/FINDINGS.md) (B1…B9 break, S1…S8 are slow), with the
scripts that reproduce each number in [`../hdr/tools/`](../hdr/tools/).
This page is the plan that run recommends, kept as it was written, with
two things from the orchestrator first.

**Why first.** Phones film HDR by default. Today such a clip exports grey
(a real camera frame keeps a third of its colour) and shows a black
preview with no message where the browser cannot decode it. Step 2 of the
order below is small and independent of everything else in the queue.

**Done since the run: filmstrips (step 1, finding B4).** A strip is now
made in passes — as many decoders at once as the size of the picture
allows (8 up to 1080p, 4 at 4K, 1 at 8K), the passes' tiles joined at the
end — with a bounded number of threads a decoder, and strips of 4K and
larger made one at a time (`src/api/previews/stripArgs.js`,
`thumbnail.js`, `limitFor` in `pictures.js`). Measured on the run's own
clips, peak memory of the FFmpeg processes, before → after: a 30-second
4K HEVC clip at 15 columns 4.21 → 0.97 GB; an ordinary 1080p clip at 40
columns 2.24 → 0.33 GB; 4K AV1 at 10 columns 3.65 → 1.5 GB; the 8K clip
at 10 columns, which the kernel had killed at 13.3 GB, 1.07 GB. Run back
to back on the slowest clips it is as quick as before (22.1 s and 21.6 s
for a 4K clip with one keyframe in twenty seconds). When seeking fails
and the whole file is decoded instead, the server's log now says so.
Still open from that part of the plan: `-noaccurate_seek` was not tried.

**What was and was not checked by the orchestrator.** I read the code the
plan names, measured the filmstrip's memory myself before changing it,
and looked at the pictures
(grey against tone-mapped; four places agreeing after the spike; the
black preview — the last two are kept:
[`spike-four-places.jpg`](../hdr/spike-four-places.jpg),
[`black-preview.png`](../hdr/black-preview.png)). I did not re-run the
measurements. The spike ([`spike-tone-mapping.diff`](../hdr/spike-tone-mapping.diff),
against the tree as it was that evening) is a proof, not a patch: it has
no tests, and its preview routes still lack the JPEG ending the plan
describes.

A cut that fits the method: one agent for steps 1–3 and 5–6
(`src/api/previews/**`, `src/api/render/**`, `src/api/lib/ffmpeg.js`,
`src/utils/color/**`, the probe and sidecar, the badge); then renditions
(step 4) as a feature of its own — server (`src/api/media/**`, a job, a
route) and preview (`src/utils/playback/**`) — with its own document
first.

## The order to do it in

| # | Change | Fixes | Size | Shown to work? |
| - | ------ | ----- | ---- | -------------- |
| 1 | Filmstrips: a few decoders at a time, not one per column | B4 | **done** | built and measured: see the top of this page |
| 2 | One definition of HDR → SDR in every FFmpeg decode | B1, B6, half of B2 | ~100 lines | yes: spike, 0.1 code agreement |
| 3 | Say what is going on: HDR badge, unplayable clip, memory errors, DV 5 | B3, B8, B9 | small | not built |
| 4 | SDR renditions for the preview | B2, B3, B5, S3 | the large one | the rendition itself yes (53–66 ms scrubs, no black); the plumbing not built |
| 5 | Memory of 4K renders: workers by size, an estimate before starting | B7 | small | figures only |
| 6 | Dither, JPEG matrix, analysis from renditions | S4, S8 | small | reference chains measured |

1 and 2 are small and independent. 4 is what makes phone and 4K footage usable at all.

## Part 1 — one definition of "how an HDR source becomes the SDR picture"

### The SDR picture

8-bit R′G′B′, BT.709 primaries, display gamma 2.4: what a BT.709 video decodes to and what the
compositor already assumes. NearEdit keeps drawing, compositing and encoding in it. An HDR
source is converted **once, when it is decoded**, by the same filters wherever that happens.

### The definition, in display light

1. Decode to light (PQ: ST 2084; HLG: as zimg does).
2. 203 nits (HDR reference white, BT.2408) becomes 1.0, SDR white.
3. BT.2020 primaries become BT.709.
4. Tone curve on the brightest channel, the other two keeping their ratio to it: nothing
   changes up to 0.5 (about 100 nits); from there a Möbius shoulder, the source's peak
   (1000 nits unless told otherwise) landing on 1.0.
5. What BT.709 cannot hold is cut, once, in RGB; gamma 2.4; 8 bits.

As FFmpeg filters — zimg's `zscale` and the native `tonemap`, both in FFmpeg 6.1:

    format=yuv444p10le,
    zscale=t=linear:npl=203,format=gbrpf32le,zscale=p=bt709,
    tonemap=tonemap=mobius:param=0.5:peak=4.926:desat=0,
    zscale=t=bt709,format=gbrp

Rules that came out of trying it:

- **after** the place's own resize, never before (2–3× slower at 4K);
- `format=yuv444p10le` first: zimg refuses 4:2:0 with an odd side (the phone clip reduced to
  608×1081 failed with "Generic error in an external library");
- `peak` is always given (peak ÷ 203). Without it FFmpeg reads the file's MaxCLL / mastering
  metadata and the same picture maps differently from file to file — the pasted-everywhere
  `tonemap=hable` gave white 177 on one of my clips and near clipping on another;
- always end in 8-bit RGB and convert from there. Before the spike did this, the two render
  paths cut BT.2020 primaries differently (ΔE up to 58); after, 0.1 code;
- zimg's `t=bt709` is gamma 2.4 (display-referred), which is what is wanted.

### Where it goes

| Place | Today | Change |
| ----- | ----- | ------ |
| Thumbnails | `scaleFilter()` in `src/api/previews/pictures.js`, used by `seekArgs`, `decodeArgs`, `stillArgs` in `src/api/previews/thumbnail.js`: resize only | `scaleFilter(height, hdr)` appends the definition; `describePicture()` returns `hdr` from the cached probe. End every JPEG with `scale=out_color_matrix=bt601:out_range=pc,format=yuvj420p` (also fixes ordinary BT.709 thumbnails) |
| Single frame | `frameJpeg()` in `src/api/previews/frame.js`, same `scaleFilter()` | same |
| The preview's rendition | **does not exist.** `src/api/transcode.js` + `src/api/media/wavRendition.js` are audio only; `pictureUrl()` in `src/utils/playback/mediaUrl.js` returns the original | Part 2 b |
| Filter-graph render | `scaler()` in `src/api/render/layerParts.js` (called from `fixedGeometry` in `layerFilters.js` and `movingGeometry` in `layerMotion.js`): `scale … in_color_matrix … out_color_matrix=bt709`, `format=yuva444p`; source facts from `describeSource()` in `src/api/render/sources.js` via `mediaLayer()` in `mediaLayer.js` | for an HDR source: `scale` (size only), the definition, `scale=out_color_matrix=bt709:out_range=tv`, `format=yuva…`; `describeSource()` adds `hdr`; `mediaLayer()` passes it |
| Canvas-path decode | `toRgba()` in `src/api/render/canvas/decodeArgs.js` (used by `decodeArgs`, `cutoutDecodeArgs`, `stillArgs`) | for an HDR source: `scale` (size only), the definition, `format=rgba` |
| Cutout job | `src/api/cutout/plan.js` lines 91–95 (`toRgb`, `picture`) | same two endings — not run here, read from the code |
| Vision frames | `src/api/intelligence/vision/frames.js` | same |

The module (pure, in the spike): `src/utils/color/hdrToSdr.js` — `hdrKind(probe)`,
`hdrToRgb(how)`, `hdrToYuv(how)`. Caches keyed by source must take a version of the
definition into their key (`cacheEntry(dir, 'thumb', …)`), or old grey thumbnails stay.

### Recognising HDR

From `ffprobe -show_streams`, which `probe()` in `src/api/lib/ffmpeg.js` already runs:

| Field | Meaning |
| ----- | ------- |
| `color_transfer` = `smpte2084` | PQ → `hdr: 'pq'` |
| `color_transfer` = `arib-std-b67` | HLG → `hdr: 'hlg'` |
| side data "DOVI configuration record", `dv_bl_signal_compatibility_id` 1 / 4 | Dolby Vision over HDR10 / HLG: treat as that layer |
| … compatibility id 0 (profile 5) | no usable layer: `hdr: 'unsupported'`, warn, do not pretend |
| "Content light level" / "Mastering display" side data | peak, if a user asks to follow the file |
| `bits_per_raw_sample` or `pix_fmt` | bit depth, for the badge and for dithering |

`probe()` returns `colorTransfer`, `colorPrimaries`, `bitDepth`, `hdr`; the probe step writes
them to the sidecar (bump `_indexVersion` so existing sidecars are refreshed);
`src/api/media/list.js` puts `hdr`, `bitDepth` and `codec` on the media item;
`src/api/render/probe.js` no longer needs its own `color_space` query. An untagged file
cannot be recognised: offer a per-file override.

### Which operator, and why

Measured on the calibrated pattern (codes of 255; right answers for an SDR camera with white
at 203 nits: grey card 126, light skin 197,155,138) and on real camera pictures with a known
original (measured by `../hdr/tools/operators.py`; the run's own logs and pictures are not kept):

| Operator | Real camera round trip, ΔE mean / worst | Lightness | Saturation | Grey card | Light skin | 203 nits | 400 | 1000 | 4000 |
| -------- | --------------------------------------- | --------- | ---------- | --------- | ---------- | -------- | --- | ---- | ---- |
| none (today) | 16.0 / 49.3 | −11.2 | ×0.34 | 102 | 126,117,110 | 146 | 165 | 190 | 228 |
| `hable`, `npl=100` (usual recipe) | 6.4 / 14.4 | +6.1 | ×1.08 | 102 | 147,117,103 | 177 | 206 | 234 | 255 |
| `mobius`, `npl=100` | 12.4 / 18.7 | +11.9 | ×1.16 | 168 | 217,171,152 | 233 | 243 | 252 | 255 |
| `clip`, white 203 | 1.0 / 12.9 | −0.2 | ×1.00 | 126 | 197,155,138 | 255 | 255 | 255 | 255 |
| **`mobius`, white 203, knee 0.5, peak 1000** | **1.1 / 13.1** | −0.3 | ×0.99 | 126 | 197,155,138 | 228 | 245 | 255 | 255 |
| 3D-LUT prototype of the same curve | 1.2 / 12.8 | −0.5 | ×0.99 | 126 | 196,154,137 | 227 | 243 | 255 | 255 |

(The "worst" of about 13 is burnt-in text edges in the NASA frames, the same for all.)

**Recommended: the bold row.** It is the only one that both gives real pictures back as they
were (faces, grass, a grey card untouched) and keeps gradation above white (203 → 228,
400 → 245, 1000 → 255). `clip` is as faithful below white and flat above it. The two `npl=100`
recipes expose everything a stop brighter and depend on the file's metadata.

**What a user can choose** — one setting per source file, kept in its sidecar so that
thumbnails, the rendition, every timeline and the command line agree:
`hdr: { look: 'natural' | 'clip' | 'soft' }`; `natural` as above; `clip` = `tonemap=clip`;
`soft` = peak 4000 (more highlight detail, darker whites — **not measured**). Creative
grading stays where it is, in the colour-correction effect.

**Cost.** Whole render, 6 s 4K HDR timeline to 1080p: 10.8 s with and 10.8 s without. Decode
and filter alone, 4K HEVC to 1080p on two threads, two runs on a busy machine: 25.6 / 29.9
frames/s without, 28.8 / 22.8 with — between nothing and a quarter of that stage. Tone
mapping at 4K before reducing: 8–12 frames/s against 19–22. On a 4K timeline nothing is
reduced, so expect the decode stage to roughly halve there; x264 at 4K is still the limit.

### Out of scope, and how to say so

HDR output (10-bit HEVC / AV1, PQ or HLG); Dolby Vision metadata and profile 5; HDR10+;
a wide-gamut or 10-bit working space; showing HDR on an HDR screen.
In the interface: an **HDR** badge on the media row and the clip; in the inspector
"Filmed in HDR (HLG). NearEdit works and exports in SDR; highlights are rolled off. [Natural ▾]";
in the export dialog, when the timeline holds HDR footage, one line: "Exports SDR (BT.709)."
README, *Status and limits*: "HDR sources (PQ, HLG) are tone-mapped to SDR; there is no HDR
export. Dolby Vision profile 5 is not supported."

### If `zscale` is missing

`src/api/render/capabilities.js` should detect `zscale` and `tonemap` as it detects other
features. Without them: either warn ("HDR footage needs an FFmpeg built with zimg") and keep
today's behaviour, or use `lut3d` (in every build) with a `.cube` NearEdit writes from the
same curve. Prototype: `../hdr/tools/make_lut.py`, 65³ — indistinguishable on real pictures
(ΔE 1.2 vs 1.1) and on greys and skin, but trilinear error reaches 37 codes on saturated
colours at the edge of BT.709 (mean 0.26). I would ship the warning first.

### Tests to add

A 320×180 PQ clip with flat patches made by FFmpeg in the test; assert through both renderers
and both preview routes: grey card 126 ± 2, 203-nit white 228 ± 2, R = G = B ± 1 on greys,
the two paths within 1 code. One HLG clip. One clip with an odd reduced size.

## Part 2 — 4K, in order of value

### a. Filmstrips (B4) — done

This is the plan as the run wrote it; what was built follows it, with
8 decoders at once for small pictures and 2 or 4 threads a decoder by size
(two threads made 4K with long gaps between keyframes half as slow again).

`seekArgs` opened `cols` inputs in one process: 290 MB each for 4K HEVC, 1.3 GB each for 8K.
Make the strip in passes of at most `clamp(floor(33 megapixels ÷ source megapixels), 1, 4)`
inputs (4 at 4K, 1 at 8K), each pass writing small tiles, then one cheap `hstack` of the
tiles; `-threads 2` per input. Expected peak ≈ 1.2 GB at 4K instead of 4.4–11.6 GB. Count it
against `pictureLimit` (up to 4 such processes run at once and the browser asks for 3 strips).
Log when the whole-file fallback runs. Worth trying (**not tested**): `-noaccurate_seek`, so a
tile costs one keyframe instead of up to a GOP (long-GOP strips took 23–25 s).

### b. Renditions for editing — what makes it usable

The preview should not play originals it cannot play well.

- **What:** the definition applied; H.264 High, 8-bit 4:2:0, BT.709; height
  `min(source, 720)` (a setting: 540 / 720 / 1080); a keyframe every half second, no
  B-frames; CRF 21, `veryfast`; display orientation and square pixels baked in; **timestamps
  kept** (`-fps_mode passthrough`), so `sourceTimeAt` maps one to one; sound as today.
  The test renditions were made with `-g 15 -bf 0 -crf 21 -preset veryfast`.
- **Measured:** 0.9× the clip's length at 720p and 1.3× at 1080p for 4K 30p HEVC HDR, 1.7×
  for 4K 60p (two threads); 2–4 Mb/s; scrubs 53–66 ms and frame-exact; plays with no seek and
  no black frame; colours within 1.1 codes of the render. **Not measured:** that a
  variable-frame-rate source keeps its timestamps through the rendition — check it with
  `phone_hlg_vfr_rot90.mov` and `../hdr/tools/stage4_vfr.py`.
- **For which files:** everything that is not 8-bit H.264 at or below 1080p with a keyframe
  at least every 2 s — so: HDR, HEVC / AV1 / anything the browser reports it cannot play,
  10-bit, larger than 1080p, long GOP.
- **How:** a job type `rendition` in its own lane, started when a file is first put on a
  timeline (and offered for a whole project); cached in `<data>/transcode/` exactly as
  `ensureWav` / `needsWav` do in `src/api/media/wavRendition.js`; a route
  `GET /api/media/rendition?path=` answering 200 with the file or 202 with a job id, like the
  waveform route; `pictureUrl()` returns it when ready.
- **While it is not ready:** the preview shows the single frame from `/api/previews/frame`
  (same definition, so the right colours) with "Preparing preview — 42 %". Never a silent
  black.
- **Renders never read renditions**; they read originals through the same definition.

### c. The preview, whatever it is given (B3, B5)

In `src/utils/playback/videoSlot.js`: `loadeddata` with `videoWidth === 0` is a failure
("this browser cannot decode the picture of this file"). A failed slot is shown, on the
preview and on the clip, not only in the console. Keep the last drawn frame of a slot while
it seeks instead of drawing nothing. When two corrective seeks in a row have not landed
within their cooldown, stop seeking and say "preview cannot keep up" (and offer the
rendition) rather than loop.

### d. Memory of 4K renders (B7)

Measured peaks: filter graph ≈ 0.9–1.2 GB at 1080p output, 2.4–3.0 GB at 4K; canvas path
≈ 1.3 GB per worker at 1080p, ≈ 3.4 GB per worker at 4K; each extra 4K source on screen
+0.35–0.4 GB. So in `workerCount()` (`src/api/render/parts.js`):
`workers = clamp(floor(0.6 × free memory ÷ per-worker estimate), 1, half the cores)` — one
worker at 4K on a 16 GB machine. `POST /render/plan` returns the estimate; the export dialog
warns when it exceeds free memory.

### e. Errors (B8)

Where a pass fails (`src/api/render/passes.js`, `errors.js`, the canvas workers): an FFmpeg
that ended by a signal (exit code `null`) is reported as "FFmpeg was stopped by the system,
most likely for lack of memory (this render needs about N GB)"; `-progress` lines are kept
out of the error text; a decoder that died because the encoder died does not blame its file.

### f. Presets

The three presets are quality levels and work at 4K (`draft` on a 4K timeline is a 1080p
file, which is a sensible check render). Nothing must change; at 4K `standard` is 4–14
frames/s here, so a note of the expected time in the dialog would help.

### g. Dither (S8)

Ask zimg to dither when the definition goes to 8 bits (`zscale=t=bt709:dither=error_diffusion`)
and add `sws_dither=ed` to the canvas path's `toRgba` for 10-bit SDR. Measured as plain
FFmpeg chains (not in the spike): 18–20 levels with flat runs of 3–7 px, against 12–17
levels and 34–48 px today.

### h. Analysis

Scene detection decodes the original at full size (0.4–0.8× real time at 4K/8K). Run it on
the rendition when there is one.

## What is verified and what is not

Verified by running: the definition in four places (spike), its agreement, its cost, the
operator table, the rendition's behaviour in the editor, the odd-size and JPEG pitfalls.
Not verified: the rendition job and routes (not built);
`soft`; the LUT fallback inside NearEdit; behaviour in browsers that decode HEVC; and —
most important — nobody has yet looked at real phone HDR footage through this curve: the
only real camera pictures were SDR footage carried in HDR10. Look at a few real clips before
fixing the default.
