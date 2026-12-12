#!/usr/bin/env bash
# A contact sheet with the frame number burnt on each still: sheet.sh <out.jpg> <cols> <still.jpg...> (names fNNNNN.jpg)
set -euo pipefail
OUT="$1"; COLS="$2"; shift 2
FF="${FFMPEG:-ffmpeg}"
TMP="$(mktemp -d)"
i=0
for f in "$@"; do
  n="$(basename "$f" .jpg)"; n="${n#f}"; n="$((10#$n))"
  "$FF" -v error -y -i "$f" -vf "scale=640:-1,drawtext=fontfile='C\:/Windows/Fonts/consola.ttf':text='$n':x=10:y=10:fontsize=28:fontcolor=white:box=1:boxcolor=black@0.6:boxborderw=6" "$TMP/$(printf '%04d' $i).png"
  i=$((i+1))
done
ROWS=$(( (i + COLS - 1) / COLS ))
"$FF" -v error -y -framerate 1 -i "$TMP/%04d.png" -vf "tile=${COLS}x${ROWS}:padding=6:color=0x202020" -frames:v 1 "$OUT"
rm -rf "$TMP"
echo "sheet: $OUT ($i stills)"
