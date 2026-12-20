import fs from 'fs';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';
import type { AudioMood } from '@/lib/creative-direction';
import type { ReelTimeline } from '@/types';

const execFileAsync = promisify(execFile);

/**
 * Generates a subtle punchy low-end hook impact SFX (0.45s WAV).
 */
export async function generateHookImpactSfx(
  outputPath: string,
  ffmpegPath: string
): Promise<string> {
  await execFileAsync(ffmpegPath, [
    '-y',
    '-f',
    'lavfi',
    '-i',
    "aevalsrc=0.45*sin(2*PI*(95*exp(-6*t)+38)*t)*exp(-5.5*t):s=44100:d=0.45",
    '-ac',
    '2',
    '-c:a',
    'pcm_s16le',
    outputPath,
  ]);
  return outputPath;
}

/**
 * Generates a soft filtered whoosh SFX for scene transitions (0.28s WAV).
 */
export async function generateTransitionWhooshSfx(
  outputPath: string,
  ffmpegPath: string
): Promise<string> {
  await execFileAsync(ffmpegPath, [
    '-y',
    '-f',
    'lavfi',
    '-i',
    "anoisesrc=color=pink:amplitude=0.45:d=0.28:r=44100",
    '-af',
    'bandpass=f=1200:width_type=h:w=900,afade=t=in:st=0:d=0.09,afade=t=out:st=0.14:d=0.14',
    '-ar',
    '44100',
    '-ac',
    '2',
    '-c:a',
    'pcm_s16le',
    outputPath,
  ]);
  return outputPath;
}

/**
 * Generates a crisp subtle UI chime pop SFX (0.14s WAV).
 */
export async function generateCardPopSfx(
  outputPath: string,
  ffmpegPath: string
): Promise<string> {
  await execFileAsync(ffmpegPath, [
    '-y',
    '-f',
    'lavfi',
    '-i',
    "aevalsrc=0.22*sin(2*PI*(520+260*t)*t)*exp(-22*t):s=44100:d=0.14",
    '-ac',
    '2',
    '-c:a',
    'pcm_s16le',
    outputPath,
  ]);
  return outputPath;
}

/**
 * Builds a single continuous SFX WAV track aligned strictly to timeline beat cuts.
 */
export async function buildSfxTrack(
  timeline: ReelTimeline,
  tempDir: string,
  outputPath: string,
  ffmpegPath: string
): Promise<string> {
  const impactPath = path.join(tempDir, 'sfx-impact.wav');
  const whooshPath = path.join(tempDir, 'sfx-whoosh.wav');
  const popPath = path.join(tempDir, 'sfx-pop.wav');

  await Promise.all([
    generateHookImpactSfx(impactPath, ffmpegPath),
    generateTransitionWhooshSfx(whooshPath, ffmpegPath),
    generateCardPopSfx(popPath, ffmpegPath),
  ]);

  const inputArgs: string[] = [];
  const filterParts: string[] = [];
  const mixInputs: string[] = [];
  let idx = 0;

  const schedule = (filePath: string, delayMs: number) => {
    inputArgs.push('-i', filePath);
    filterParts.push(`[${idx}:a]adelay=${Math.max(0, Math.round(delayMs))}|${Math.max(0, Math.round(delayMs))}[s${idx}]`);
    mixInputs.push(`[s${idx}]`);
    idx += 1;
  };

  // Beat 0 hook impact
  schedule(impactPath, 0);

  // Beat transitions: whoosh right on cut, subtle pop shortly after
  for (let i = 1; i < timeline.beats.length; i++) {
    const cutSec = timeline.beats[i].sceneStartFrame / Math.max(1, timeline.fps);
    schedule(whooshPath, Math.max(0, (cutSec - 0.06) * 1000));
    schedule(popPath, (cutSec + 0.12) * 1000);
  }

  filterParts.push(
    `${mixInputs.join('')}amix=inputs=${idx}:duration=longest:dropout_transition=0:normalize=0,apad,atrim=0:${timeline.totalSec},asetpts=PTS-STARTPTS[sfxout]`
  );

  await execFileAsync(ffmpegPath, [
    '-y',
    ...inputArgs,
    '-filter_complex',
    filterParts.join(';'),
    '-map',
    '[sfxout]',
    '-ar',
    '44100',
    '-ac',
    '2',
    '-c:a',
    'pcm_s16le',
    outputPath,
  ]);

  return outputPath;
}

/**
 * Resolves or procedurally synthesizes a mood-matched background music bed for the reel.
 * Uses `public/audio/tech-beat-1.mp3` for `tech_pulse`, and generates warm harmonic ambient
 * beds via FFmpeg `aevalsrc` for `keynote_synth`, `editorial_ambient`, and `warm_lofi`.
 */
export async function resolveMoodMusicBed(
  audioMood: AudioMood | undefined,
  durationSec: number,
  outputPath: string,
  ffmpegPath: string,
  audioPublicDir = path.join(process.cwd(), 'public', 'audio')
): Promise<{ path: string; volume: number } | null> {
  const mood = audioMood || 'keynote_synth';
  const fadeOutStart = Math.max(0.2, Number((durationSec - 0.6).toFixed(3)));

  if (mood === 'tech_pulse') {
    const techBeatPath = path.join(audioPublicDir, 'tech-beat-1.mp3');
    if (fs.existsSync(techBeatPath)) {
      return { path: techBeatPath, volume: 0.13 };
    }
  }

  let expr: string;
  let lowpassFreq = 680;
  let volume = 0.14;

  if (mood === 'editorial_ambient') {
    // Soft Cmaj7-ish contemplative chord drone
    expr =
      '0.16*sin(2*PI*130.81*t)+0.11*sin(2*PI*164.81*t)+0.09*sin(2*PI*196.00*t)+0.06*sin(2*PI*246.94*t)*(0.75+0.25*sin(2*PI*0.18*t))';
    lowpassFreq = 520;
    volume = 0.12;
  } else if (mood === 'warm_lofi') {
    // Warm Fmaj7 sway
    expr =
      '0.15*sin(2*PI*174.61*t)+0.11*sin(2*PI*220.00*t)+0.09*sin(2*PI*261.63*t)*(0.8+0.2*sin(2*PI*0.25*t))+0.05*sin(2*PI*329.63*t)';
    lowpassFreq = 600;
    volume = 0.12;
  } else {
    // keynote_synth: hopeful bright open fifth + pulsing shimmer pad (Apple / Google keynote feel)
    expr =
      '0.16*sin(2*PI*110.00*t)+0.12*sin(2*PI*164.81*t)+0.10*sin(2*PI*220.00*t)*(0.78+0.22*sin(2*PI*0.35*t))+0.07*sin(2*PI*277.18*t)*(0.7+0.3*sin(2*PI*0.5*t))';
    lowpassFreq = 860;
    volume = 0.15;
  }

  try {
    await execFileAsync(ffmpegPath, [
      '-y',
      '-f',
      'lavfi',
      '-i',
      `aevalsrc=${expr}:s=44100:d=${durationSec.toFixed(3)}`,
      '-af',
      `lowpass=f=${lowpassFreq},afade=t=in:st=0:d=0.45,afade=t=out:st=${fadeOutStart}:d=0.55`,
      '-ar',
      '44100',
      '-ac',
      '2',
      '-c:a',
      'pcm_s16le',
      outputPath,
    ]);
    return { path: outputPath, volume };
  } catch (err) {
    console.warn('[AudioSFX] Mood music synthesis failed:', err);
    return null;
  }
}
