#!/usr/bin/env python3
"""Prototype of ONE definition of "how an HDR source becomes the SDR picture": a 3D LUT.

  make_lut.py <pq|hlg> <out.cube> [--size 65] [--peak 1000] [--white 203] [--knee 0.5]

Input of the LUT : full-range R'G'B' in BT.2020, encoded PQ (ST 2084) or HLG.
Output           : full-range R'G'B' in BT.709, gamma 2.4 (BT.1886 inverse), SDR.
The mapping, in display light:
  1. decode to nits (PQ EOTF; HLG inverse OETF + OOTF for a 1000-nit display, gamma 1.2);
  2. BT.2020 -> BT.709 primaries, scaled so that `white` nits (203, HDR reference white) is 1.0;
  3. tone curve on the brightest channel, the other two keeping their ratio to it (no hue
     shift): up to `knee` (0.5 = about 100 nits: skin, grass, a grey card) nothing changes, so
     those come out exactly as an SDR camera would have recorded them; from there to `peak`
     nits a shoulder (extended Reinhard, slope 1 at the knee) lands on 1.0;
  4. a channel BT.709 cannot hold is cut at zero; encode with gamma 1/2.4.
Used with FFmpeg's lut3d filter (in every build; no zimg needed):
  scale=in_color_matrix=bt2020:in_range=tv:out_range=pc,format=gbrp10le,
  lut3d=file=<out.cube>:interp=tetrahedral,
  scale=out_color_matrix=bt709:out_range=tv,format=yuv420p
"""
import sys

import numpy as np

M2020_TO_709 = np.array([[1.660491, -0.587641, -0.072850], [-0.124550, 1.132900, -0.008349], [-0.018151, -0.100579, 1.118730]])
M1, M2, C1, C2, C3 = 2610 / 16384, 2523 / 4096 * 128, 3424 / 4096, 2413 / 4096 * 32, 2392 / 4096 * 32


def pq_eotf(e):
    p = np.clip(e, 0, 1) ** (1 / M2)
    return 10000.0 * (np.maximum(p - C1, 0) / (C2 - C3 * p)) ** (1 / M1)


def pq_oetf(nits):
    y = np.clip(nits / 10000.0, 0, 1) ** M1
    return ((C1 + C2 * y) / (1 + C3 * y)) ** M2


def hlg_to_nits(e, peak=1000.0, gamma=1.2):
    a, b, c = 0.17883277, 0.28466892, 0.55991073
    e = np.clip(e, 0, 1)
    scene = np.where(e <= 0.5, e * e / 3.0, (np.exp((e - c) / a) + b) / 12.0)
    ys = scene @ np.array([0.2627, 0.6780, 0.0593])
    return peak * scene * (np.maximum(ys, 1e-9) ** (gamma - 1))[..., None]


def roll_off(x, peak, knee):
    """Tone curve on relative light (1.0 = SDR white = `white` nits).

    Identity up to `knee`; above it a shoulder that starts with slope 1 (no kink), rises
    evenly and reaches exactly 1.0 at `peak` (extended Reinhard: u(1 + u/m^2)/(1 + u)).
    """
    m = (peak - knee) / (1 - knee)
    u = (np.minimum(x, peak) - knee) / (1 - knee)
    return np.where(x <= knee, x, knee + (1 - knee) * u * (1 + u / (m * m)) / (1 + u))


def hdr_to_sdr(rgb_code, transfer, white=203.0, peak=1000.0, knee=0.5):
    """[..., 3] HDR code values (0..1, BT.2020) -> [..., 3] SDR code values (0..1, BT.709, gamma 2.4)."""
    nits = np.stack([pq_eotf(rgb_code[..., i]) for i in range(3)], -1) if transfer == "pq" else hlg_to_nits(rgb_code)
    lin = (nits / white) @ M2020_TO_709.T  # BT.709 primaries, 1.0 = SDR white; may be negative or far above 1
    bright = lin.max(axis=-1)
    scale = np.where(bright > knee, roll_off(bright, peak / white, knee) / np.maximum(bright, 1e-9), 1.0)
    # the brightest channel follows the curve, the others keep their ratio to it (no hue shift);
    # what BT.709 cannot hold (a negative channel) is cut at zero
    return np.clip(lin * scale[..., None], 0, 1) ** (1 / 2.4)


def write_cube(path, transfer, size=65, **kw):
    g = np.linspace(0, 1, size)
    b, gg, r = np.meshgrid(g, g, g, indexing="ij")  # .cube: red changes fastest
    out = hdr_to_sdr(np.stack([r, gg, b], -1).reshape(-1, 3), transfer, **kw)
    with open(path, "w") as f:
        f.write(f'TITLE "HDR ({transfer}, BT.2020) to SDR (BT.709, gamma 2.4)"\nLUT_3D_SIZE {size}\n')
        np.savetxt(f, out, fmt="%.6f")


if __name__ == "__main__":
    a = sys.argv
    opt = lambda name, d: float(a[a.index(name) + 1]) if name in a else d
    write_cube(a[2], a[1], size=int(opt("--size", 65)), white=opt("--white", 203.0), peak=opt("--peak", 1000.0), knee=opt("--knee", 0.5))
