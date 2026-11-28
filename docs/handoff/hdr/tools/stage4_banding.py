#!/usr/bin/env python3
"""10-bit sources and banding: the shallow ramp (5..20 nits over the full width; the left third is read: 5..10 nits) of the test
picture, read from the luma of NearEdit's 8-bit output. A ramp shows bands when the flat
runs are long and the steps even; dithering trades them for noise. Counted per file:
distinct luma levels along the ramp, the longest flat run in pixels, and how many of the
levels between the lowest and highest are missing (two quantisations in a row skip codes).
"""
import json
import subprocess

import numpy as np

import edl

S = edl.S
runs = json.load(open(S + "/logs/stage3.json"))


def ramp_row(path, vf=None, t=2.0):
    chain = ",".join(x for x in [vf, "format=gray"] if x)
    raw = subprocess.run(["ffmpeg", "-v", "error", "-ss", str(t), "-i", path, "-frames:v", "1", "-vf", chain, "-f", "rawvideo", "-"],
                         capture_output=True, check=True).stdout
    img = np.frombuffer(raw, np.uint8).reshape(1080, 1920)
    m = round(0.03 * 1080)
    y = m + round(0.465 * (1080 - 2 * m))
    # the left third only (the title of the canvas-path render crosses the middle); 12 rows averaged,
    # so dither shows as fractions
    return img[y - 6: y + 6, m + 8: 620].astype(float).mean(axis=0)


def describe(row):
    q = np.round(row)
    levels = np.unique(q)
    runs_, start = [], 0
    for i in range(1, len(q) + 1):
        if i == len(q) or q[i] != q[start]:
            runs_.append(i - start)
            start = i
    span = int(levels.max() - levels.min() + 1)
    return {"levels": int(len(levels)), "span": span, "missing_levels": span - int(len(levels)), "longest_flat_run_px": int(max(runs_)),
            "mean_run_px": round(float(np.mean(runs_)), 1), "dithered": bool(np.mean(np.abs(row - q)) > 0.05)}


out = {}
for tag, src, ref_vf in [
    ("sdr10-4k", "gen/sdr10_2160p30.mp4", "zscale=w=1920:h=1080:dither=error_diffusion,format=yuv420p"),
    ("hdr10-4k", "gen/hdr10_2160p30.mp4", "zscale=w=1920:h=1080,zscale=t=linear:npl=203,format=gbrpf32le,zscale=p=bt709,tonemap=mobius:param=0.5:peak=4.926:desat=0,zscale=t=bt709:m=bt709:r=tv:dither=error_diffusion,format=yuv420p"),
]:
    for name in ("plain", "titled"):
        out[f"{tag} NearEdit {name}"] = describe(ramp_row(runs[f"{tag}_{name}_1080|standard"]["output"]))
    out[f"{tag} reference (one conversion, error-diffusion dither)"] = describe(ramp_row(edl.media(src), ref_vf))
    out[f"{tag} reference without dither"] = describe(ramp_row(edl.media(src), ref_vf.replace(":dither=error_diffusion", "").replace("dither=error_diffusion,", "")))
for k, v in out.items():
    print(f"{k:58}", v)
json.dump(out, open(S + "/logs/stage4-banding.json", "w"), indent=1)
