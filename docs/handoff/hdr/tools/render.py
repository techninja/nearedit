"""Run one render through POST /api/render and measure it.

render(name, doc, preset) -> dict with: status, seconds, frames, fps, peak memory of the
server process tree (server + canvas workers + every FFmpeg; from memwatch.py), peak size of
the work directory (<data>/renders/.work-*), the output file and the job's warnings / error.
Results accumulate in logs/stage3.json.
"""
import glob
import json
import os
import threading
import time

import mempeak
import ne

S = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOG = S + "/logs/stage3.json"
PID = json.load(open(S + "/data/project.json"))["id"]


def _du(path):
    total = 0
    for root, _, files in os.walk(path):
        for f in files:
            try:
                total += os.path.getsize(os.path.join(root, f))
            except OSError:
                pass
    return total


def render(name, doc, preset="standard", range_=None, extra=None, quiet=False, save=True):
    body = {"projectId": PID, "edl": doc, "preset": preset, "filename": name}
    if range_:
        body["range"] = {"start": range_[0], "end": range_[1]}
    body.update(extra or {})
    st, plan, _ = ne.call("POST", "/render/plan", body)
    engines = sorted({s.get("engine") for s in plan.get("segments", [])}) if st == 200 else []
    t0 = time.time()
    st, r, _ = ne.call("POST", "/render", body)
    out = {"name": name, "preset": preset, "engines": engines, "segments": len(plan.get("segments", [])) if st == 200 else 0}
    if st != 202:
        out.update(status=f"refused {st}", error=r)
        return _keep(out, quiet, save)
    peak_work = [0]
    stop = threading.Event()

    def watch():
        while not stop.is_set():
            for d in glob.glob(S + "/data/renders/.work-*"):
                peak_work[0] = max(peak_work[0], _du(d))
            stop.wait(0.25)

    th = threading.Thread(target=watch, daemon=True)
    th.start()
    job, dt = ne.wait_job(r["jobId"], poll=0.25, timeout=3600)
    stop.set()
    th.join()
    time.sleep(0.3)
    mb, by, killed = mempeak.peak(S + "/logs/mem-server.jsonl", t0, time.time())
    res = ne.call("GET", f"/jobs/{r['jobId']}/result")[1] if job["status"] == "complete" else {}
    frames = round((res.get("duration") or 0) * (res.get("fps") or 0))
    out.update(status=job["status"], error=job.get("error") or "", log=job.get("log", [])[-3:], seconds=round(dt, 1),
               frames=frames, fps=round(frames / dt, 1) if dt else 0, peak_mb=mb, peak_by=by,
               stopped_by_safety_limit=bool(killed), work_mb=round(peak_work[0] / 1e6, 1),
               output=res.get("output"), size_mb=round((res.get("size") or 0) / 1e6, 2),
               width=res.get("width"), height=res.get("height"), warnings=res.get("warnings"), jobId=r["jobId"])
    return _keep(out, quiet, save)


def _keep(out, quiet, save):
    if save:
        allr = json.load(open(LOG)) if os.path.exists(LOG) else {}
        allr[f"{out['name']}|{out['preset']}"] = out
        json.dump(allr, open(LOG, "w"), indent=1)
    if not quiet:
        keys = ("status", "engines", "seconds", "frames", "fps", "peak_mb", "work_mb", "size_mb", "width", "height", "error", "warnings")
        print(f"{out['name']:34} {out['preset']:8}", {k: out.get(k) for k in keys if out.get(k) not in (None, "", [])})
    return out
