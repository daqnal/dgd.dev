#!/usr/bin/env bash
# Compress an image for embedding in a post: long edge capped, EXIF stripped.
#   ./scripts/compress-image.sh <input> [output]
#   MAX_PX=1200 QUALITY=75 ./scripts/compress-image.sh in.jpg out.jpg
#
# Writes <stem>.web.<ext> next to the input by default.
set -euo pipefail

[[ $# -ge 1 ]] || { echo "usage: ${0##*/} <input> [output]" >&2; exit 2; }

magick=$(command -v magick || command -v convert) ||
  { echo "error: ImageMagick (magick/convert) is not on PATH" >&2; exit 1; }

in=$1
out=${2:-${1%.*}.web.${1##*.}}
[[ -f $in ]] || { echo "error: no such file: $in" >&2; exit 1; }

max_px=${MAX_PX:-1600}
quality=${QUALITY:-80}

# -auto-orient bakes any EXIF rotation into the pixels BEFORE -strip drops the
# tag, so a rotated phone photo cannot come out sideways.
"$magick" "$in" -auto-orient -resize "${max_px}x${max_px}>" -quality "$quality" -strip "$out"

echo "$(du -h "$in" | cut -f1) -> $(du -h "$out" | cut -f1)  $out"
