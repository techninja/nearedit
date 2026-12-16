#!/usr/bin/env python3
"""Variable frame rate: does the picture stay in step with the sound over the clip?

The phone-style clip's barcode holds each frame's own timestamp in milliseconds and its
sound has a beep on every whole second. In NearEdit's render (30 fps timeline, clip set to
`contain` so the barcode is in view), output frame n is shown at n/30 s:
  picture error = n/30 - (timestamp read from the frame)   -> 0 .. one source frame is right
  sound error   = beep onset - nearest whole second
Usage: stage4_vfr.py   (reads the phonefit renders from logs/stage3.json)
"""
import json
import math
import subprocess

import numpy as np

import edl
import patches

S = edl.S
runs = json.load(open(S + "/logs/stage3.json"))
rect = ((1920 - 607.5) / 2, 0, 607.5, 1080)
src_times = [(n + n // 37) / 30.0 + 0.004 * math.sin(1.3 * n) for n in range(234)]
out = {}
for name in ("plain", "titled"):
    f = runs[f"phonefit_{name}_1080|standard"]["output"]
    codes = patches.codes_of(f, rect=rect, full=(2160, 3840), size=(1920, 1080))
    err, wrong = [], 0
    for n, c in enumerate(codes):
        if c is None:
            continue
        t = n / 30.0
        shown = c / 1000.0
        # the frame a player shows at t: the latest one that has started (NearEdit allows 0.3 of a frame early)
        due = max([s for s in src_times if s <= t + 0.3 / 30], default=src_times[0])
        err.append(t - shown)
        wrong += abs(shown - due) > 0.0015
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", f, "-ac", "1", "-ar", "48000", "-f", "f32le", "-"], capture_output=True, check=True).stdout
    a = np.abs(np.frombuffer(raw, np.float32))
    env = np.convolve(a, np.ones(48) / 48, mode="same") > 0.1
    onsets = [i / 48000 for i in np.where(env[1:] & ~env[:-1])[0]]
    snd = [o - round(o) for o in onsets]
    third = len(err) // 3
    out[name] = {"frames": len(codes), "read": len(err), "not_the_due_frame": int(wrong),
                 "picture_lag_ms_first_third": round(1000 * float(np.mean(err[:third])), 1),
                 "picture_lag_ms_last_third": round(1000 * float(np.mean(err[-third:])), 1),
                 "picture_lag_ms_min_max": [round(1000 * min(err), 1), round(1000 * max(err), 1)],
                 "beeps": [round(o, 3) for o in onsets], "sound_error_ms_max": round(1000 * max(abs(x) for x in snd), 1) if snd else None}
    print(name, json.dumps(out[name]))
json.dump(out, open(S + "/logs/stage4-vfr.json", "w"), indent=1)
