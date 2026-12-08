#!/usr/bin/env python3
"""Where it falls over: many 4K clips on screen at once (a grid of n layers, 4 s, 1080p
timeline, standard preset), through the filter graph and — with a title on top — through
the canvas path. A 7 GB safety limit on the server's process tree protects the shared
machine: 'stopped_by_safety_limit' means the render passed 7 GB and was stopped by this
test, not by NearEdit. Usage: stage5_layers.py <n> [<n> ...]
"""
import json
import math
import sys

import edl
import render

FILES = [("real/jf-4k-hevc-hdr10/Test_Jellyfin_4K_HEVC_HDR10_40M.mp4", 5.0), ("gen/hdr10_2160p30.mp4", 0.0), ("gen/hlg_2160p30.mp4", 0.0),
         ("real/jf-4k-dv-p84/Test_Jellyfin_4K_DV_P8.4.mp4", 9.0), ("gen/sdr10_2160p30.mp4", 0.0), ("real/jf-4k-hevc-hdr10/Test_Jellyfin_4K_HEVC_HDR10_40M.mp4", 15.0)]
DUR = 4
out = {}
for n in [int(a) for a in sys.argv[1:]]:
    side = math.ceil(math.sqrt(n))
    tracks = []
    for i in range(n):
        rel, start = FILES[i % len(FILES)]
        col, row = i % side, i // side
        x = ((col + 0.5) / side - 0.5) * 1920
        y = ((row + 0.5) / side - 0.5) * 1080
        tracks.append([edl.clip(rel, 0, DUR, start, cid=f"v{i}", transform={"fit": "contain", "scaleX": 1 / side, "scaleY": 1 / side, "x": x, "y": y})])
    for name, doc in (("plain", edl.doc(tracks)), ("titled", edl.doc([[edl.title(f"{n} layers", 0, DUR)]] + tracks))):
        r = render.render(f"layers{n}_{name}", doc)
        out[f"{n} {name}"] = {k: r.get(k) for k in ("status", "seconds", "fps", "peak_mb", "peak_by", "stopped_by_safety_limit", "error", "segments")}
        if r.get("stopped_by_safety_limit"):
            print("   (stopped by this test's 7 GB safety limit)")
allr = {}
try:
    allr = json.load(open(edl.S + "/logs/stage5-layers.json"))
except OSError:
    pass
allr.update(out)
json.dump(allr, open(edl.S + "/logs/stage5-layers.json", "w"), indent=1)
