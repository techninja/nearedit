#!/usr/bin/env python3
"""Cancelling a 4K render, and two renders at once.

Cancel: start a render on a 3840x2160 timeline (each path), cancel after 6 s with
DELETE /jobs/:id, then watch how long until no FFmpeg / worker process is left under the
server, whether the work directory and partial output are gone, and what the job says.
Two at once: two POST /render in a row; what the second one does while the first runs.
"""
import glob
import json
import os
import subprocess
import time

import edl
import ne

S = edl.S
PID = json.load(open(S + "/data/project.json"))["id"]
SERVER = int(subprocess.run([S + "/scripts/server.sh", "pids"], capture_output=True, text=True).stdout.split()[0])


def children():
    out = subprocess.run(["ps", "-eo", "pid,ppid,comm"], capture_output=True, text=True).stdout.splitlines()[1:]
    rows = [l.split(None, 2) for l in out]
    kids, frontier = [], {str(SERVER)}
    while frontier:
        nxt = {r[0] for r in rows if r[1] in frontier}
        kids += [r for r in rows if r[1] in frontier]
        frontier = nxt
    return [f"{r[2]}:{r[0]}" for r in kids]


out = {}
rel, dur = "real/jf-4k-hevc-hdr10/Test_Jellyfin_4K_HEVC_HDR10_40M.mp4", 20
for name, doc in (("ffmpeg path", edl.plain(rel, dur, False, resolution="3840x2160")),
                  ("canvas path", edl.titled(rel, dur, False, resolution="3840x2160"))):
    before = set(os.listdir(S + "/data/renders"))
    st, r, _ = ne.call("POST", "/render", {"projectId": PID, "edl": doc, "preset": "standard", "filename": f"cancel-{name.split()[0]}"})
    time.sleep(6)
    running = children()
    progress = ne.call("GET", f"/jobs/{r['jobId']}")[1].get("progress")
    t0 = time.time()
    st2, r2, _ = ne.call("DELETE", f"/jobs/{r['jobId']}")
    gone = None
    while time.time() - t0 < 30:
        if not children():
            gone = round(time.time() - t0, 2)
            break
        time.sleep(0.05)
    time.sleep(0.5)
    job = ne.call("GET", f"/jobs/{r['jobId']}")[1]
    left = sorted(set(os.listdir(S + "/data/renders")) - before)
    out[name] = {"processes_while_running": len(running), "progress_at_cancel": progress, "delete_status": st2,
                 "seconds_until_no_child_process": gone, "job_status": job.get("status"), "job_error": job.get("error"),
                 "left_in_renders_dir": left, "work_dirs_left": glob.glob(S + "/data/renders/.work-*")}
    print(name, json.dumps(out[name]))

# two at once (RENDER_CONCURRENCY is 1 by default)
docs = [edl.plain("gen/hdr10_2160p30.mp4", 8), edl.titled("gen/sdr8_2160p30_h264.mp4", 8)]
ids, t0 = [], time.time()
for i, d in enumerate(docs):
    st, r, _ = ne.call("POST", "/render", {"projectId": PID, "edl": d, "preset": "standard", "filename": f"two-at-once-{i}"})
    ids.append(r.get("jobId"))
time.sleep(1.5)
states = [ne.call("GET", f"/jobs/{j}")[1].get("status") for j in ids]
done = [ne.wait_job(j)[0] for j in ids]
out["two at once"] = {"status_after_1.5s": states, "final": [j["status"] for j in done], "total_seconds": round(time.time() - t0, 1),
                      "errors": [j.get("error") for j in done]}
print("two at once", json.dumps(out["two at once"]))
json.dump(out, open(S + "/logs/stage4-cancel.json", "w"), indent=1)
