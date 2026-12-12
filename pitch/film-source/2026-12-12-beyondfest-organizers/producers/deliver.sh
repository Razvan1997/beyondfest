#!/usr/bin/env bash
# The whole delivery, one command: score → master (−14 LUFS, peaks ≤ −1.5 dBTP) → picture (resumable chunks) → mux →
# checks → BeyondFest/pitch/out/.
#   bash marketing/motion/films/2026-12-12-beyondfest-organizers/producers/deliver.sh            # final: 60 fps, full motion blur
#   PREVIEW=1 bash …/deliver.sh                                                        # preview: 30 fps, 1 sample
# After any change to the film's code, delete the chunks (out/<id>/chunks): they are reused by frame count.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
FILM="$(cd "$HERE/.." && pwd)"
MOTION="$(cd "$FILM/../.." && pwd)"
REPO="$(cd "$MOTION/../.." && pwd)"
WINGET="$LOCALAPPDATA/Microsoft/WinGet/Packages/Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe/ffmpeg-9.0.2-full_build/bin"
export FFMPEG="${FFMPEG:-$WINGET/ffmpeg.exe}"
export FFPROBE="${FFPROBE:-$WINGET/ffprobe.exe}"
ID=2026-12-12-beyondfest-organizers
TSX="node $REPO/server/node_modules/tsx/dist/cli.mjs"
DEST_DIR="${DEST_DIR:-C:/Users/Razvan/projects/BeyondFest/pitch/out}"
mkdir -p "$DEST_DIR"

if [ -n "${PREVIEW:-}" ]; then FID="$ID-preview"; else FID="$ID"; fi
OUT="$MOTION/out/$FID"
mkdir -p "$OUT"

# the score (composed on beat.ts) and its master: one gain to −14 LUFS, then a limiter on the peaks only
[ -s "$OUT/score.wav" ] || (cd "$FILM" && $TSX "$HERE/music/score.ts" "$OUT/score.wav")
I=$("$FFMPEG" -hide_banner -nostats -i "$OUT/score.wav" -af loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json -f null - 2>&1 | grep '"input_i"' | tr -dc '0-9.-')
GAIN=$(node -e "console.log((-14 - Number('$I')).toFixed(2))")
"$FFMPEG" -v error -y -i "$OUT/score.wav" -af "volume=${GAIN}dB,alimiter=limit=0.7499:attack=3:release=60:level=false:latency=true" -t 28 -ar 48000 -c:a pcm_s16le "$OUT/sound.wav"
echo "sound: score ${I} LUFS -> gain ${GAIN} dB"

(cd "$REPO" && node marketing/motion/tools/render.mjs "marketing/motion/films/$FID" --media-id "$ID" --chunk 240)

# the chunks carry BT.709 matrix/range; the primaries/transfer tags are set on the way out
if [ -n "${PREVIEW:-}" ]; then NAME="beyondfest-organizers-28s-PREVIEW-1080p30.mp4"; else NAME="beyondfest-organizers-28s-1080p60.mp4"; fi
"$FFMPEG" -v error -y -i "$OUT/video.mp4" -i "$OUT/sound.wav" -map 0:v:0 -map 1:a:0 -c:v copy \
  -bsf:v h264_metadata=colour_primaries=1:transfer_characteristics=1:matrix_coefficients=1 \
  -c:a aac -b:a 320k -shortest -movflags +faststart "$DEST_DIR/$NAME"
"$FFPROBE" -v error -show_entries stream=codec_name,pix_fmt,width,height,r_frame_rate,nb_frames,duration,color_primaries,color_transfer,color_space -of compact=p=0 "$DEST_DIR/$NAME"
"$FFMPEG" -hide_banner -nostats -i "$DEST_DIR/$NAME" -af ebur128=peak=true -f null - 2>&1 | grep -E "^\s+(I:|Peak:)" | tail -2
echo "delivered: $DEST_DIR/$NAME"
