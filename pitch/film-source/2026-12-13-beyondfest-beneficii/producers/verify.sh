#!/usr/bin/env bash
# Checks on the DELIVERED file (not the chunks): ffprobe, loudness (ebur128, true peak), a contact sheet (one frame per
# beat, the 60 fps frame number burnt in), key stills, and the biggest jumps between consecutive frames.
#   bash verify.sh <film.mp4> <out-dir>
set -euo pipefail
MP4="$1"; OUT="$2"
WINGET="$LOCALAPPDATA/Microsoft/WinGet/Packages/Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe/ffmpeg-9.0.2-full_build/bin"
FF="${FFMPEG:-$WINGET/ffmpeg.exe}"; FP="${FFPROBE:-$WINGET/ffprobe.exe}"
mkdir -p "$OUT"
echo "== ffprobe"
"$FP" -v error -show_entries format=duration:stream=codec_name,pix_fmt,width,height,r_frame_rate,nb_frames,color_primaries,color_transfer,color_space,color_range -of compact=p=0 "$MP4"
echo "== loudness"
"$FF" -hide_banner -nostats -i "$MP4" -af ebur128=peak=true -f null - 2>&1 | grep -E "^\s+(I:|LRA:|Peak:)" | tail -3
echo "== contact sheet (one frame per beat)"
FONT="fontfile='C\:/Windows/Fonts/consola.ttf'"
"$FF" -v error -y -i "$MP4" -vf "select='not(mod(n\,30))',scale=320:-1,drawtext=$FONT:text='%{eif\:n*30\:d}':x=6:y=6:fontsize=18:fontcolor=white:box=1:boxcolor=black@0.6,tile=10x6:padding=4:color=0x202020" -fps_mode vfr -frames:v 1 "$OUT/sheet.jpg"
echo "$OUT/sheet.jpg"
echo "== stills"
for f in ${STILLS:-30 90 250 290 380 560 760 990 1150 1290 1420 1560 1660}; do
  "$FF" -v error -y -i "$MP4" -vf "select='eq(n\,$f)'" -fps_mode vfr -frames:v 1 -q:v 2 "$OUT/still-$(printf '%04d' $f).jpg"
done
ls "$OUT"/still-*.jpg
echo "== largest jumps between consecutive frames (mean abs diff, 0-255), expected only on the colour wipes (frames ~225, 338, 506, 675, 844, 1012, 1181, 1350)"
"$FF" -v error -i "$MP4" -vf "scale=320:-1,format=gray,tblend=all_mode=difference,signalstats,metadata=print:key=lavfi.signalstats.YAVG:file=-" -f null - 2>/dev/null \
  | awk '/^frame:/{split($1,a,":"); n=a[2]} /YAVG/{split($0,b,"="); printf "%d %.2f\n", n, b[2]}' | sort -k2 -nr | head -8
