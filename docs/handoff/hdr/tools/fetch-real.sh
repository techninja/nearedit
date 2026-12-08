#!/usr/bin/env bash
# Fetches the real test footage. Openly licensed or public domain only; a neutral client
# name; nothing about the project in any request. Each file goes in its own directory.
#   Jellyfin test videos  — courtesy of Gnattu, CC BY-SA 4.0 — https://repo.jellyfin.org/test-videos/
#   NASA Image and Video Library — public domain (NASA media usage guidelines) — https://images.nasa.gov/
# Usage: fetch-real.sh <dest-dir>
set -uo pipefail
DEST="${1:?dest dir}"
UA="media-test-client/1.0"
J="https://repo.jellyfin.org/test-videos"
get() { # get <subdir> <url> ; the file keeps its name with spaces turned into underscores
  local dir="$DEST/$1" url="$2"
  local name; name="$(basename "$url" | sed 's/%20/_/g; s/ /_/g')"
  mkdir -p "$dir"
  if [ -s "$dir/$name" ]; then echo "have $name"; return 0; fi
  echo "get  $name"
  # one attempt only: a server that answers 429 is left alone (run the script again later)
  if ! curl -sS -L --fail -A "$UA" --max-time 1800 -o "$dir/$name.part" "${url// /%20}"; then
    rm -f "$dir/$name.part"; rmdir "$dir" 2>/dev/null; echo "  FAILED $name"; sleep 5; return 1
  fi
  mv "$dir/$name.part" "$dir/$name"; sleep 3
  # checksum published beside the Jellyfin files
  if [[ "$url" == "$J"* ]]; then
    local want; want="$(curl -sS -L -A "$UA" --max-time 60 "${url// /%20}.sha256sum" | awk '{print $1}')"
    local got; got="$(sha256sum "$dir/$name" | awk '{print $1}')"
    [ "$want" = "$got" ] && echo "  sha256 ok" || echo "  sha256 MISMATCH want=$want got=$got"
  fi
}
get jf-1080p-hevc-hdr10 "$J/HDR/HDR10/HEVC/Test Jellyfin 1080p HEVC HDR10 10M.mp4"
get jf-4k-hevc-hdr10    "$J/HDR/HDR10/HEVC/Test Jellyfin 4K HEVC HDR10 40M.mp4"
get jf-4k-av1-hdr10     "$J/HDR/HDR10/AV1/Test Jellyfin 4K AV1 HDR10 40M.mp4"
get jf-4k-avc-sdr       "$J/SDR/AVC/Test Jellyfin 4K AVC 40M.mp4"
get jf-4k-dv-p84        "$J/HDR/Dolby Vision/Test Jellyfin 4K DV P8.4.mp4"
get jf-1080p-dv-p5      "$J/HDR/Dolby Vision/Test Jellyfin 1080p DV P5.mp4"
get jf-8k-dv-p81        "$J/HDR/Dolby Vision/Test Jellyfin 8K DV P8.1.mp4"
get nasa-8k-water       "https://images-assets.nasa.gov/video/Moving_Water_in_Space-8K/Moving_Water_in_Space-8K~orig.mp4"
# Wikimedia Commons — real camera HDR footage, each under the licence named on its file page
#   20240707 hummingbird wm 1 hlg 02 / 06 .webm — CC BY-SA 4.0
#   Luftwaffe zwischen Krötenbruck und Pirk Output av1 hdr 20250617 153448.webm — CC BY 4.0
#   Eclipse (4K HDR).webm — CC BY 4.0
C="https://upload.wikimedia.org/wikipedia/commons"
get wm-hummingbird-hlg-02 "$C/3/3e/20240707_hummingbird_wm_1_hlg_02.webm"
get wm-hummingbird-hlg-06 "$C/9/95/20240707_hummingbird_wm_1_hlg_06.webm"
get wm-luftwaffe-av1-hdr  "$C/6/65/Luftwaffe_zwischen_Kr%C3%B6tenbruck_und_Pirk_Output_av1_hdr_20250617_153448.webm"
get wm-eclipse-4k-hdr     "$C/8/86/Eclipse_%284K_HDR%29.webm"
du -sh "$DEST"
