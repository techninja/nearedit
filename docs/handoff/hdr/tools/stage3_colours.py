#!/usr/bin/env python3
"""Stage 3 — the colours of NearEdit's renders against the two references.

For a source clip and the two renders of it (filter-graph path, canvas path): one frame of
each render, the same frame of the source through a proper tone-mapping chain
(zscale -> linear, tonemap, -> BT.709) and through a matrix-only conversion. Distances in
CIELAB lightness and chroma (mean and worst, on 8x8 box averages); a three-up picture.
Usage: stage3_colours.py <tag> <source rel> <time> [operator] [sourceIn of the clip]
"""
import json
import os
import sys

import numpy as np

import colour

S = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
tag, rel, t = sys.argv[1], sys.argv[2], float(sys.argv[3])
op = sys.argv[4] if len(sys.argv) > 4 else "hable"
src_t = t + (float(sys.argv[5]) if len(sys.argv) > 5 else 0.0)  # the clip's sourceIn
runs = json.load(open(S + "/logs/stage3.json"))
src = f"{S}/media/{rel}"
out = {}
plain_render = runs.get(f"{tag}_plain_1080|standard", {}).get("output")
canvas_render = runs.get(f"{tag}_titled_1080|standard", {}).get("output")
size = (1920, 1080)
# The render fits the source into the frame; the references are scaled the same way (letterboxed).
fit = "scale=1920:1080:force_original_aspect_ratio=decrease:flags=bicubic+accurate_rnd,pad=1920:1080:(ow-iw)/2:(oh-ih)/2"
ref = colour.grab(src, src_t, f"{colour.reference_filter(op)},{fit}", size)
plain = colour.grab(src, src_t, f"{colour.NO_TONEMAP},{fit}", size)
shots, labels = [], []
mask_rows = None
if plain_render:
    a = colour.grab(plain_render, t, None, size)
    out["ffmpeg_path_vs_tonemapped"] = colour.difference(a, ref)
    out["ffmpeg_path_vs_plain"] = colour.difference(a, plain)
    shots.append(a); labels.append("NearEdit render, filter-graph path")
if canvas_render:
    b = colour.grab(canvas_render, t, None, size)
    if plain_render:  # leave the title's rows out of the canvas path's numbers
        rows = np.abs(b.astype(int) - a.astype(int)).max(axis=(1, 2)) > 40
        idx = np.where(rows)[0]
        keep = np.ones(1080, bool)
        if len(idx):
            keep[max(0, idx.min() - 16): idx.max() + 16] = False
        out["canvas_rows_measured"] = int(keep.sum())
        out["canvas_path_vs_tonemapped"] = colour.difference(b[keep], ref[keep])
        out["canvas_path_vs_plain"] = colour.difference(b[keep], plain[keep])
        out["canvas_vs_ffmpeg_path"] = colour.difference(b[keep], a[keep])
    shots.append(b); labels.append("NearEdit render, canvas path (title over it)")
shots += [ref, plain]
labels += [f"reference: zscale linear + tonemap={op} + BT.709", "no tone mapping (matrix only)"]
pic = f"{S}/pics/render/{tag}_{op}_compare.jpg"
colour.montage(shots, labels, pic, cell_width=800, columns=2)
out["picture"] = pic
for k, v in out.items():
    if isinstance(v, dict):
        print(f"{k:28}", colour.fmt(v))
log = S + "/logs/stage3-colours.json"
allr = json.load(open(log)) if os.path.exists(log) else {}
allr[f"{tag}|{op}"] = out
json.dump(allr, open(log, "w"), indent=1)
print(pic)
