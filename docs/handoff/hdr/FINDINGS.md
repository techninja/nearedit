# NearEdit Against 4K and HDR Footage — What Happens

The findings of a read-only test run on 28 November 2026: every stage a
person goes through, with every kind of 4K and HDR clip that could be made
or fetched. Everything here was measured; nothing in the repository was
changed by the run. The plan that follows from it is
[brief 4](../briefs/04-hdr-and-4k.md).

**Since the run:** B4, the filmstrip that could take all the memory, is
fixed — the numbers are in brief 4. Everything else stands as written.

**About the paths.** `logs/`, `pics/`, `media/`, `out/` and `spike/` were the
run's working folder, which is not kept. What is kept is here: the scripts
that made the test clips and took each measurement ([`tools/`](./tools/)),
the spike of the fix ([`spike-tone-mapping.diff`](./spike-tone-mapping.diff)),
and two pictures of generated test patterns. Paths starting with `src/` are
the repository. Test footage itself is never committed: `tools/make-media.sh`
makes the generated clips again, `tools/fetch-real.sh` fetches the real ones.

## How to read this

- **What ran.** A private copy of the working tree taken at 20:15 UTC (`snapshot/`: commit
  `763c6d9` plus what other agents had uncommitted then, `logs/snapshot-state.txt`), served on
  port 6701 with a private data folder. None of the code under test was being edited.
- **The machine.** 4 cores and 16 GB shared with five other agents, no graphics card,
  FFmpeg 6.1.1, Chromium 158 (software rendering and decoding). Load average 2–8 throughout:
  **every time is an upper bound**, ±50 % between runs. Memory figures are steadier.
- **A safety limit of mine.** After an 8K thumbnail took 13.3 GB and the kernel killed it, I
  sampled the server's process tree every 0.1 s (`tools/memwatch.py`) and killed its FFmpeg
  processes above **7 GB**. *Stopped at 7 GB* means my limit stopped it, not NearEdit.
- **Colour numbers.** CIELAB differences between two 8-bit pictures as an SDR screen shows
  them, on 8×8 box averages: lightness ΔL\*, saturation ΔC\* (chroma), mean and worst;
  "saturation ×0.42" = 42 % of the reference's chroma. 1 is the edge of visible, 5 obvious
  side by side, 15+ a different picture.

## The findings, ranked

### Breaks — wrong output or a failure a user would hit

| # | What | Number / picture | Smallest way to see it |
| - | ---- | ---------------- | ---------------------- |
| B1 | **HDR footage exports grey.** Both render paths, thumbnails and quick look convert PQ and HLG with the right matrix and nothing else | Real camera frame (NASA, in HDR10): saturation ×0.34, lightness −11, ΔE 16 from the original. Jellyfin 4K HDR10: ×0.42, ΔE 29. HLG: ×0.72–0.78. `pics/operators/nasa_t1.jpg`, `pics/render/hdr10-4k_hable_compare.jpg`, `pics/render/jf-hdr10_hable_compare.jpg` | `media/gen/hdr10_1080p30.mp4` on a timeline, export |
| B2 | **The preview and the export disagree about HDR.** Where the browser can decode the clip (AV1, VP9; HEVC on Macs and Windows) Chromium tone-maps it when the preview draws the `<video>` on its canvas: vivid in the editor, grey in the file | Preview vs render of the same frame: ΔE 26.6, saturation ×2.38. Preview vs tone-mapped reference: ΔE 4.1. `pics/browser/av1_hdr10_browser_vs_refs.jpg` | `Test_Jellyfin_4K_AV1_HDR10_40M.mp4` in the editor, then export |
| B3 | **A clip the browser cannot decode is a black preview with no message.** HEVC with sound loads as an audio-only element (`videoWidth` 0, `readyState` 4, not `failed`): the compositor draws nothing and reports nothing. HEVC without sound: a console warning, nothing on screen. Filmstrip and waveform look healthy | `pics/browser/editor_hevc-hdr10-4k.png` | A phone clip in Chromium on Linux |
| B4 | **Filmstrips can take all the memory.** One FFmpeg opens the file once per column (`seekArgs`, `src/api/previews/thumbnail.js`); the timeline asks for 4–40 (`stripColumns`). ≈ 290 MB per 4K HEVC decoder. Nothing is logged; a hidden fallback then decodes the whole file | 30 s 4K HEVC, 15 columns: **4.4 GB**. 4K AV1: 5.6 GB, 56 s. 90 s 4K HEVC, 40 columns: *stopped at 7 GB* (≈ 11.6 GB by the per-column figure), then 161 s. An **8K** clip at the route's default 10 columns: **13.3 GB, killed by the kernel**, then 187 s. The browser loads 3 strips at once | A 4K phone clip longer than 80 s on the timeline; watch `top` |
| B5 | **4K does not play in the preview on a software-decoding machine — it goes black.** Behind by 0.25 s, `driveElement` seeks; the seek takes longer; while seeking the slot has no frame | 4K H.264 30p, 36 Mb/s: **25 of 25 samples black** over 5 s, 8 seeks. The same file in a bare `<video>`: 26 fps. 1080p version: 0 seeks, ≤ 2.2 frames behind. Long-GOP 4K: scrubs 5–13 s, playback black | `node scripts/stage2_editor.mjs h264-4k` |
| B6 | **A grey cast that changes mid-shot.** On the filter-graph path a BT.2020 source's neutrals turn magenta: swscale's direct 8-bit BT.2020→BT.709 YUV conversion. The canvas path is neutral | Grey 203 nits: (148,148,148) under a title → (149,146,149) after it, in one export. `pics/render/renderer_switch_grey_steps.jpg` | `out/cli/doc4k.json`, frames 58 and 62 |
| B7 | **A 4K timeline through the canvas path needs about 7 GB** (two workers, each with x264 at 4K) | 6.8, 6.9 GB (finished); two runs *stopped at 7 GB*. Filter graph: 2.4–3.0 GB | 3840×2160 adaptation, a clip, a title, Standard |
| B8 | **When FFmpeg dies the message is noise** | `FFmpeg failed: write EPIPE`; `FFmpeg failed: ffmpeg exited null:` + raw progress lines; `Cannot decode source file: … (FFmpeg failed)` naming an innocent file | Kill the render's FFmpeg from a shell |
| B9 | **Dolby Vision profile 5 comes out green**, silently | `pics/in/frame_Test_Jellyfin_1080p_DV_P5.jpg` | That file in the media bin |

### Slow — works, costs more than it should

| # | What | Number |
| - | ---- | ------ |
| S1 | A 10-column filmstrip (the route's default; the media bin asks for 1, the timeline for 4–40) | 4K HEVC 3–19 s; long GOP 23–25 s; 4K AV1 34 s; 8K 30 s (8-bit) / 187 s (10-bit, after the kill). 1080p: 1–4 s |
| S2 | Quick-look frame | 0.4–1.4 s at 4K; 4.7–6.5 s inside a 10 s HEVC GOP |
| S3 | Scrubbing 4K in the preview (software decode) | 0.4–2.6 s (H.264), 2.3–7 s (AV1 60p), 5–13 s (long GOP); a 720p rendition 0.05–0.07 s |
| S4 | Scene detection decodes at full size | 4K HEVC 60p: 39.6 s for 30 s, 97.6 s for 90 s; 8K: 205 s for 89 s; ≤ 1.3 GB |
| S5 | Export of 4K HDR HEVC to 1080p | 30 s of 4K 60p: 61.6 s (filter graph), 54.5 s (canvas); 5–15 frames/s across runs vs 27–34 for 4K H.264 8-bit |
| S6 | Export on a 3840×2160 timeline, filter graph | 4.1–14 frames/s, 2.4–3.0 GB |
| S7 | Many 4K layers | +350–400 MB each: 2 → 1.4 GB, 4 → 2.2, 8 → 3.6, 16 → 6.7 GB at 1.5 frames/s; 24 *stopped at 7 GB* |
| S8 | 10-bit sources band | Canvas path does not dither: flat runs of 68 px in a shallow ramp vs 48 px (dithered) on the filter path. HDR sources are dithered on neither and keep 12 levels where a proper conversion keeps 18 (`logs/stage4-banding.json`) |

### Fine — tested, and it held

- **Frame accuracy of renders, both paths:** 60 fps on a 30 fps timeline shows source frame 2n
  on all 150 frames; first and last frame right; a cut deep in a GOP (one keyframe in 20 s
  H.264; one in 10 s HEVC, open GOP, B-frames) starts on exactly frame 405 / 210 and stays
  right (`logs/stage4-frames.json`, `logs/stage4-longgop.json`).
- **Variable frame rate:** all 237 frames show the frame that is due; lag 0.8 ms at the start
  and at the end; beeps within 0.3 ms of their second (`logs/stage4-vfr.json`).
- **Rotation** honoured in thumbnails, quick look and both paths. (Portrait on 16:9 fills the
  frame: `fit: cover` is the default — a choice.)
- **Scrubbing is frame-exact** whenever the browser decodes the file (barcode read from the
  preview canvas, `logs/stage2-editor.json`).
- **Cancelling a 4K render:** no child process after 0.14 s / 0.25 s, nothing left behind.
  **Two at once:** the second queues, both finish.
- **Scene detection on HDR** found the same cuts as on the tone-mapped twin.
- **A 4K timeline exists** in the interface (16:9 offers 1920×1080, 3840×2160, 1280×720); the
  API takes up to 8192 a side and refuses more with a clear 422. `draft` halves it.
- **Command line** on a 4K document: `frame` 2.7 s / 0.6 GB; `render` draft 8.5 s / 2.1 GB,
  standard 21.8 s / 5.8 GB for 4 s.
- **8K sources on a 1080p timeline:** 1.8–2.6 GB, 3–12 frames/s.
- **Captions over HDR** render; bright white over a grey picture (`pics/render/hdr10_captions.jpg`).

## The test footage

Made here (`tools/make-media.sh`, `tools/gen_pattern.py`): a picture defined in display
light and then encoded, so every patch is known — bars in BT.709 and BT.2020 primaries at
203 nits, skin / foliage / sky patches, 13 grey steps 0–4000 nits, a smooth and a shallow
ramp, a 4000-nit "sun", saturated lights at 1000 nits, a moving zone plate, noise, a flash on
whole seconds, a 20-bit barcode of the frame number (or timestamp). Checked: decoded luma of
the steps is within 0.5 code of ST 2084 (203 nits → 573 measured, 572.7 expected).

| File (`media/gen/`) | What it is |
| ------------------- | ---------- |
| `hdr10_2160p30.mp4`, `hdr10_1080p30.mp4` | HEVC Main 10, BT.2020, PQ, mastering metadata, AAC |
| `hlg_2160p30.mp4`, `hlg_1080p30.mp4` | HEVC Main 10, BT.2020, HLG |
| `hdr10_2160p60.mp4` | 4K 60p HDR10 |
| `phone_hlg_vfr_rot90.mov` | HEVC HLG in `.mov`, stored 3840×2160 with a 90° display matrix, variable frame rate (28–70 ms steps), AAC 44.1 kHz |
| `sdr10_2160p30.mp4`, `sdr10_1080p30_h264hi10.mp4` | 10-bit SDR |
| `sdr8_2160p30_h264.mp4`, `sdr8_1080p30_h264.mp4` | the control |
| `longgop_2160p30_h264.mp4`, `longgop_hdr10_2160p30.mp4` | one keyframe in 20 s / 10 s |

Fetched (`tools/fetch-real.sh`, client name `media-test-client/1.0`, 1.1 GB, every Jellyfin
file's SHA-256 checked):

| File (`media/real/…`) | What it is | Source and licence |
| --------------------- | ---------- | ------------------ |
| `Test_Jellyfin_4K_HEVC_HDR10_40M.mp4`, `…1080p_HEVC_HDR10_10M.mp4` | HEVC Main 10 PQ, 60 fps, 30 s, no sound; animated graphics | repo.jellyfin.org/test-videos, courtesy of Gnattu, CC BY-SA 4.0 |
| `Test_Jellyfin_4K_AV1_HDR10_40M.mp4` | the same in AV1 | same |
| `Test_Jellyfin_4K_DV_P8.4.mp4` | HEVC HLG + Dolby Vision 8.4 (what iPhones write) | same |
| `Test_Jellyfin_1080p_DV_P5.mp4` | Dolby Vision profile 5 | same |
| `Test_Jellyfin_8K_DV_P8.1.mp4` | 7680×4320 HEVC 10-bit PQ, 60 fps | same |
| `Test_Jellyfin_4K_AVC_40M.mp4` | 4K H.264 8-bit 60 fps SDR | same |
| `Moving_Water_in_Space-8K~orig.mp4` | 8192×4096 HEVC 8-bit, 23.976 fps, 89 s; real camera | images.nasa.gov, public domain |

Derived (`media/derived/`): a 90 s loop of the 4K HDR10 clip; a four-shot HDR10 clip and its
tone-mapped twin; **`nasa_sdr_as_hdr10_1080p.mp4`** — six seconds of the NASA footage placed in
PQ / BT.2020 as BT.2408 carries SDR in HDR, with `nasa_sdr_original_1080p.mp4` as the known
right answer (`tools/make_sdr_in_hdr.sh`); SDR renditions (`proxy/`).

**Not fetched:** four real-camera HDR clips on Wikimedia Commons (CC BY / CC BY-SA):
`upload.wikimedia.org` answered 429 three times over 80 minutes.

## Every clip × every stage

✔ works · ✘ fails or wrong · ◐ slow or degraded. "grey" = no tone mapping.

| Clip | Knows HDR? | Filmstrip (10 col) | Quick look | Scenes | Preview here | Render 1080p, filter graph | Render 1080p, canvas | Render vs tone-mapped reference |
| ---- | ---------- | ------------------ | ---------- | ------ | ------------ | -------------------------- | -------------------- | ------------------------------- |
| `sdr8_2160p30_h264` | n/a | ✔ 4.4 s | ✔ 0.6 s | — | ◐ scrub exact 0.4–2.6 s; **play black** | ✔ 7.1 s, 0.9 GB | ✔ 11.0 s, 2.6 GB | paths identical (ΔE 0.0) |
| `sdr10_2160p30` | n/a | ◐ 14 s | ✔ | — | ✘ black | ✔ 19 s, 1.1 GB | ✔ 19 s, 2.8 GB | paths 2 codes apart; canvas bands |
| `hdr10_2160p30` | **no** | ◐ 11 s, grey | ◐ 1.4 s, grey | ✔ 11.6 s | ✘ black, no message | ✘ grey + cast, 17 s, 1.2 GB | ✘ grey, 19 s, 2.9 GB | ΔL\* 7.1 / 31, ΔC\* 9.3 / 64, ×0.54 |
| `hlg_2160p30` | no | ◐ 13 s, pale | ◐ pale | — | ✘ black | ✘ pale + cast, 22 s | ✘ pale, 15 s | ΔL\* 1.9 / 23, ΔC\* 5.5 / 38, ×0.77 |
| `hdr10_2160p60` | no | ◐ 19 s | ◐ grey | — | ✘ black | ✘ grey; frames right | ✘ grey; frames right | as above |
| `phone_hlg_vfr_rot90.mov` | no | ◐ 16 s, pale, upright | ◐ pale, upright | ✔ 22.6 s | ✘ black | ✘ pale; upright, in sync | ✘ pale; upright, in sync | ×0.77 |
| `longgop_2160p30_h264` | n/a | ◐ 23 s | ◐ 2.2 s | — | ✘ scrub 5–13 s, play black | ✔ right frame, 10 s for 2 s | ✔ 12 s for 2 s | — |
| `longgop_hdr10_2160p30` | no | ◐ 25 s | ◐ 4.7–6.5 s | — | ✘ black | ✘ grey; right frame | ✘ grey; right frame | as `hdr10` |
| Jellyfin 4K HEVC HDR10 | no | ✔ 2.7 s (4.4 GB at 15 col) | ◐ grey | ◐ 39.6 s | ✘ black, console only | ✘ grey, 32 s for 8 s | ✘ grey, 29 s | ΔC\* 28.8 / 41, ×0.42 |
| Jellyfin 4K AV1 HDR10 | no | ◐ 34 s (5.6 GB at 15 col) | ◐ 1.8–2.2 s, grey | — | ◐ **vivid**; scrub 2.3–7 s; 17 paints/s | ✘ grey, 34 s | ✘ grey, 39 s | ×0.42; preview vs render ΔE 26.6 |
| Jellyfin 4K DV P8.4 | no | ◐ 8.3 s (4.8 GB) | ◐ pale | — | ✘ black | ✘ pale, 40 s | ✘ pale, 22 s | ΔL\* 5.8, ΔC\* 15.9 / 23, ×0.73 |
| Jellyfin 1080p DV P5 | no | ✘ green | ✘ green | — | ✘ black | ✘ green | ✘ green | cannot be converted here |
| Jellyfin 4K AVC SDR 60p | n/a | ✔ 2.7 s | ✔ | ✔ 18.3 s | ◐ scrub 0.2–0.5 s; 12 paints/s | ✔ 8.9 s | ✔ 12.7 s | — |
| Jellyfin 8K DV P8.1 | no | ✘ **13.3 GB, kernel kill**, then 187 s | ✔ 0.9 s, grey | — | not tried | ✘ grey, 38 s for 4 s, 2.3 GB | ✘ grey, 2.6 GB | ×0.35 |
| NASA 8K (SDR) | n/a | ◐ 30 s; 40 col *stopped at 7 GB*, then 142 s | ✔ 1.3–1.9 s | ◐ 205 s | not tried | ✔ 10 s for 4 s, 1.8 GB | ✔ 16 s, 2.2 GB | — |

All clips are listed correctly (size, rate, duration, rotation). Sources: `logs/stage1.json`,
`stage1-strip-memory.json`, `stage1-analysis.json`, `stage2-decode.json`, `stage2-editor.json`,
`stage3.json`, `stage3-colours.json`.

## 1. Coming in

- **NearEdit does not know a clip is HDR.** `probe()` (`src/api/lib/ffmpeg.js`) keeps `codec`
  and `pixFmt` and drops `color_transfer` and `color_primaries`; the media item
  (`src/api/media/list.js`) has neither; the render's probe (`src/api/render/probe.js`) adds
  only the matrix. The sidecar holds `pixFmt: yuv420p10le`: "10-bit" can be inferred, "HDR"
  cannot. No badge in the interface.
- Thumbnails and quick look equal a matrix-only conversion within ΔE 1.5. Separately, every
  JPEG made from **ordinary BT.709** footage is slightly wrong: FFmpeg writes it as BT.601
  without converting — red (233,0,2), green (20,255,9); mean ΔE 1.2, worst 14
  (`logs/stage1-sdr-jpeg.json`).
- Probe, silence, waveform: under a second. Scenes: S4. **Transcription not run** (no
  provider); by the code it reads the sound only — unverified.

## 2. In the editor

There is **no rendition of the picture**: `src/api/transcode.js` makes WAV renditions of
audio only; the preview's `<video>` elements read the original (`pictureUrl`,
`src/utils/playback/mediaUrl.js`).

This machine: Chromium has no HEVC decoder (`canPlayType` "no" for `hvc1`, `hev1`, `dvh1`;
"probably" for H.264 incl. High 10, AV1 10-bit, VP9 profile 2), software decode.

NearEdit: does not notice an element without a picture (B3); does not hold the last frame
while seeking, and its drift correction (`src/utils/playback/drift.js`: seek beyond 0.25 s,
at most every 0.4 s) loops with a slow decoder (B5); draws HDR as the browser converts it (B2).

With an **SDR 720p / 1080p H.264 rendition** of the same 4K HEVC HDR clip, same machine:
scrubs 53–66 ms and exact, 60 paints/s, no seek, no black frame, ≤ 2.5 frames behind. Making
it: 0.9× (720p) to 1.3× (1080p) the clip's length for 4K 30p, 1.7× for 4K 60p, two threads.

Unverified: twice the last frame of a clip did not appear within 4 s of scrubbing to it.

## 3. Rendering

Times and memory: the table and `logs/stage3.json`. Intermediates on disk never exceeded the
output's size (≤ 55 MB for 8 s at 4K).

NearEdit's render is the matrix-only picture: within ΔE 0.9–1.8 of "no tone mapping" for
every HDR clip. Against `zscale` → linear, `tonemap=hable`, → BT.709:

| Clip | Path | ΔL\* mean / worst | ΔC\* mean / worst | Saturation |
| ---- | ---- | ---------------- | ---------------- | ---------- |
| pattern, PQ | filter graph / canvas | 7.1 / 30.6 · 7.0 / 31.4 | 9.3 / 64.4 · 8.2 / 66.2 | ×0.54 |
| pattern, HLG | filter graph / canvas | 1.9 / 22.6 · 1.6 / 22.7 | 5.5 / 37.6 · 4.2 / 38.0 | ×0.77 |
| Jellyfin 4K HDR10 | filter graph / canvas | 0.3 / 1.9 · 0.7 / 1.9 | 28.8 / 40.9 · 29.8 / 42.7 | ×0.42 / ×0.40 |
| Jellyfin 4K DV 8.4 | filter graph / canvas | 5.8 / 9.5 · 6.0 / 9.3 | 15.9 / 23.0 · 16.9 / 23.7 | ×0.73 |

On the pattern today: 203-nit white is code 146–149, an 18 % grey card 102 (126 is right),
BT.709 red (135, 83, 56).

The two paths against each other: ΔE 0.0 for 8-bit BT.709; 1.1–1.8 mean (to 5.8) for BT.2020
— B6, located in `scale=in_color_matrix=bt2020:out_color_matrix=bt709` writing 8 bits
directly: (104,102,105) for a grey that is (105,105,105) via a 10-bit intermediate or `zscale`.

## 4. The awkward cases

Under *Fine* and S8. Not done: **HDR through the person cutout** (no model here). By the code,
`src/api/cutout/plan.js` (lines 91–95) uses the same matrix-only `scale` — a fifth place for
the fix; the frames for the vision model (`src/api/intelligence/vision/frames.js`) a sixth.

## 5. Where it falls over

Memory, every time, never gracefully: no estimate before a job, no limit during it.

1. Filmstrips (B4). 2. The canvas path on a 4K timeline (B7). 3. An 8K timeline at `standard`:
both paths *stopped at 7 GB* (`draft`, i.e. 4K: 2.3 and 3.5 GB, fine). 4. Layers: 16 4K layers
6.7 GB; with a title *stopped at 7 GB*. What the user sees: B8.

## A fix, tried

`spike/` adds 93 lines ([`spike-tone-mapping.diff`](./spike-tone-mapping.diff)): `src/utils/color/hdrToSdr.js`, used by
the filter-graph scaler, the canvas decoders, the single-frame route and the filmstrip.
(`logs/spike.json`, `pics/render/spike_four_places.jpg`.)

- both render paths agree on 40 patches within **0.1 code**, and with the definition; no cast;
  18 % grey 126, skin (197,155,138), 203-nit white 228, 400 nits 245, 1000 nits 255;
- the real camera frame returns within ΔE 1.1 of its original (today 16);
- render time unchanged within noise (10.8 s vs 10.8 s, 6 s 4K HDR timeline);
- the editor's preview of an SDR rendition matches the spike's render within 1.1 codes mean;
- found on the way: `zscale` refuses 4:2:0 with an odd side (phone clip at 608×1081): go to
  4:4:4 first; the JPEG routes need an explicit BT.601 full-range ending (else saturated
  colours are up to 27 codes off — the spike's previews still have this).

## Pictures

Looked at: `pics/pattern_sdr_layout.png`, `pics/phone_autorotate_check.png`,
`pics/in/frame_hdr10_1080p30.jpg`, `pics/in/frame_Test_Jellyfin_1080p_HEVC_HDR10_10M.jpg`,
`pics/in/frame_Test_Jellyfin_1080p_DV_P5.jpg`, `pics/in/hdr10_1080p30_3up.jpg`,
`pics/in/Test_Jellyfin_1080p_HEVC_HDR10_10M_3up.jpg`, `pics/in/thumb_phone_hlg_vfr_rot90.jpg`,
`pics/in/phone_hlg_vfr_rot90_3up.jpg`, `pics/browser/av1_hdr10_browser_vs_refs.jpg`,
`pics/browser/editor_hevc-hdr10-4k.png`, `pics/render/hdr10-4k_hable_compare.jpg`,
`pics/render/jf-hdr10_hable_compare.jpg`, `pics/render/phone_compare.jpg`,
`pics/render/renderer_switch_grey_steps.jpg`, `pics/render/hdr10_captions.jpg`,
`pics/render/spike_four_places.jpg`, `pics/operators/pattern_pq.jpg`, `pics/operators/nasa_t1.jpg`.

Made and measured, not looked at: the other `pics/in/*_3up.jpg`, the other
`pics/browser/editor_*.png`, `pics/render/hlg-4k_*`, `jf-dv84_*`, `jf-av1-hdr10_*`, `phonefit_*`,
`spike_phone_jellyfin.jpg`, `spike_filmstrip.jpg`, `pics/operators/pattern_hlg.jpg`,
`jellyfin_hdr10.jpg`, `jellyfin_dv84_hlg.jpg`, `nasa_t4.jpg`,
`pics/browser/preview_today_vs_rendition.jpg`.

## Not tested, and why

Transcription on 4K (no provider). Person cutout on HDR (no model). Real camera HDR footage
(429 from Wikimedia). HEVC in a browser that decodes it; Firefox; Safari. Dolby Vision with
its metadata. A machine with less memory or a graphics card. Renders over 30 s at 4K.

## What my testing did to the machine

Twice the kernel killed a process for memory, both my own FFmpeg: 13.3 GB for the 8K
filmstrip (B4) and 11 GB from a badly written command of mine (fixed in
`tools/make_sdr_in_hdr.sh`). The kernel log shows no other kill.

## Running it again

    cd tools
    ./make-media.sh ../media/gen ; ./fetch-real.sh ../media/real ; ./make_sdr_in_hdr.sh
    ./server.sh start
    python3 memwatch.py $(./server.sh pids) ../logs/mem-server.jsonl --limit-mb 7000 &
    python3 stage1_previews.py <clip> … ; python3 stage1_strip_memory.py <clip> …
    node stage2_decode.mjs <clip> … ; node stage2_editor.mjs <scenario>
    python3 stage3_colours.py <tag> <clip> <time> [operator] [sourceIn]
    python3 stage4_vfr.py ; python3 stage4_banding.py ; python3 stage4_cancel.py
    python3 stage5_layers.py 2 4 8 16 24 ; python3 stage5_8k.py
    python3 make_lut.py pq ../out/lut/pq_to_sdr.cube ; python3 operators.py --speed
    ./server.sh stop

The project is registered first (`POST /api/projects`, folder `media/`; answer kept in
`data/project.json`). The render batches of stages 3–4 were short inline scripts around
`render.py` and `edl.py`; results in `logs/stage3.json`.
