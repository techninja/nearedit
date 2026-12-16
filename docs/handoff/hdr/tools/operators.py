#!/usr/bin/env python3
"""Tone-mapping operators side by side, on the calibrated pattern and on real pictures.

Candidates (each is an FFmpeg filter chain ending in 8-bit BT.709):
  none     what NearEdit does today (matrix only)
  hable    zscale -> linear (npl=100), tonemap=hable, -> BT.709     (the usual FFmpeg recipe)
  mobius   same with tonemap=mobius
  clip203  zscale -> linear (npl=203), tonemap=clip: SDR white = 203 nits, highlights clipped
  mobius203  zscale -> linear (npl=203), tonemap=mobius:param=0.5:peak=4.926 (1000 nits)
  lut      the prototype in make_lut.py (BT.2390 roll-off above 0.75 x 203 nits, colour ratios kept)
Measures: the real-camera round trip (NASA footage carried in HDR10, against its SDR original),
where the pattern's known patches land, how much highlight detail survives, and speed.
"""
import json
import os
import subprocess
import sys
import time

import numpy as np

import colour
import patches

S = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = S + "/pics/operators"
LUT = S + "/out/lut/{t}_to_sdr.cube"


def chain(op, transfer="pq"):
    if op == "none":
        return colour.NO_TONEMAP
    if op in ("hable", "mobius", "reinhard"):
        return colour.reference_filter(op, 100)
    if op == "clip203":
        return colour.reference_filter("clip", 203)
    if op == "mobius203":  # SDR white = 203 nits, untouched below half of it, shoulder up to 1000 nits
        return colour.reference_filter("mobius", 203, ":param=0.5:peak=4.926")
    if op == "lut":
        return ("scale=in_color_matrix=bt2020:flags=bicubic+accurate_rnd+full_chroma_int,format=gbrp10le,"
                f"lut3d=file={LUT.format(t=transfer)}:interp=tetrahedral,"
                "scale=out_color_matrix=bt709:out_range=tv:flags=bicubic+accurate_rnd,format=yuv420p")
    raise ValueError(op)


def sdr_truth():
    """Codes of the pattern's patches at or below reference white, as an SDR camera with
    white = 203 nits records them (BT.709 primaries, display gamma 2.4)."""
    srgb = lambda v: np.where(np.array(v) / 255 <= 0.04045, np.array(v) / 255 / 12.92, ((np.array(v) / 255 + 0.055) / 1.055) ** 2.4)
    code = lambda lin: 255 * np.clip(np.array(lin, float), 0, 1) ** (1 / 2.4)
    bars = dict(zip(patches.BAR_NAMES, [(1, 1, 1), (1, 1, 0), (0, 1, 1), (0, 1, 0), (1, 0, 1), (1, 0, 0), (0, 0, 1), (0, 0, 0)]))
    nat = dict(zip(patches.PATCH_NAMES, [(115, 82, 68), (194, 150, 130), (87, 108, 67), (98, 122, 157), (119, 119, 119), (214, 126, 44)]))
    t = {f"709 {k}": code(v) for k, v in bars.items()}
    t.update({k: code(srgb(v)) for k, v in nat.items()})
    t.update({f"grey {n} nits": code([n / 203] * 3) for n in patches.GREY_STEPS})
    t["margin grey 36 nits"] = code([36 / 203] * 3)
    return t


OPS = ["none", "hable", "mobius", "clip203", "mobius203", "lut"]
M = lambda rel: f"{S}/media/{rel}"
size = (1920, 1080)
result = {}

# 1. real camera pictures with a known answer
truth_file, hdr_file = M("derived/nasa_sdr_original_1080p.mp4"), M("derived/nasa_sdr_as_hdr10_1080p.mp4")
for t in (1.0, 4.5):
    truth = colour.grab(truth_file, t, None, size)
    shots, labels = [truth], ["the SDR original (ground truth)"]
    for op in OPS:
        got = colour.grab(hdr_file, t, chain(op), size)
        d = colour.difference(got[60:1020], truth[60:1020])
        result.setdefault("nasa_round_trip", {}).setdefault(op, []).append(d)
        shots.append(got)
        labels.append(f"{op}: dE {d['dE_mean']:.1f} mean / {d['dE_worst']:.1f} worst\nlightness {d['dL_signed']:+.1f}, saturation x{d['sat_ratio']:.2f}")
    colour.montage(shots, labels, f"{OUT}/nasa_t{t:.0f}.jpg", cell_width=640, columns=3)

# 2. the calibrated pattern (PQ and HLG) and the real HDR test videos
for tag, rel, t, transfer in [("pattern_pq", "gen/hdr10_1080p30.mp4", 2.0, "pq"), ("pattern_hlg", "gen/hlg_1080p30.mp4", 2.0, "hlg"),
                              ("jellyfin_hdr10", "real/jf-1080p-hevc-hdr10/Test_Jellyfin_1080p_HEVC_HDR10_10M.mp4", 7.0, "pq"),
                              ("jellyfin_dv84_hlg", "real/jf-4k-dv-p84/Test_Jellyfin_4K_DV_P8.4.mp4", 7.0, "hlg")]:
    shots, labels = [], []
    sdr_master = colour.grab(M("gen/sdr8_1080p30_h264.mp4"), 2.0, None, size) if tag.startswith("pattern") else None
    for op in OPS:
        got = colour.grab(M(rel), t, chain(op, transfer) + ",scale=1920:1080:flags=bicubic", size)
        shots.append(got)
        labels.append(op)
        if sdr_master is not None:
            p = patches.read(got)
            truth = sdr_truth()
            lab = lambda v: colour.srgb_to_lab(np.clip(np.round(v), 0, 255).astype(np.uint8)[None, None])[0, 0]
            below = [k for k in p if k.startswith("709 ") or k in patches.PATCH_NAMES or k in ("grey 10 nits", "grey 25 nits", "grey 50 nits", "grey 100 nits", "margin grey 36 nits")]
            de = [float(np.linalg.norm(lab(p[k]) - lab(truth[k]))) for k in below]
            L = {k: float(lab(p[k])[0]) for k in p}
            hue = lambda v: float(np.degrees(np.arctan2(lab(v)[2], lab(v)[1])))
            result.setdefault(tag, {})[op] = {
                "dE_to_sdr_master_below_white_mean": round(float(np.mean(de)), 1), "dE_to_sdr_master_below_white_worst": round(float(np.max(de)), 1),
                "code": {k: [round(float(x)) for x in p[k]] for k in ("18% grey", "light skin", "grey 203 nits", "grey 400 nits", "grey 1000 nits", "grey 4000 nits", "709 red", "light red 1000 nits", "light blue 1000 nits")},
                "L_steps_203_400_1000_4000": [round(L[f"grey {n} nits"], 1) for n in (203, 400, 1000, 4000)],
                "hue_light_red_blue": [round(hue(p["light red 1000 nits"])), round(hue(p["light blue 1000 nits"]))],
                "hue_sdr_red_blue": [round(hue(truth["709 red"])), round(hue(truth["709 blue"]))],
            }
    if sdr_master is not None:
        shots.append(sdr_master)
        labels.append("the same scene filmed in SDR (BT.709 OETF; clips above 203 nits)")
    colour.montage(shots, labels, f"{OUT}/{tag}.jpg", cell_width=640, columns=3)

# 3. speed: 4K HEVC HDR10 -> 1080p, 120 frames, decode + filter only, two threads
if "--speed" in sys.argv:
    src = M("gen/hdr10_2160p30.mp4")
    for op in OPS:
        for order in ("tone-map at 4K, then reduce", "reduce to 1080p, then tone-map"):
            small = "scale=1920:1080:flags=bicubic"
            vf = f"{chain(op)},{small}" if order.startswith("tone") else f"{small},{chain(op)}"
            t0 = time.time()
            subprocess.run(["nice", "-n", "10", "ffmpeg", "-v", "error", "-nostdin", "-threads", "2", "-filter_threads", "2", "-i", src, "-frames:v", "120",
                            "-vf", vf, "-f", "null", "-"], check=True)
            dt = time.time() - t0
            result.setdefault("speed_fps_4k_to_1080", {}).setdefault(op, {})[order] = round(120 / dt, 1)
            print(op, order, round(120 / dt, 1), "fps")
json.dump(result, open(S + "/logs/operators.json", "w"), indent=1)
for op in OPS:
    r = result["nasa_round_trip"][op]
    print(f"{op:8} NASA round trip: dE mean {np.mean([x['dE_mean'] for x in r]):5.1f} worst {max(x['dE_worst'] for x in r):5.1f} | "
          f"lightness {np.mean([x['dL_signed'] for x in r]):+5.1f} | saturation x{np.mean([x['sat_ratio'] for x in r]):.2f}")
for tag in ("pattern_pq", "pattern_hlg"):
    for op in OPS:
        r = result[tag][op]
        print(f"{tag:11} {op:8} dE to SDR master (<= white) {r['dE_to_sdr_master_below_white_mean']:5.1f} / {r['dE_to_sdr_master_below_white_worst']:5.1f}  L* of 203/400/1000/4000: {r['L_steps_203_400_1000_4000']}  18% grey {r['code']['18% grey']} skin {r['code']['light skin']} white203 {r['code']['grey 203 nits']} red1000 {r['code']['light red 1000 nits']} hues {r['hue_light_red_blue']} (sdr {r['hue_sdr_red_blue']})")
