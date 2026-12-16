"""Frame grabbing, reference conversions and colour-difference measurement.

All differences are measured in CIELAB (D65) after reading the 8-bit RGB a viewer's
SDR screen would be sent, treating that RGB as sRGB. "Lightness" is L* (0..100),
"saturation" is the chroma C*ab = hypot(a*, b*).
"""
import subprocess

import numpy as np
from PIL import Image, ImageDraw, ImageFont

FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"

# The reference: scene light via zscale, tone-mapped, back to BT.709. `{op}` is the operator.
TONEMAP = (
    "zscale=t=linear:npl={npl},format=gbrpf32le,zscale=p=bt709,"
    "tonemap=tonemap={op}:desat=0{extra},zscale=t=bt709:m=bt709:r=tv,format=yuv420p"
)
# What NearEdit does today: the right matrix, nothing else.
NO_TONEMAP = "scale=in_color_matrix=bt2020:out_color_matrix=bt709:out_range=tv,format=yuv420p"
# Decode of an SDR BT.709 picture to the RGB a screen is sent.
TO_RGB = "scale=in_color_matrix=bt709:in_range=tv:out_range=pc:flags=bicubic+accurate_rnd+full_chroma_int,format=rgb24"


def reference_filter(op="hable", npl=100, extra=""):
    return TONEMAP.format(op=op, npl=npl, extra=extra)


def grab(path, time=0.0, vf=None, size=None, pre=None, frames=1, threads=2):
    """One frame (or `frames`) as uint8 RGB [h, w, 3] (or [n, h, w, 3]) through `vf`.

    `vf` must end in a BT.709 limited-range YUV picture (or be None for such a file);
    TO_RGB is appended. `size` = (w, h) of the result, needed to shape the bytes.
    """
    chain = ",".join(x for x in [vf, f"scale={size[0]}:{size[1]}:flags=area" if size and vf != "raw" else None, TO_RGB] if x)
    cmd = ["nice", "-n", "10", "ffmpeg", "-v", "error", "-nostdin", "-threads", str(threads)]
    cmd += (pre or []) + ["-ss", f"{time:.4f}", "-i", path, "-frames:v", str(frames), "-vf", chain,
                          "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]
    out = subprocess.run(cmd, capture_output=True, check=True).stdout
    w, h = size if size else probe_size(path)
    a = np.frombuffer(out, np.uint8).reshape(-1, h, w, 3)
    return a[0] if frames == 1 else a


def probe_size(path):
    out = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries",
                          "stream=width,height", "-of", "csv=p=0", path], capture_output=True, text=True).stdout
    w, h = out.strip().split(",")[:2]
    return int(w), int(h)


def srgb_to_lab(rgb8):
    rgb = rgb8.astype(np.float64) / 255.0
    lin = np.where(rgb <= 0.04045, rgb / 12.92, ((rgb + 0.055) / 1.055) ** 2.4)
    m = np.array([[0.4124564, 0.3575761, 0.1804375], [0.2126729, 0.7151522, 0.0721750], [0.0193339, 0.1191920, 0.9503041]])
    xyz = lin @ m.T / np.array([0.95047, 1.0, 1.08883])
    f = np.where(xyz > 216 / 24389, np.cbrt(xyz), (24389 / 27 * xyz + 16) / 116)
    lab = np.empty_like(f)
    lab[..., 0] = 116 * f[..., 1] - 16
    lab[..., 1] = 500 * (f[..., 0] - f[..., 1])
    lab[..., 2] = 200 * (f[..., 1] - f[..., 2])
    return lab


def shrink(rgb8, factor):
    """Box-average by an integer factor, so codec noise and 1-px edges do not set the 'worst'."""
    h, w = rgb8.shape[:2]
    h2, w2 = h // factor * factor, w // factor * factor
    a = rgb8[:h2, :w2].astype(np.float64).reshape(h2 // factor, factor, w2 // factor, factor, 3).mean(axis=(1, 3))
    return np.clip(np.round(a), 0, 255).astype(np.uint8)


def difference(a_rgb8, b_rgb8, factor=8):
    """How far picture a is from picture b. Lightness and saturation, mean and worst."""
    la, lb = srgb_to_lab(shrink(a_rgb8, factor)), srgb_to_lab(shrink(b_rgb8, factor))
    dl = la[..., 0] - lb[..., 0]
    ca, cb = np.hypot(la[..., 1], la[..., 2]), np.hypot(lb[..., 1], lb[..., 2])
    dc = ca - cb
    de = np.sqrt(((la - lb) ** 2).sum(axis=-1))
    coloured = cb > 10
    return {
        "dL_mean": float(np.abs(dl).mean()), "dL_signed": float(dl.mean()), "dL_worst": float(np.abs(dl).max()),
        "dC_mean": float(np.abs(dc).mean()), "dC_signed": float(dc.mean()), "dC_worst": float(np.abs(dc).max()),
        "dE_mean": float(de.mean()), "dE_worst": float(de.max()),
        "sat_ratio": float(ca[coloured].mean() / cb[coloured].mean()) if coloured.any() else float("nan"),
    }


def fmt(d):
    return (f"lightness: mean |dL*| {d['dL_mean']:5.1f} (signed {d['dL_signed']:+5.1f}), worst {d['dL_worst']:5.1f}   "
            f"saturation: mean |dC*| {d['dC_mean']:5.1f} (signed {d['dC_signed']:+5.1f}), worst {d['dC_worst']:5.1f}, "
            f"ratio {d['sat_ratio']:.2f}   dE76 mean {d['dE_mean']:5.1f} worst {d['dE_worst']:5.1f}")


def montage(images, labels, out, cell_width=640, columns=None, pad=6):
    """Side-by-side picture with a caption under each image."""
    columns = columns or len(images)
    font = ImageFont.truetype(FONT, 18)
    cells = []
    for img, label in zip(images, labels):
        im = Image.fromarray(img) if isinstance(img, np.ndarray) else img
        im = im.convert("RGB")
        h = round(im.height * cell_width / im.width)
        im = im.resize((cell_width, h), Image.LANCZOS)
        cell = Image.new("RGB", (cell_width, h + 50), (24, 24, 24))
        cell.paste(im, (0, 0))
        d = ImageDraw.Draw(cell)
        for i, line in enumerate(str(label).split("\n")[:2]):
            d.text((6, h + 3 + i * 22), line, fill=(235, 235, 235), font=font)
        cells.append(cell)
    rows = (len(cells) + columns - 1) // columns
    ch = max(c.height for c in cells)
    sheet = Image.new("RGB", (columns * cell_width + (columns + 1) * pad, rows * ch + (rows + 1) * pad), (0, 0, 0))
    for i, cell in enumerate(cells):
        sheet.paste(cell, (pad + (i % columns) * (cell_width + pad), pad + (i // columns) * (ch + pad)))
    sheet.save(out, quality=92)
    return out
