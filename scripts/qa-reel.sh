#!/usr/bin/env bash
set -uo pipefail

if [ "$#" -lt 2 ]; then
  echo "Usage: $0 <video_path> <timeline_json_path>" >&2
  exit 2
fi

VIDEO_PATH="$1"
TIMELINE_PATH="$2"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"

if [ ! -f "$VIDEO_PATH" ]; then
  echo "Video file not found: $VIDEO_PATH" >&2
  exit 2
fi

if [ ! -f "$TIMELINE_PATH" ]; then
  echo "Timeline file not found: $TIMELINE_PATH" >&2
  exit 2
fi

FFMPEG_BIN="${FFMPEG_BIN:-$REPO_ROOT/node_modules/ffmpeg-static/ffmpeg}"
if [ ! -x "$FFMPEG_BIN" ]; then
  FFMPEG_BIN="$(command -v ffmpeg || true)"
fi
FFPROBE_BIN="$(command -v ffprobe || true)"

if [ -z "$FFMPEG_BIN" ]; then
  echo "ffmpeg binary not found" >&2
  exit 2
fi

TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

# 1. Probe stream durations (ffprobe when available, else decoded ffmpeg pass)
VIDEO_DUR=""
AUDIO_DUR=""
if [ -n "$FFPROBE_BIN" ]; then
  VIDEO_DUR="$("$FFPROBE_BIN" -v error -select_streams v:0 -show_entries stream=duration -of default=noprint_wrappers=1:nokey=1 "$VIDEO_PATH" 2>/dev/null || true)"
  AUDIO_DUR="$("$FFPROBE_BIN" -v error -select_streams a:0 -show_entries stream=duration -of default=noprint_wrappers=1:nokey=1 "$VIDEO_PATH" 2>/dev/null || true)"
fi

if [ -z "$VIDEO_DUR" ]; then
  "$FFMPEG_BIN" -v info -i "$VIDEO_PATH" -map 0:v:0 -f null - 2>"$TMP_DIR/vprobe.log" || true
  VIDEO_DUR="$(node -e '
    const fs = require("fs");
    const log = fs.readFileSync(process.argv[1], "utf8");
    const m = Array.from(log.matchAll(/time=(\d{2}):(\d{2}):(\d{2}\.\d+)/g)).pop();
    if (m) console.log((+m[1])*3600 + (+m[2])*60 + (+m[3]));
  ' "$TMP_DIR/vprobe.log")"
fi

if [ -z "$AUDIO_DUR" ]; then
  "$FFMPEG_BIN" -v info -i "$VIDEO_PATH" -map 0:a:0 -f null - 2>"$TMP_DIR/aprobe.log" || true
  AUDIO_DUR="$(node -e '
    const fs = require("fs");
    const log = fs.readFileSync(process.argv[1], "utf8");
    const m = Array.from(log.matchAll(/time=(\d{2}):(\d{2}):(\d{2}\.\d+)/g)).pop();
    if (m) console.log((+m[1])*3600 + (+m[2])*60 + (+m[3]));
  ' "$TMP_DIR/aprobe.log")"
fi

# 2. Run combined video QA (freezedetect + scene-cut detection via select/showinfo) and audio QA (silencedetect + ebur128)
"$FFMPEG_BIN" -v info -i "$VIDEO_PATH" -vf "freezedetect=n=0.001:d=1.5" -an -f null - 2>"$TMP_DIR/vfreeze.log" || true
"$FFMPEG_BIN" -v info -i "$VIDEO_PATH" -vf "select='gt(scene,0.02)',showinfo" -an -f null - 2>"$TMP_DIR/vcuts.log" || true
"$FFMPEG_BIN" -v info -i "$VIDEO_PATH" -af "silencedetect=noise=-45dB:d=1.5,ebur128=peak=true" -vn -f null - 2>"$TMP_DIR/aqa.log" || true

# 3. Evaluate all thresholds cleanly via Node and output structured JSON
node -e '
const fs = require("fs");
const videoDur = parseFloat(process.argv[1] || "0") || 0;
const audioDur = parseFloat(process.argv[2] || "0") || 0;
const timeline = JSON.parse(fs.readFileSync(process.argv[3], "utf8"));
const freezeLog = fs.readFileSync(process.argv[4], "utf8");
const cutsLog = fs.readFileSync(process.argv[5], "utf8");
const aqaLog = fs.readFileSync(process.argv[6], "utf8");

const fps = Number(timeline.fps || 30);
const avDeltaMs = Math.round(Math.abs(videoDur - audioDur) * 1000);

// Parse freezedetect durations
const freezeDurs = Array.from(freezeLog.matchAll(/freeze_duration:\s*([0-9.]+)/g)).map((m) => parseFloat(m[1]));
const maxFreezeSec = freezeDurs.length > 0 ? Math.max(...freezeDurs) : 0;

// Parse showinfo cut timestamps (pts_time of frames with scene change > 0.02)
const detectedCutTimes = Array.from(cutsLog.matchAll(/\[Parsed_showinfo[^\]]*\].*?pts_time:\s*([0-9.]+)/g)).map((m) => parseFloat(m[1]));
const expectedCutTimes = Array.isArray(timeline.beats)
  ? timeline.beats.slice(1).map((b) => Number((b.sceneStartFrame / fps).toFixed(4)))
  : [];

const failures = [];
let sceneCutMaxErrorFrames = 0;
if (expectedCutTimes.length > 0) {
  if (detectedCutTimes.length === 0) {
    failures.push(`Expected ${expectedCutTimes.length} scene cuts, detected 0`);
  } else {
    for (const expT of expectedCutTimes) {
      const minErrSec = Math.min(...detectedCutTimes.map((d) => Math.abs(d - expT)));
      const errFrames = Math.round(minErrSec * fps);
      if (errFrames > sceneCutMaxErrorFrames) sceneCutMaxErrorFrames = errFrames;
    }
  }
}

// Parse silencedetect
const silenceDurs = Array.from(aqaLog.matchAll(/silence_duration:\s*([0-9.]+)/g)).map((m) => parseFloat(m[1]));

// Parse ebur128 summary
const iMatch = Array.from(aqaLog.matchAll(/I:\s*(-?[0-9.]+)\s*LUFS/g)).pop();
const tpMatch = Array.from(aqaLog.matchAll(/Peak:\s*(-?[0-9.]+)\s*dBFS/g)).pop();
const integratedLufs = iMatch ? parseFloat(iMatch[1]) : null;
const truePeakDb = tpMatch ? parseFloat(tpMatch[1]) : null;

if (videoDur <= 0 || audioDur <= 0) {
  failures.push(`Missing A/V stream duration (video=${videoDur.toFixed(3)}s, audio=${audioDur.toFixed(3)}s)`);
}
if (avDeltaMs >= 40) {
  failures.push(`A/V duration delta ${avDeltaMs}ms exceeds 40ms threshold`);
}
if (maxFreezeSec > 1.5) {
  failures.push(`Frozen video segment detected (${maxFreezeSec.toFixed(2)}s > 1.5s)`);
}
if (expectedCutTimes.length > 0 && sceneCutMaxErrorFrames > 2) {
  failures.push(`Scene cut drift ${sceneCutMaxErrorFrames} frames exceeds 2-frame tolerance`);
}
if (silenceDurs.some((d) => d >= Math.max(3, audioDur - 0.5))) {
  failures.push("Audio track appears mostly silent");
}

const report = {
  passed: failures.length === 0,
  checkedAt: new Date().toISOString(),
  videoDurationSec: Number(videoDur.toFixed(3)),
  audioDurationSec: Number(audioDur.toFixed(3)),
  avDeltaMs,
  maxFreezeSec: Number(maxFreezeSec.toFixed(3)),
  freezeEvents: freezeDurs.length,
  silenceCount: silenceDurs.length,
  integratedLufs,
  truePeakDb,
  sceneCutMaxErrorFrames,
  failures,
  rawSummary: `video=${videoDur.toFixed(3)}s audio=${audioDur.toFixed(3)}s delta=${avDeltaMs}ms maxFreeze=${maxFreezeSec.toFixed(2)}s cuts=${detectedCutTimes.length}/${expectedCutTimes.length} maxCutErr=${sceneCutMaxErrorFrames}f lufs=${integratedLufs ?? "n/a"} peak=${truePeakDb ?? "n/a"}`,
};

console.error("[qa-reel]", report.rawSummary, report.passed ? "PASS" : `FAIL (${failures.join("; ")})`);
console.log(JSON.stringify(report));
process.exit(report.passed ? 0 : 1);
' "$VIDEO_DUR" "$AUDIO_DUR" "$TIMELINE_PATH" "$TMP_DIR/vfreeze.log" "$TMP_DIR/vcuts.log" "$TMP_DIR/aqa.log"
