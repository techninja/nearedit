#!/usr/bin/env python3
"""Calibrated test picture for HDR / 4K testing, written as raw rgb48le frames to stdout.

Every value is defined in display light (nits, linear BT.2020 RGB) and then encoded with
the requested transfer function, so each patch has a known code value:

  --transfer pq    SMPTE ST 2084 (HDR10), BT.2020 primaries
  --transfer hlg   ARIB STD-B67 (HLG) for a 1000-nit display (inverse OOTF, gamma 1.2)
  --transfer sdr   BT.709 primaries and OETF, 203 nits = code 1.0, clipped above

Layout (fractions of the inner height, after a 3 % grey margin with corner markers:
top-left red, top-right green, bottom-left blue, bottom-right white):
  A 0.00-0.14  8 bars, BT.709 primaries, 203 nits (white yellow cyan green magenta red blue black)
  B 0.14-0.26  left: 8 bars, BT.2020 primaries, 203 nits; right: skin / foliage / sky / grey patches
  C 0.26-0.36  13 grey steps: 0 0.5 2 10 25 50 100 203 400 700 1000 2000 4000 nits
  D 0.36-0.43  smooth ramp 0..1000 nits, uniform in PQ code
    0.43-0.50  shallow ramp 5..20 nits (banding test)
  E 0.50-0.68  highlights: "sun" (4000-nit peak), textured cloud 300..900 nits,
               saturated red / green / blue lights at 1000 nits, diffuse white 203
  F 0.68-0.86  moving zone plate (20..400 nits) | per-frame noise | flash block on whole seconds
    0.86-0.90  bar sweeping the width once every 2 s
  G 0.90-1.00  22-block barcode (white, black, then 20 bits of the frame id, MSB first) + text

The frame id is the frame number, or with --vfr the timestamp in milliseconds.
"""
import argparse
import math
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont

REF_WHITE = 203.0
M709_TO_2020 = np.array(
    [[0.6274, 0.3293, 0.0433], [0.0691, 0.9195, 0.0114], [0.0164, 0.0880, 0.8956]], np.float32
)
M2020_TO_709 = np.linalg.inv(M709_TO_2020).astype(np.float32)
GREY_STEPS = [0, 0.5, 2, 10, 25, 50, 100, 203, 400, 700, 1000, 2000, 4000]
BARS = [(1, 1, 1), (1, 1, 0), (0, 1, 1), (0, 1, 0), (1, 0, 1), (1, 0, 0), (0, 0, 1), (0, 0, 0)]
# sRGB values of ColorChecker-like patches: dark skin, light skin, foliage, blue sky, 18 % grey, orange
PATCHES_SRGB = [(115, 82, 68), (194, 150, 130), (87, 108, 67), (98, 122, 157), (119, 119, 119), (214, 126, 44)]
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf"


def pq_encode(nits):
    y = np.clip(nits / 10000.0, 0, 1) ** (2610 / 16384)
    return ((3424 / 4096 + 2413 / 4096 * 32 * y) / (1 + 2392 / 4096 * 32 * y)) ** (2523 / 4096 * 128)


def pq_decode(code):
    p = np.clip(code, 0, 1) ** (1 / (2523 / 4096 * 128))
    return 10000.0 * (np.maximum(p - 3424 / 4096, 0) / (2413 / 4096 * 32 - 2392 / 4096 * 32 * p)) ** (16384 / 2610)


def hlg_encode(nits_rgb, peak=1000.0, gamma=1.2):
    """Display light (nits, BT.2020) -> HLG signal for a display of `peak` nits."""
    fd = np.clip(nits_rgb, 0, peak) / peak
    yd = fd @ np.array([0.2627, 0.6780, 0.0593], np.float32)
    ys = np.maximum(yd, 1e-9) ** (1 / gamma)
    scene = fd / (ys[..., None] ** (gamma - 1))
    scene = np.clip(scene, 0, 1)
    a, b, c = 0.17883277, 0.28466892, 0.55991073
    low = np.sqrt(3 * scene)
    high = a * np.log(np.maximum(12 * scene - b, 1e-9)) + c
    return np.where(scene <= 1 / 12, low, high)


def sdr_encode(nits_rgb2020):
    """BT.2020 display nits -> BT.709 primaries, 203 nits = 1.0, BT.709 OETF."""
    rel = np.clip((nits_rgb2020 @ M2020_TO_709.T) / REF_WHITE, 0, 1)
    return np.where(rel < 0.018, 4.5 * rel, 1.099 * rel**0.45 - 0.099)


def srgb_to_linear(v):
    v = np.asarray(v, np.float32) / 255.0
    return np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)


class Pattern:
    def __init__(self, width, height, transfer, fps):
        self.w, self.h, self.transfer, self.fps = width, height, transfer, fps
        self.m = round(0.03 * min(width, height))
        self.iw, self.ih = width - 2 * self.m, height - 2 * self.m
        self.block = int(self.iw / 40)
        self.font = ImageFont.truetype(FONT, max(10, int(min(self.ih * 0.045, self.iw * 0.022))))
        self.base = self.encode(self.static_scene())
        self._zone_init()

    # ---- encoding -------------------------------------------------------
    def encode(self, nits):
        nits = np.asarray(nits, np.float32)
        if nits.ndim == 0:
            nits = np.full(3, nits, np.float32)
        if self.transfer == "pq":
            code = pq_encode(nits)
        elif self.transfer == "hlg":
            code = hlg_encode(nits)
        else:
            code = sdr_encode(nits)
        return np.round(np.clip(code, 0, 1) * 65535).astype(np.uint16)

    def rows(self, a, b):
        return self.m + round(a * self.ih), self.m + round(b * self.ih)

    def cols(self, a, b):
        return self.m + round(a * self.iw), self.m + round(b * self.iw)

    # ---- static part ----------------------------------------------------
    def static_scene(self):
        w, h, m = self.w, self.h, self.m
        s = np.empty((h, w, 3), np.float32)
        s[:] = 36.0  # margin: 18 % grey
        c = m  # corner markers
        s[:c, :c] = np.array([1, 0, 0]) @ M709_TO_2020.T * REF_WHITE
        s[:c, -c:] = np.array([0, 1, 0]) @ M709_TO_2020.T * REF_WHITE
        s[-c:, :c] = np.array([0, 0, 1]) @ M709_TO_2020.T * REF_WHITE
        s[-c:, -c:] = REF_WHITE
        # A: BT.709 bars at 203 nits
        y0, y1 = self.rows(0.0, 0.14)
        for i, bar in enumerate(BARS):
            x0, x1 = self.cols(i / 8, (i + 1) / 8)
            s[y0:y1, x0:x1] = (np.array(bar, np.float32) @ M709_TO_2020.T) * REF_WHITE
        # B: BT.2020 bars (left half), natural patches (right half)
        y0, y1 = self.rows(0.14, 0.26)
        for i, bar in enumerate(BARS):
            x0, x1 = self.cols(i / 16, (i + 1) / 16)
            s[y0:y1, x0:x1] = np.array(bar, np.float32) * REF_WHITE
        for i, patch in enumerate(PATCHES_SRGB):
            x0, x1 = self.cols(0.5 + i / 12, 0.5 + (i + 1) / 12)
            s[y0:y1, x0:x1] = (srgb_to_linear(patch) @ M709_TO_2020.T) * REF_WHITE
        # C: grey steps
        y0, y1 = self.rows(0.26, 0.36)
        n = len(GREY_STEPS)
        for i, nits in enumerate(GREY_STEPS):
            x0, x1 = self.cols(i / n, (i + 1) / n)
            s[y0:y1, x0:x1] = nits
        # D: smooth ramps
        x0, x1 = self.cols(0, 1)
        t = np.linspace(0, 1, x1 - x0, dtype=np.float32)
        y0, y1 = self.rows(0.36, 0.43)
        s[y0:y1, x0:x1] = pq_decode(t * pq_encode(np.float32(1000.0)))[None, :, None]
        y0, y1 = self.rows(0.43, 0.50)
        s[y0:y1, x0:x1] = (5 + 15 * t)[None, :, None]
        # E: highlights
        y0, y1 = self.rows(0.50, 0.68)
        hh = y1 - y0
        x0, x1 = self.cols(0, 0.3)  # sun
        yy, xx = np.mgrid[0:hh, 0 : x1 - x0].astype(np.float32)
        r = np.hypot(xx - (x1 - x0) / 2, yy - hh / 2) / (hh / 2)
        s[y0:y1, x0:x1] = (60 + 3940 * np.exp(-((r / 0.45) ** 2)))[..., None] * np.array([1.0, 0.97, 0.9])
        x0, x1 = self.cols(0.3, 0.6)  # cloud texture, 300..900 nits
        yy, xx = np.mgrid[0:hh, 0 : x1 - x0].astype(np.float32)
        k = 2 * math.pi / (hh / 3)
        cloud = 600 + 300 * np.sin(xx * k) * np.sin(yy * k * 1.3 + xx * k * 0.2)
        s[y0:y1, x0:x1] = cloud[..., None]
        for i, light in enumerate([(1, 0.02, 0.02), (0.02, 1, 0.02), (0.02, 0.02, 1)]):  # neon at 1000 nits
            x0, x1 = self.cols(0.6 + i * 0.1, 0.7 + i * 0.1)
            rgb = np.array(light, np.float32)
            rgb = rgb / (rgb @ np.array([0.2627, 0.6780, 0.0593])) * 1000.0
            s[y0:y1, x0:x1] = np.minimum(rgb, 10000.0)
        x0, x1 = self.cols(0.9, 1.0)
        s[y0:y1, x0:x1] = REF_WHITE
        # F / G backgrounds
        y0, y1 = self.rows(0.68, 1.0)
        x0, x1 = self.cols(0, 1)
        s[y0:y1, x0:x1] = 2.0
        return s

    # ---- per-frame parts --------------------------------------------------
    def _zone_init(self):
        y0, y1 = self.rows(0.68, 0.86)
        x0, x1 = self.cols(0, 0.6)
        yy, xx = np.mgrid[0 : y1 - y0, 0 : x1 - x0].astype(np.float32)
        cx, cy = (x1 - x0) / 2, (y1 - y0) / 2
        self.zone_r2 = ((xx - cx) ** 2 + (yy - cy) ** 2) * (math.pi / (2.2 * (x1 - x0)))
        self.zone_box = (y0, y1, x0, x1)
        self.rng = np.random.default_rng(7)

    def frame(self, index, time, frame_id, flash):
        f = self.base.copy()
        # zone plate, phase moving with time
        y0, y1, x0, x1 = self.zone_box
        zone = 210 + 190 * np.cos(self.zone_r2 - time * 2 * math.pi * 1.5)
        f[y0:y1, x0:x1] = self.encode(np.repeat(zone[..., None], 3, axis=2))
        # noise
        nx0, nx1 = self.cols(0.6, 0.85)
        noise = self.rng.uniform(10, 120, (y1 - y0, nx1 - nx0, 1)).astype(np.float32)
        f[y0:y1, nx0:nx1] = self.encode(np.repeat(noise, 3, axis=2))
        # flash on whole seconds
        fx0, fx1 = self.cols(0.87, 0.98)
        f[y0:y1, fx0:fx1] = self.encode(np.float32(REF_WHITE if flash else 2.0))
        # sweeping bar (once across in 2 s)
        by0, by1 = self.rows(0.86, 0.90)
        bar_w = max(4, round(self.iw * 0.01))
        bx = self.m + int(((time / 2.0) % 1.0) * (self.iw - bar_w))
        f[by0:by1, bx : bx + bar_w] = self.encode(np.float32(REF_WHITE))
        # barcode
        gy0, gy1 = self.rows(0.91, 0.99)
        b = self.block
        bits = [1, 0] + [(frame_id >> (19 - i)) & 1 for i in range(20)]
        white, black = self.encode(np.float32(REF_WHITE)), self.encode(np.float32(0.5))
        for i, bit in enumerate(bits):
            f[gy0:gy1, self.m + i * b : self.m + (i + 1) * b - 2] = white if bit else black
        # text
        tx0 = self.m + 22 * b + b // 2
        tw, th = self.w - self.m - tx0, gy1 - gy0
        if tw > 40:
            img = Image.new("L", (tw, th), 0)
            ImageDraw.Draw(img).text((4, 2), f"{self.transfer} {index:05d} {time:8.3f}s", fill=255, font=self.font)
            mask = np.asarray(img, np.float32) / 255.0
            f[gy0:gy1, tx0 : tx0 + tw] = self.encode((2.0 + mask * (REF_WHITE - 2.0))[..., None] * np.ones(3, np.float32))
        return f


def vfr_time(n):
    """Phone-like timestamps: nominal 30 fps, small jitter, a dropped frame every 37."""
    return (n + n // 37) / 30.0 + 0.004 * math.sin(1.3 * n)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--size", default="3840x2160", help="displayed size WxH")
    ap.add_argument("--frames", type=int, default=150)
    ap.add_argument("--fps", type=float, default=30.0)
    ap.add_argument("--transfer", choices=["pq", "hlg", "sdr"], default="pq")
    ap.add_argument("--vfr", action="store_true", help="frame id = timestamp in ms of vfr_time(n)")
    ap.add_argument("--stored-rotation", type=int, default=0, choices=[0, 90, 270],
                    help="write frames turned so that this display rotation shows them upright")
    args = ap.parse_args()
    w, h = (int(v) for v in args.size.lower().split("x"))
    pattern = Pattern(w, h, args.transfer, args.fps)
    times = [vfr_time(n) if args.vfr else n / args.fps for n in range(args.frames)]
    seconds = {}
    for n, t in enumerate(times):  # the frame nearest each whole second flashes
        k = round(t)
        if abs(t - k) < abs(seconds.get(k, (9, 0))[0]):
            seconds[k] = (t - k, n)
    flashes = {n for (_, n) in seconds.values()}
    out = sys.stdout.buffer
    for n, t in enumerate(times):
        frame_id = round(t * 1000) if args.vfr else n
        f = pattern.frame(n, t, frame_id, n in flashes)
        if args.stored_rotation == 90:
            # ffprobe reports this file's display matrix as rotation=90; FFmpeg's autorotate (and a
            # player) then turns the stored frame a quarter turn counter-clockwise, so the upright
            # picture is stored turned clockwise. Checked by looking at an auto-rotated frame.
            f = np.rot90(f, -1)
        elif args.stored_rotation == 270:
            f = np.rot90(f, 1)
        out.write(np.ascontiguousarray(f).tobytes())
    out.flush()


if __name__ == "__main__":
    main()
