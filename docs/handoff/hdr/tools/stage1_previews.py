#!/usr/bin/env python3
"""Stage 1 — coming in: thumbnails and quick-look frames, their time and their colours.

For each clip: the filmstrip (GET /previews/thumbnail), a single frame (GET /previews/frame)
at 360 and 1080 px, and the frame's distance from (a) a tone-mapped reference and
(b) a plain matrix conversion. Writes pics/in/<clip>_3up.jpg and logs/stage1.json.
Usage: stage1_previews.py <relative media path> [...]
"""
import io
import json
import os
import sys

import numpy as np
from PIL import Image

import colour
import ne

S = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = S + "/pics/in"
os.makedirs(OUT, exist_ok=True)
LOG = S + "/logs/stage1.json"
results = json.load(open(LOG)) if os.path.exists(LOG) else {}
pid = json.load(open(S + "/data/project.json"))["id"]
media = {m["relativePath"]: m for m in ne.call("GET", f"/media?projectId={pid}")[1]["data"]}

for rel in sys.argv[1:]:
    item = media[rel]
    path, tag = item["filePath"], os.path.basename(rel).rsplit(".", 1)[0]
    r = {"listed": {k: item[k] for k in ("width", "height", "fps", "duration", "rotation", "hasAudio")}}
    st, body, dt = ne.call("GET", f"/previews/thumbnail?path={ne.q(path)}&cols=10&height=90", raw=True)
    r["thumbnail"] = {"status": st, "seconds": round(dt, 2), "bytes": len(body)}
    if st == 200:
        open(f"{OUT}/thumb_{tag}.jpg", "wb").write(body)
    else:
        r["thumbnail"]["error"] = body[:300].decode("utf8", "replace")
    t = round((item["duration"] or 0) * 0.4, 3)
    for height in (360, 1080):
        st, body, dt = ne.call("GET", f"/previews/frame?path={ne.q(path)}&time={t}&height={height}", raw=True)
        r[f"frame{height}"] = {"status": st, "seconds": round(dt, 2), "bytes": len(body)}
        if st == 200:
            open(f"{OUT}/frame{height}_{tag}.jpg", "wb").write(body)
        else:
            r[f"frame{height}"]["error"] = body[:300].decode("utf8", "replace")
    if r["frame1080"]["status"] == 200:
        got = np.asarray(Image.open(f"{OUT}/frame1080_{tag}.jpg").convert("RGB"))
        size = (got.shape[1], got.shape[0])
        pre = []
        try:
            ref = colour.grab(path, t, colour.reference_filter("hable"), size, pre)
            plain = colour.grab(path, t, colour.NO_TONEMAP, size, pre)
            if ref.shape == got.shape:
                r["vs_tonemapped"] = colour.difference(got, ref)
                r["vs_plain"] = colour.difference(got, plain)
                colour.montage([got, ref, plain],
                               ["NearEdit quick look (/previews/frame)", "reference: zscale + tonemap=hable", "no tone mapping (matrix only)"],
                               f"{OUT}/{tag}_3up.jpg")
                print(tag, "\n   vs tone-mapped:", colour.fmt(r["vs_tonemapped"]), "\n   vs plain:      ", colour.fmt(r["vs_plain"]))
            else:
                r["note"] = f"shape differs: quick look {got.shape} reference {ref.shape}"
        except Exception as err:  # an SDR clip has nothing to tone-map
            r["note"] = str(err)[:200]
    results[rel] = r
    print(tag, json.dumps({k: v for k, v in r.items() if not k.startswith("vs_")}))
    json.dump(results, open(LOG, "w"), indent=1)
