# The 4K and HDR Test Run's Scripts

An archive, not maintained code: what the test run of 28 November 2026
used to make its clips and take its measurements
([the findings](../FINDINGS.md)). They are kept so that whoever builds
[the fix](../../briefs/04-hdr-and-4k.md) can make the same clips and
measure the same things before and after. They are outside the project's
size and style rules on purpose; nothing in NearEdit imports them.

They expect: FFmpeg 6.1 with `libx265`, `zscale` and `tonemap`; Python 3
with `numpy` and Pillow; for the browser stages, Playwright. They talk to a
NearEdit server of their own on port 6701 (`server.sh`, `ne.py`,
`stage2_*.mjs` — change the port there), started with a private data
folder. Work in a scratch folder outside the repository: the clips are
large, and test footage is never committed.

| Script | What it does |
| ------ | ------------ |
| `gen_pattern.py`, `make-media.sh` | The generated clips: a test picture defined in display light (bars, skin and sky patches, grey steps from 0 to 4000 nits, ramps, a frame-number barcode), encoded as HDR10, HLG, 4K 60p, a phone-style clip (rotated, variable frame rate), 10-bit SDR, 8-bit controls, long-GOP clips |
| `fetch-real.sh` | Real footage: Jellyfin's codec test clips (CC BY-SA 4.0) and one NASA clip (public domain), with a neutral client name and checksums |
| `make_sdr_in_hdr.sh` | Real camera pictures carried in HDR10, with the original as the known right answer |
| `colour.py`, `patches.py`, `operators.py`, `make_lut.py` | Colour differences between pictures; the tone-mapping operators compared; a 3D-LUT of the recommended curve |
| `stage1_*.py` | Thumbnails, quick look, analysis; memory of filmstrips |
| `stage2_*.mjs` | What the browser can decode; the editor's preview (scrub, play) |
| `stage3_colours.py`, `render.py`, `edl.py` | Renders through both paths against reference conversions |
| `stage4_*.py` | Variable frame rate, banding, cancelling |
| `stage5_*.py` | Many 4K layers; 8K |
| `memwatch.py`, `mempeak.py`, `runmem.sh` | Memory of a process tree over time, with a limit that stops a runaway FFmpeg |
| `spike_previews.mjs` | The spike's preview routes |

A warning from the run itself: an 8K filmstrip took 13.3 GB before the
kernel killed it. Run `memwatch.py` with a limit beside anything heavy.
