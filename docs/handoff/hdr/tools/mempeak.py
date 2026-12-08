"""Peak of a memwatch log between two times: mempeak.peak(log, t0, t1) -> (mb, breakdown, killed)."""
import json


def peak(log, t0, t1):
    best, by, killed = 0, {}, []
    for line in open(log):
        try:
            r = json.loads(line)
        except ValueError:
            continue
        if not (t0 <= r["t"] <= t1 + 0.5):
            continue
        if "killed" in r:
            killed.append(r)
        elif r["mb"] > best:
            best, by = r["mb"], r["by"]
    return best, by, killed
