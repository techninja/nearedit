#!/usr/bin/env bash
# Makes the generated test clips. Every property is known (see gen_pattern.py).
# Usage: make-media.sh <output-dir> [clip-name ...]   (no names = all)
# Considerate by design: one encoder at a time, nice 10, two encoder threads.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
OUT="${1:?output dir}"; shift || true
WANT=("$@")
mkdir -p "$OUT"
NICE="nice -n 10"
FF="ffmpeg -hide_banner -v error -nostdin -y"
MD='master-display=G(13250,34500)B(7500,3000)R(34000,16000)WP(15635,16450)L(40000000,50):max-cll=4000,400'
want() { [ ${#WANT[@]} -eq 0 ] && return 0; for w in "${WANT[@]}"; do [ "$w" = "$1" ] && return 0; done; return 1; }
beeps() { # $1 = seconds: a 1 kHz, 50 ms beep on every whole second over a quiet 220 Hz tone
  echo "aevalsrc='0.5*sin(2*PI*1000*t)*lt(mod(t,1),0.05)+0.02*sin(2*PI*220*t)|0.5*sin(2*PI*1000*t)*lt(mod(t,1),0.05)+0.02*sin(2*PI*220*t)':s=48000:d=$1"
}
raw() { echo "-f rawvideo -pix_fmt rgb48le -video_size $1 -framerate $2 -i -"; }

# hevc <name> <size> <fps> <frames> <transfer pq|hlg|sdr> <keyint> [extra x265 params]
hevc() {
  local name=$1 size=$2 fps=$3 frames=$4 tr=$5 keyint=$6 extra=${7:-}
  want "$name" || return 0
  local prim=bt2020 trc matrix=bt2020nc zm=2020_ncl x265
  case $tr in
    pq)  trc=smpte2084;    x265="hdr10=1:$MD:" ;;
    hlg) trc=arib-std-b67; x265="" ;;
    sdr) trc=bt709; prim=bt709; matrix=bt709; zm=709; x265="" ;;
  esac
  local dur; dur=$(python3 -c "print($frames/$fps)")
  echo ">> $name ($size $fps fps, $frames frames, $tr)"
  python3 "$HERE/gen_pattern.py" --size "$size" --frames "$frames" --fps "$fps" --transfer "$tr" |
    $NICE $FF $(raw "$size" "$fps") -f lavfi -i "$(beeps "$dur")" \
      -vf "zscale=matrix=$zm:range=limited,format=yuv420p10le" \
      -c:v libx265 -preset veryfast -crf 20 -tag:v hvc1 \
      -x265-params "log-level=error:pools=2:frame-threads=1:${x265}colorprim=$prim:transfer=$trc:colormatrix=$matrix:range=limited:repeat-headers=1:keyint=$keyint:min-keyint=$keyint${extra:+:$extra}" \
      -color_primaries "$prim" -color_trc "$trc" -colorspace "$matrix" -color_range tv \
      -c:a aac -b:a 128k -shortest -movflags +faststart "$OUT/$name"
}

# h264 <name> <size> <fps> <frames> <pix_fmt> <keyint> [extra x264 opts...]
h264() {
  local name=$1 size=$2 fps=$3 frames=$4 pix=$5 keyint=$6; shift 6
  want "$name" || return 0
  local dur; dur=$(python3 -c "print($frames/$fps)")
  echo ">> $name ($size $fps fps, $frames frames, sdr $pix)"
  python3 "$HERE/gen_pattern.py" --size "$size" --frames "$frames" --fps "$fps" --transfer sdr |
    $NICE $FF $(raw "$size" "$fps") -f lavfi -i "$(beeps "$dur")" \
      -vf "zscale=matrix=709:range=limited,format=$pix" \
      -c:v libx264 -preset veryfast -crf 18 -threads 2 -g "$keyint" -keyint_min "$keyint" -sc_threshold 0 "$@" \
      -color_primaries bt709 -color_trc bt709 -colorspace bt709 -color_range tv \
      -c:a aac -b:a 128k -shortest -movflags +faststart "$OUT/$name"
}

# --- the HDR and 4K set ---------------------------------------------------------------
hevc hdr10_2160p30.mp4   3840x2160 30 240 pq  60
hevc hlg_2160p30.mp4     3840x2160 30 180 hlg 60
hevc hdr10_2160p60.mp4   3840x2160 60 300 pq  120
hevc sdr10_2160p30.mp4   3840x2160 30 180 sdr 60
h264 sdr8_2160p30_h264.mp4 3840x2160 30 240 yuv420p 60
# one keyframe in 20 s, B-frames, open GOP: the worst case for a seek
h264 longgop_2160p30_h264.mp4 3840x2160 30 600 yuv420p 600 -bf 3 -x264-params open-gop=1
hevc longgop_hdr10_2160p30.mp4 3840x2160 30 300 pq 300 "open-gop=1:bframes=4"
# small HDR clips for quick colour work (colour does not depend on size)
hevc hdr10_1080p30.mp4   1920x1080 30 150 pq  60
hevc hlg_1080p30.mp4     1920x1080 30 150 hlg 60
h264 sdr8_1080p30_h264.mp4 1920x1080 30 150 yuv420p 60
h264 sdr10_1080p30_h264hi10.mp4 1920x1080 30 150 yuv420p10le 60

# --- phone style: HEVC HLG in .mov, portrait by rotation metadata, variable frame rate, AAC 44.1k ---
if want phone_hlg_vfr_rot90.mov; then
  echo ">> phone_hlg_vfr_rot90.mov (stored 3840x2160, displayed 2160x3840, VFR ~29.2 fps)"
  FR=234 # 8.2 s with the dropped frames
  python3 "$HERE/gen_pattern.py" --size 2160x3840 --frames $FR --fps 30 --transfer hlg --vfr --stored-rotation 90 |
    $NICE $FF $(raw 3840x2160 30) -f lavfi -i "$(beeps 8.3 | sed 's/s=48000/s=44100/')" \
      -vf "settb=1/90000,setpts='((N+floor(N/37))/30+0.004*sin(1.3*N))/TB',zscale=matrix=2020_ncl:range=limited,format=yuv420p10le" \
      -fps_mode passthrough -enc_time_base 1:90000 -video_track_timescale 90000 \
      -c:v libx265 -preset veryfast -crf 20 -tag:v hvc1 \
      -x265-params "log-level=error:pools=2:frame-threads=1:colorprim=bt2020:transfer=arib-std-b67:colormatrix=bt2020nc:range=limited:repeat-headers=1:keyint=30:min-keyint=30" \
      -color_primaries bt2020 -color_trc arib-std-b67 -colorspace bt2020nc -color_range tv \
      -c:a aac -b:a 128k -ar 44100 -shortest "$OUT/.phone_unrotated.mov"
  # the display matrix is container metadata: add it without re-encoding
  $FF -display_rotation:v:0 90 -i "$OUT/.phone_unrotated.mov" -c copy -movflags +faststart \
      -metadata com.apple.quicktime.make=TestPhone "$OUT/phone_hlg_vfr_rot90.mov"
  rm -f "$OUT/.phone_unrotated.mov"
fi

# --- larger than 4K, for the breaking tests ---
h264 sdr8_5k_2880p30_h264.mp4 5120x2880 30 90 yuv420p 60
hevc hdr10_8k_4320p30.mp4 7680x4320 30 60 pq 30
h264 sdr8_8k_4320p30_h264.mp4 7680x4320 30 60 yuv420p 30
echo done
