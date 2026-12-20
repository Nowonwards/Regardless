import fs from 'fs';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { ReelQaReport, ReelTimeline } from '@/types';

const execFileAsync = promisify(execFile);

export interface ReelQaRawMetrics {
  videoDurationSec: number;
  audioDurationSec: number;
  freezeDurationsSec: number[];
  detectedCutTimesSec: number[];
  silenceDurationsSec: number[];
  integratedLufs: number | null;
  truePeakDb: number | null;
  timeline: ReelTimeline;
}

/**
 * Pure threshold evaluator for rendered Reel A/V QA checks.
 */
export function evaluateReelQaMetrics(metrics: ReelQaRawMetrics): ReelQaReport {
  const fps = Number(metrics.timeline.fps || 30);
  const videoDur = metrics.videoDurationSec || 0;
  const audioDur = metrics.audioDurationSec || 0;
  const avDeltaMs = Math.round(Math.abs(videoDur - audioDur) * 1000);
  const maxFreezeSec =
    metrics.freezeDurationsSec.length > 0 ? Math.max(...metrics.freezeDurationsSec) : 0;

  const expectedCutTimes = Array.isArray(metrics.timeline.beats)
    ? metrics.timeline.beats.slice(1).map((b) => Number((b.sceneStartFrame / fps).toFixed(4)))
    : [];

  const failures: string[] = [];
  let sceneCutMaxErrorFrames = 0;

  if (expectedCutTimes.length > 0) {
    if (metrics.detectedCutTimesSec.length === 0) {
      failures.push(`Expected ${expectedCutTimes.length} scene cuts, detected 0`);
    } else {
      for (const expT of expectedCutTimes) {
        const minErrSec = Math.min(
          ...metrics.detectedCutTimesSec.map((d) => Math.abs(d - expT))
        );
        const errFrames = Math.round(minErrSec * fps);
        if (errFrames > sceneCutMaxErrorFrames) {
          sceneCutMaxErrorFrames = errFrames;
        }
      }
    }
  }

  if (videoDur <= 0 || audioDur <= 0) {
    failures.push(
      `Missing A/V stream duration (video=${videoDur.toFixed(3)}s, audio=${audioDur.toFixed(3)}s)`
    );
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
  if (metrics.silenceDurationsSec.some((d) => d >= Math.max(3, audioDur - 0.5))) {
    failures.push('Audio track appears mostly silent');
  }

  const rawSummary = `video=${videoDur.toFixed(3)}s audio=${audioDur.toFixed(3)}s delta=${avDeltaMs}ms maxFreeze=${maxFreezeSec.toFixed(2)}s cuts=${metrics.detectedCutTimesSec.length}/${expectedCutTimes.length} maxCutErr=${sceneCutMaxErrorFrames}f lufs=${metrics.integratedLufs ?? 'n/a'} peak=${metrics.truePeakDb ?? 'n/a'}`;

  return {
    passed: failures.length === 0,
    checkedAt: new Date().toISOString(),
    videoDurationSec: Number(videoDur.toFixed(3)),
    audioDurationSec: Number(audioDur.toFixed(3)),
    avDeltaMs,
    maxFreezeSec: Number(maxFreezeSec.toFixed(3)),
    freezeEvents: metrics.freezeDurationsSec.length,
    silenceCount: metrics.silenceDurationsSec.length,
    integratedLufs: metrics.integratedLufs,
    truePeakDb: metrics.truePeakDb,
    sceneCutMaxErrorFrames,
    failures,
    rawSummary,
  };
}

function parseLastTimestampSec(log: string): number {
  const matches = Array.from(log.matchAll(/time=(\d{2}):(\d{2}):(\d{2}\.\d+)/g));
  if (matches.length === 0) return 0;
  const last = matches[matches.length - 1];
  return Number(last[1]) * 3600 + Number(last[2]) * 60 + Number(last[3]);
}

async function runFfmpegCaptureStderr(ffmpegPath: string, args: string[]): Promise<string> {
  try {
    const res = await execFileAsync(ffmpegPath, args, { maxBuffer: 10 * 1024 * 1024 });
    return res.stderr || '';
  } catch (err: any) {
    return typeof err?.stderr === 'string' ? err.stderr : '';
  }
}

async function probeStreamDuration(
  videoPath: string,
  streamSelector: 'v:0' | 'a:0',
  ffmpegPath: string
): Promise<number> {
  try {
    const { stdout } = await execFileAsync('ffprobe', [
      '-v',
      'error',
      '-select_streams',
      streamSelector,
      '-show_entries',
      'stream=duration',
      '-of',
      'default=noprint_wrappers=1:nokey=1',
      videoPath,
    ]);
    const parsed = parseFloat(stdout.trim());
    if (Number.isFinite(parsed) && parsed > 0) {
      return parsed;
    }
  } catch {
    // ffprobe unavailable; fall back to decoded ffmpeg null pass
  }

  const stderr = await runFfmpegCaptureStderr(ffmpegPath, [
    '-v',
    'info',
    '-i',
    videoPath,
    '-map',
    `0:${streamSelector}`,
    '-f',
    'null',
    '-',
  ]);
  return parseLastTimestampSec(stderr);
}

/**
 * Pure TypeScript A/V QA runner executing FFmpeg probes in parallel without
 * shelling out to bash/mktemp/node subprocesses.
 */
export async function runReelQa(
  videoPath: string,
  timeline: ReelTimeline,
  ffmpegPath: string
): Promise<ReelQaReport> {
  if (!fs.existsSync(videoPath)) {
    return evaluateReelQaMetrics({
      videoDurationSec: 0,
      audioDurationSec: 0,
      freezeDurationsSec: [],
      detectedCutTimesSec: [],
      silenceDurationsSec: [],
      integratedLufs: null,
      truePeakDb: null,
      timeline,
    });
  }

  const [videoDurationSec, audioDurationSec, freezeLog, cutsLog, aqaLog] = await Promise.all([
    probeStreamDuration(videoPath, 'v:0', ffmpegPath),
    probeStreamDuration(videoPath, 'a:0', ffmpegPath),
    runFfmpegCaptureStderr(ffmpegPath, [
      '-v',
      'info',
      '-i',
      videoPath,
      '-vf',
      'freezedetect=n=0.001:d=1.5',
      '-an',
      '-f',
      'null',
      '-',
    ]),
    runFfmpegCaptureStderr(ffmpegPath, [
      '-v',
      'info',
      '-i',
      videoPath,
      '-vf',
      "select='gt(scene,0.02)',showinfo",
      '-an',
      '-f',
      'null',
      '-',
    ]),
    runFfmpegCaptureStderr(ffmpegPath, [
      '-v',
      'info',
      '-i',
      videoPath,
      '-af',
      'silencedetect=noise=-45dB:d=1.5,ebur128=peak=true',
      '-vn',
      '-f',
      'null',
      '-',
    ]),
  ]);

  const freezeDurationsSec = Array.from(
    freezeLog.matchAll(/freeze_duration:\s*([0-9.]+)/g)
  ).map((m) => parseFloat(m[1]));

  const detectedCutTimesSec = Array.from(
    cutsLog.matchAll(/\[Parsed_showinfo[^\]]*\].*?pts_time:\s*([0-9.]+)/g)
  ).map((m) => parseFloat(m[1]));

  const silenceDurationsSec = Array.from(
    aqaLog.matchAll(/silence_duration:\s*([0-9.]+)/g)
  ).map((m) => parseFloat(m[1]));

  const iMatch = Array.from(aqaLog.matchAll(/I:\s*(-?[0-9.]+)\s*LUFS/g)).pop();
  const tpMatch = Array.from(aqaLog.matchAll(/Peak:\s*(-?[0-9.]+)\s*dBFS/g)).pop();
  const integratedLufs = iMatch ? parseFloat(iMatch[1]) : null;
  const truePeakDb = tpMatch ? parseFloat(tpMatch[1]) : null;

  return evaluateReelQaMetrics({
    videoDurationSec,
    audioDurationSec,
    freezeDurationsSec,
    detectedCutTimesSec,
    silenceDurationsSec,
    integratedLufs,
    truePeakDb,
    timeline,
  });
}
