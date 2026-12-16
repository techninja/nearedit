"""Known patches of the generated test picture: where they are and reading them from a frame."""
import numpy as np

GREY_STEPS = [0, 0.5, 2, 10, 25, 50, 100, 203, 400, 700, 1000, 2000, 4000]
BAR_NAMES = ["white", "yellow", "cyan", "green", "magenta", "red", "blue", "black"]
PATCH_NAMES = ["dark skin", "light skin", "foliage", "blue sky", "18% grey", "orange"]


def layout(w, h):
    """name -> (x, y) centre of each flat patch for a w x h picture of the pattern."""
    m = round(0.03 * min(w, h))
    iw, ih = w - 2 * m, h - 2 * m
    p = {}
    for i, n in enumerate(BAR_NAMES):
        p[f"709 {n}"] = (m + (i + 0.5) / 8 * iw, m + 0.07 * ih)
        p[f"2020 {n}"] = (m + (i + 0.5) / 16 * iw, m + 0.20 * ih)
    for i, n in enumerate(PATCH_NAMES):
        p[n] = (m + (0.5 + (i + 0.5) / 12) * iw, m + 0.20 * ih)
    for i, n in enumerate(GREY_STEPS):
        p[f"grey {n} nits"] = (m + (i + 0.5) / 13 * iw, m + 0.31 * ih)
    for i, n in enumerate(["red", "green", "blue"]):
        p[f"light {n} 1000 nits"] = (m + (0.65 + i * 0.1) * iw, m + 0.59 * ih)
    p["sun centre 4000 nits"] = (m + 0.15 * iw, m + 0.59 * ih)
    p["white 203 nits"] = (m + 0.95 * iw, m + 0.59 * ih)
    p["margin grey 36 nits"] = (w / 2, m / 2)
    return p


def read(rgb, w=None, h=None, box=0.006):
    """Mean RGB of each patch from an [H, W, 3] picture that shows the whole pattern."""
    H, W = rgb.shape[:2]
    r = max(2, int(box * W))
    out = {}
    for name, (x, y) in layout(W, H).items():
        x, y = int(round(x)), int(round(y))
        out[name] = rgb[max(0, y - r): y + r, max(0, x - r): x + r].reshape(-1, 3).mean(axis=0)
    return out


def code(rgb, rect=None, full=(3840, 2160)):
    """The 20-bit frame id from the barcode.

    rect = (x, y, w, h) of the pattern inside rgb (default: the whole picture);
    full = the size the pattern was generated at (its block width is a whole number there).
    """
    H, W = rgb.shape[:2]
    x0, y0, w, h = rect or (0, 0, W, H)
    k = w / full[0]
    m = round(0.03 * min(full))
    iw, ih = full[0] - 2 * m, full[1] - 2 * m
    b = int(iw / 40)
    lum = []
    for i in range(22):
        x = int(round(x0 + (m + (i + 0.45) * b) * k))
        y = int(round(y0 + (m + 0.95 * ih) * k))
        lum.append(float(rgb[y - 1: y + 2, x - 1: x + 2].mean()))
    if lum[0] - lum[1] < 40:
        return None
    mid = (lum[0] + lum[1]) / 2
    v = 0
    for i in range(20):
        v = v * 2 + (1 if lum[i + 2] > mid else 0)
    return v


def codes_of(path, rect=None, full=(3840, 2160), size=(960, 540)):
    """The frame id of every frame of a rendered file (read at a reduced size)."""
    import subprocess
    raw = subprocess.run(["nice", "-n", "10", "ffmpeg", "-v", "error", "-nostdin", "-threads", "2", "-i", path, "-vf",
                          f"scale={size[0]}:{size[1]}:flags=area,format=gray", "-f", "rawvideo", "-"], capture_output=True, check=True).stdout
    frames = np.frombuffer(raw, np.uint8).reshape(-1, size[1], size[0])
    k = size[0] / 1920.0
    r = tuple(v * k for v in rect) if rect else None
    return [code(f, r, full) for f in frames]
