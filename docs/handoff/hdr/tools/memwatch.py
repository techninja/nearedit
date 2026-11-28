#!/usr/bin/env python3
"""Samples the memory of a process tree (the server, its canvas workers and every FFmpeg).

  memwatch.py <root-pid> <out.jsonl> [--limit-mb N] [--interval 0.1]

Every interval it sums the resident memory (VmRSS) of the root and all its descendants and
appends a line when a new peak is reached or once a second. With --limit-mb it is also a
safety net for a shared machine: when the tree exceeds the limit, the ffmpeg processes in
THIS tree (never anything else) are killed and the event is recorded.
"""
import json
import os
import signal
import sys
import time


def tree(root):
    parents = {}
    for name in os.listdir("/proc"):
        if not name.isdigit():
            continue
        try:
            with open(f"/proc/{name}/stat") as f:
                data = f.read()
            rest = data[data.rindex(")") + 2:].split()
            parents[int(name)] = (int(rest[1]), data[data.index("(") + 1:data.rindex(")")])
        except (OSError, ValueError):
            continue
    kids = {}
    for pid, (ppid, _) in parents.items():
        kids.setdefault(ppid, []).append(pid)
    out, stack = [], [root]
    while stack:
        pid = stack.pop()
        if pid in parents:
            out.append((pid, parents[pid][1]))
            stack.extend(kids.get(pid, []))
    return out


def rss_kb(pid):
    try:
        with open(f"/proc/{pid}/status") as f:
            for line in f:
                if line.startswith("VmRSS:"):
                    return int(line.split()[1])
    except OSError:
        pass
    return 0


def main():
    root, out = int(sys.argv[1]), sys.argv[2]
    limit = float(sys.argv[sys.argv.index("--limit-mb") + 1]) if "--limit-mb" in sys.argv else 0
    interval = float(sys.argv[sys.argv.index("--interval") + 1]) if "--interval" in sys.argv else 0.1
    peak, last = 0, 0
    with open(out, "a") as log:
        while os.path.exists(f"/proc/{root}"):
            procs = tree(root)
            sizes = [(pid, name, rss_kb(pid)) for pid, name in procs]
            total = sum(s for _, _, s in sizes) / 1024
            now = time.time()
            if total > peak or now - last >= 1:
                peak = max(peak, total)
                by = {}
                for _, name, s in sizes:
                    by[name] = by.get(name, 0) + s / 1024
                log.write(json.dumps({"t": round(now, 2), "mb": round(total), "n": len(sizes),
                                      "by": {k: round(v) for k, v in by.items()}}) + "\n")
                log.flush()
                last = now
            if limit and total > limit:
                victims = [pid for pid, name, _ in sizes if name == "ffmpeg"]
                for pid in victims:
                    try:
                        os.kill(pid, signal.SIGKILL)
                    except OSError:
                        pass
                log.write(json.dumps({"t": round(now, 2), "killed": victims, "at_mb": round(total)}) + "\n")
                log.flush()
            time.sleep(interval)


if __name__ == "__main__":
    main()
