#!/usr/bin/env bash
# Real camera pictures in an HDR10 container with a known right answer: seconds 20-23 and
# 60-63 of NASA's "Moving Water in Space" (public domain, SDR BT.709), placed in PQ / BT.2020
# the way BT.2408 maps SDR into HDR (display light, gamma 2.4, SDR white = 203 nits).
# A correct HDR->SDR conversion must give the original picture back.
# Also writes the SDR original at the same size as the ground truth.
set -euo pipefail
S="$(cd "$(dirname "$0")/.." && pwd)"
SRC="$S/media/real/nasa-8k-water/Moving_Water_in_Space-8K~orig.mp4"
OUT="$S/media/derived"
# two seeked inputs, reduced before anything is queued: one 8K frame is 50 MB, and a single
# input split into two trimmed branches queued 11 GB of them here (the kernel killed it)
IN=(-ss 20 -t 3 -i "$SRC" -ss 60 -t 3 -i "$SRC")
SMALL="fps=24,scale=1920:960:flags=area:in_range=pc:out_range=pc,pad=1920:1080:0:60"
CUT="[0:v]$SMALL[a];[1:v]$SMALL[b];[a][b]concat=n=2:v=1,format=rgb48le"
nice -n 10 ffmpeg -v error -nostdin -y -threads 2 "${IN[@]}" -filter_complex "$CUT" -f rawvideo - |
python3 -c '
import sys, numpy as np
M = np.array([[0.6274, 0.3293, 0.0433], [0.0691, 0.9195, 0.0114], [0.0164, 0.0880, 0.8956]])
n = 1920 * 1080 * 6
while True:
    buf = sys.stdin.buffer.read(n)
    if len(buf) < n: break
    sdr = np.frombuffer(buf, np.uint16).reshape(1080, 1920, 3) / 65535.0
    nits = (sdr ** 2.4) @ M.T * 203.0
    y = np.clip(nits / 10000.0, 0, 1) ** (2610 / 16384)
    pq = ((3424 / 4096 + 2413 / 4096 * 32 * y) / (1 + 2392 / 4096 * 32 * y)) ** (2523 / 4096 * 128)
    sys.stdout.buffer.write(np.round(pq * 65535).astype(np.uint16).tobytes())
' |
nice -n 10 ffmpeg -v error -nostdin -y -f rawvideo -pix_fmt rgb48le -video_size 1920x1080 -framerate 24 -i - \
  -vf "zscale=matrix=2020_ncl:range=limited,format=yuv420p10le" -c:v libx265 -preset veryfast -crf 16 -tag:v hvc1 \
  -x265-params "log-level=error:pools=2:hdr10=1:colorprim=bt2020:transfer=smpte2084:colormatrix=bt2020nc:range=limited:repeat-headers=1:max-cll=203,120" \
  -color_primaries bt2020 -color_trc smpte2084 -colorspace bt2020nc -color_range tv "$OUT/nasa_sdr_as_hdr10_1080p.mp4"
nice -n 10 ffmpeg -v error -nostdin -y -threads 2 "${IN[@]}" -filter_complex "${CUT%,format=rgb48le},scale=out_color_matrix=bt709:out_range=tv,format=yuv420p" \
  -c:v libx264 -preset veryfast -crf 12 -threads 2 -color_primaries bt709 -color_trc bt709 -colorspace bt709 -color_range tv "$OUT/nasa_sdr_original_1080p.mp4"
ls -la "$OUT"/nasa_*
