# Brief 3 — More Ways to Export, and Chapters from Markers

**Agreed with the owner; not built.**

## Where things stand

Every render is H.264 + AAC in MP4, 8-bit, in three presets — `draft`,
`standard`, `high` (`src/api/render/presets.js`,
`docs/app-spec/RENDER.md`). Beside the video a render can write subtitles
(`srt`, `vtt`) and a credits file (`txt`, `md`). The document has markers
with labels (`src/utils/edl/markers.js` — `addMarker`, `renameMarker`),
which do nothing at export.

## What to build

1. **Formats**, each offered only when this machine's FFmpeg can write it
   (the render already asks FFmpeg what it can do — `capabilities`):

   | For | Format |
   | --- | ------ |
   | The web without patents | WebM: VP9 or AV1 picture, Opus sound |
   | Handing over to another editor | ProRes 422 in MOV (`prores_ks`), sound uncompressed |
   | Smaller files | HEVC in MP4 (tagged so Apple players open it) |
   | A short loop | Animated WebP and GIF, with a size warning |
   | Sound only | WAV, M4A, MP3 |
   | One frame | PNG of the frame at the cursor (the `frame` command exists) |

2. **Where it is going**, as named choices over the formats: a video
   site at the timeline's size; a vertical short; "small enough to send"
   (a target size in megabytes → the bitrate is worked out, two-pass).
   The timeline's shape is already the document's; a preset does not
   change it, it says so when the two disagree.
3. **Chapters from markers**: named markers become chapters in the file
   (MP4 and MKV/WebM carry them; written through an FFmpeg metadata
   file) and a text file in the form video sites read (`00:00 Title`
   per line, the first at zero, at least three, none shorter than ten
   seconds — say which rule a timeline breaks). A marker without a label
   is not a chapter.
4. **Loudness**: a target for the whole programme belongs here too — see
   [brief 8](./08-audio-cleanup.md); build the switch in the dialog
   once, for both.

## Notes

- The canvas path encodes from raw frames, so every format works for it
  as for the FFmpeg path — but check the pixel format each encoder wants
  (ProRes 422 is 10-bit 4:2:2; alpha would need 4444, a separate choice
  worth offering for a title over nothing).
- Parity tests compare through "each preset": add the new ones with
  honest tolerances, or mark lossy-palette formats (GIF) as not compared.
- The job's result already lists side files; chapters and the text file
  join them.

## Ownership suggestion

One agent: `src/api/render/**` (presets, plan, side files), a pure
`chapters(edl)` beside the markers in `src/utils/edl/`, the export dialog and
`export-options` (shared — its notes for web clips, cutouts, credits and
generated clips stay as they are), `bin/lib/renderCommand.js`, docs
`RENDER.md`.

## Acceptance

- Each format rendered here and probed: codec, pixel format, duration,
  frame count, chapters present and at the right times.
- A file of each kind opened in Chromium where it can play; a frame
  compared with the compositor's.
- A machine without an encoder (simulate through the capability list)
  does not offer its format and says why.
