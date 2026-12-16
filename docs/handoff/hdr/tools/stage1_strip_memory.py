#!/usr/bin/env python3
"""Memory and time of the timeline's filmstrip request for each clip.

The timeline asks for `cols = clamp(ceil(duration / 2), 4, 40)` frames at height 96
(src/utils/timeline/peaks.js stripColumns, thumbCache.js). The server makes them with one
FFmpeg that opens the file once per column (src/api/previews/thumbnail.js seekArgs).
Needs memwatch.py running on the server (logs/mem-server.jsonl). Usage: <rel path> [...]
"""
import json
import math
import os
import sys
import time

import mempeak
import ne

S = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
pid = json.load(open(S + "/data/project.json"))["id"]
media = {m["relativePath"]: m for m in ne.call("GET", f"/media?projectId={pid}")[1]["data"]}
LOG = S + "/logs/stage1-strip-memory.json"
results = json.load(open(LOG)) if os.path.exists(LOG) else {}
for rel in sys.argv[1:]:
    item = media[rel]
    cols = max(4, min(40, math.ceil((item["duration"] or 0) / 2)))
    t0 = time.time()
    st, body, dt = ne.call("GET", f"/previews/thumbnail?path={ne.q(item['filePath'])}&cols={cols}&height=96", raw=True, timeout=900)
    time.sleep(0.4)
    mb, by, killed = mempeak.peak(S + "/logs/mem-server.jsonl", t0, time.time())
    r = {"cols": cols, "status": st, "seconds": round(dt, 1), "peak_mb": mb, "by": by,
         "stopped_by_safety_limit": bool(killed), "error": None if st == 200 else body[:300].decode("utf8", "replace")}
    results[rel] = r
    print(os.path.basename(rel), json.dumps(r))
    json.dump(results, open(LOG, "w"), indent=1)
    time.sleep(1)
