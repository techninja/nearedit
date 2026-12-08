#!/usr/bin/env python3
"""Where it falls over: 8K sources and an 8K timeline (4 s each; 7 GB safety limit as in
stage5_layers.py)."""
import json

import edl
import render

N = "real/nasa-8k-water/Moving_Water_in_Space-8K~orig.mp4"   # 8192x4096, HEVC 8-bit, 23.976 fps
J = "real/jf-8k-dv-p81/Test_Jellyfin_8K_DV_P8.1.mp4"          # 7680x4320, HEVC 10-bit PQ, 60 fps
out = {}


def go(tag, doc, preset="standard"):
    r = render.render(tag, doc, preset=preset)
    out[f"{tag}|{preset}"] = {k: r.get(k) for k in ("status", "engines", "seconds", "fps", "peak_mb", "peak_by", "stopped_by_safety_limit", "error", "width", "height", "size_mb")}
    if r.get("stopped_by_safety_limit"):
        print("   (stopped by this test's 7 GB safety limit)")


v = lambda rel, s: edl.clip(rel, 0, 4, s, cid="v1")
go("8k-nasa_plain_1080", edl.doc([[v(N, 20)]], [[edl.clip(N, 0, 4, 20, cid="a1")]]))
go("8k-nasa_titled_1080", edl.doc([[edl.title("8K source", 0, 4)], [v(N, 20)]], [[edl.clip(N, 0, 4, 20, cid="a1")]]))
go("8k-jf_plain_1080", edl.doc([[v(J, 5)]]))
go("8k-jf_titled_1080", edl.doc([[edl.title("8K source", 0, 4)], [v(J, 5)]]))
go("8k-nasa_plain_2160", edl.doc([[v(N, 20)]], resolution="3840x2160"))
go("8k-nasa_plain_8k", edl.doc([[v(N, 20)]], resolution="7680x4320", fps=24), preset="draft")
go("8k-nasa_plain_8k", edl.doc([[v(N, 20)]], resolution="7680x4320", fps=24))
go("8k-nasa_titled_8k", edl.doc([[edl.title("8K timeline", 0, 4, size=360)], [v(N, 20)]], resolution="7680x4320", fps=24), preset="draft")
go("8k-nasa_titled_8k", edl.doc([[edl.title("8K timeline", 0, 4, size=360)], [v(N, 20)]], resolution="7680x4320", fps=24))
go("too-big", edl.doc([[v(N, 20)]], resolution="8192x8200"))
json.dump(out, open(edl.S + "/logs/stage5-8k.json", "w"), indent=1)
