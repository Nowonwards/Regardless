import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFile, spawn } from 'child_process';
import { promisify } from 'util';
import sharp from 'sharp';
import ffmpegStatic from 'ffmpeg-static';
import {
  ReelBeat,
  ReelData,
  ReelQaReport,
  ReelScene,
  ReelTimeline,
  CreativeDirection,
} from '../../types';
import { mapWithConcurrency } from '../async-utils';
import { parseCreativeDirection } from '../creative-direction';
import { inferBrandAndMoodDirection } from '../brand-dna';
import { generateDirectGeminiSpeech } from '../gemini';
import { copyAssetFile } from '../storage/local-storage';
import { buildSfxTrack, resolveMoodMusicBed } from './audio-sfx';
import { renderAnimatedReelFrameSvg } from './motion-frame-renderer';
import { runReelQa } from './reel-qa';
import {
  assertCompositionCoversAudio,
  beatsToReelScenes,
  buildAudioDrivenTimeline,
  buildBeatFallbackFromScenesOrPoints,
  REEL_FPS,
} from './reel-timeline';

const execFileAsync = promisify(execFile);

const REELS_PUBLIC_DIR = path.join(process.cwd(), 'public', 'reels');
const AUDIO_PUBLIC_DIR = path.join(process.cwd(), 'public', 'audio');

/**
 * Resolves the absolute path to the FFmpeg binary.
 */
export function getFfmpegPath(): string {
  const localBinary = path.join(process.cwd(), 'node_modules', 'ffmpeg-static', 'ffmpeg');
  if (fs.existsSync(localBinary)) {
    return localBinary;
  }
  if (ffmpegStatic && typeof ffmpegStatic === 'string' && fs.existsSync(ffmpegStatic)) {
    return ffmpegStatic;
  }
  return 'ffmpeg';
}

function ensureDir(dirPath: string) {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

/**
 * Measures exact decoded audio duration using ffprobe when available, or FFmpeg's
 * null demuxer decoded timestamp (`time=HH:MM:SS.xx`) as a millisecond-accurate fallback.
 */
export async function measureAudioDuration(filePath: string): Promise<number> {
  try {
    const { stdout } = await execFileAsync('ffprobe', [
      '-v',
      'error',
      '-show_entries',
      'format=duration',
      '-of',
      'default=noprint_wrappers=1:nokey=1',
      filePath,
    ]);
    const parsed = parseFloat(stdout.trim());
    if (Number.isFinite(parsed) && parsed > 0) {
      return parsed;
    }
  } catch {
    // ffprobe not in PATH; decode via bundled ffmpeg-static
  }

  const ffmpegPath = getFfmpegPath();
  let stderr = '';
  try {
    const res = await execFileAsync(ffmpegPath, [
      '-v',
      'info',
      '-i',
      filePath,
      '-map',
      '0:a:0',
      '-f',
      'null',
      '-',
    ]);
    stderr = res.stderr || '';
  } catch (err: any) {
    stderr = err?.stderr || '';
  }

  const durMatch = stderr.match(/Duration:\s*(\d{2}):(\d{2}):(\d{2}\.\d+)/);
  if (durMatch) {
    const dur =
      parseFloat(durMatch[1]) * 3600 +
      parseFloat(durMatch[2]) * 60 +
      parseFloat(durMatch[3]);
    if (Number.isFinite(dur) && dur > 0) {
      return dur;
    }
  }

  const timeMatches = Array.from(stderr.matchAll(/time=(\d{2}):(\d{2}):(\d{2}\.\d+)/g));
  if (timeMatches.length > 0) {
    const last = timeMatches[timeMatches.length - 1];
    const parsedTime =
      parseFloat(last[1]) * 3600 + parseFloat(last[2]) * 60 + parseFloat(last[3]);
    if (Number.isFinite(parsedTime)) {
      return parsedTime;
    }
  }

  return 0;
}

/**
 * Generates clean 44.1kHz stereo WAV voiceover audio for one beat and returns its
 * exact measured duration in seconds (the audio source of truth).
 * Caches the first working Gemini TTS model in `preferredTtsModelRef` to avoid
 * repeatedly probing failing models on every beat.
 */
async function generateSpeechAudioForBeat(
  text: string,
  outputPath: string,
  geminiApiKey?: string,
  preferredTtsModelRef?: { model?: string }
): Promise<number> {
  const ffmpegPath = getFfmpegPath();

  if (geminiApiKey) {
    try {
      const ttsResult = await generateDirectGeminiSpeech(text, {
        apiKey: geminiApiKey,
        model: preferredTtsModelRef?.model,
      });
      if (ttsResult?.buffer && ttsResult.buffer.length > 0) {
        if (preferredTtsModelRef && ttsResult.model) {
          preferredTtsModelRef.model = ttsResult.model;
        }
        const mimeLower = ttsResult.mimeType.toLowerCase();
        if (mimeLower.includes('l16') || mimeLower.includes('pcm')) {
          const rateMatch = ttsResult.mimeType.match(/rate=(\d+)/i);
          const sampleRate = rateMatch ? rateMatch[1] : '24000';
          const pcmPath = `${outputPath}.pcm`;
          fs.writeFileSync(pcmPath, ttsResult.buffer);
          try {
            await execFileAsync(ffmpegPath, [
              '-y',
              '-f',
              's16le',
              '-ar',
              sampleRate,
              '-ac',
              '1',
              '-i',
              pcmPath,
              '-ar',
              '44100',
              '-ac',
              '2',
              '-af',
              'afade=t=in:st=0:d=0.02,dynaudnorm',
              outputPath,
            ]);
            return await measureAudioDuration(outputPath);
          } finally {
            if (fs.existsSync(pcmPath)) fs.unlinkSync(pcmPath);
          }
        } else {
          const rawPath = `${outputPath}.raw`;
          fs.writeFileSync(rawPath, ttsResult.buffer);
          try {
            await execFileAsync(ffmpegPath, [
              '-y',
              '-i',
              rawPath,
              '-ar',
              '44100',
              '-ac',
              '2',
              '-af',
              'afade=t=in:st=0:d=0.02,dynaudnorm',
              outputPath,
            ]);
            return await measureAudioDuration(outputPath);
          } finally {
            if (fs.existsSync(rawPath)) fs.unlinkSync(rawPath);
          }
        }
      }
    } catch (ttsErr) {
      console.warn(
        '[ReelGenerator] Gemini TTS conversion failed, falling back to local voice:',
        ttsErr instanceof Error ? ttsErr.message : String(ttsErr)
      );
    }
  }

  const aiffPath = outputPath.replace(/\.wav$/, '.aiff');
  if (process.platform === 'darwin') {
    const candidateVoices = ['Samantha', 'Karen', 'Daniel'];
    for (const voice of candidateVoices) {
      try {
        await execFileAsync('say', ['-v', voice, '-r', '185', '-o', aiffPath, text], {
          timeout: 15000,
        });
        if (fs.existsSync(aiffPath) && fs.statSync(aiffPath).size > 0) {
          await execFileAsync(ffmpegPath, [
            '-y',
            '-i',
            aiffPath,
            '-ar',
            '44100',
            '-ac',
            '2',
            '-af',
            'highpass=f=80,dynaudnorm',
            outputPath,
          ]);
          const measured = await measureAudioDuration(outputPath);
          if (measured >= 0.4) {
            return measured;
          }
        }
      } catch {
        // Try next macOS voice
      } finally {
        if (fs.existsSync(aiffPath)) fs.unlinkSync(aiffPath);
      }
    }
  }

  const wordCount = Math.max(4, (text || '').split(/\s+/).filter(Boolean).length);
  const estDuration = Math.max(2.2, Math.min(4.0, Number((wordCount / 2.8).toFixed(2))));

  await execFileAsync(ffmpegPath, [
    '-y',
    '-f',
    'lavfi',
    '-i',
    `anullsrc=r=44100:cl=stereo`,
    '-t',
    String(estDuration),
    outputPath,
  ]);
  const measuredSilent = await measureAudioDuration(outputPath);
  return measuredSilent > 0 ? measuredSilent : estDuration;
}

/**
 * Places each beat WAV file at its exact absolute start time (`timeline.beats[i].startSec`)
 * into a single continuous 44.1kHz stereo WAV trimmed strictly to `timeline.totalSec`.
 */
async function buildMasterVoiceTrack(
  beatAudioPaths: string[],
  timeline: ReelTimeline,
  masterVoicePath: string
): Promise<number> {
  const ffmpegPath = getFfmpegPath();
  const inputArgs: string[] = [];
  const filterParts: string[] = [];
  const mixInputs: string[] = [];

  for (let i = 0; i < beatAudioPaths.length; i++) {
    const beat = timeline.beats[i];
    const delayMs = Math.max(0, Math.round(beat.startSec * 1000));
    inputArgs.push('-i', beatAudioPaths[i]);
    filterParts.push(`[${i}:a]adelay=${delayMs}|${delayMs}[b${i}]`);
    mixInputs.push(`[b${i}]`);
  }

  filterParts.push(
    `${mixInputs.join('')}amix=inputs=${beatAudioPaths.length}:duration=longest:dropout_transition=0:normalize=0,apad,atrim=0:${timeline.totalSec},asetpts=PTS-STARTPTS[aout]`
  );

  await execFileAsync(ffmpegPath, [
    '-y',
    ...inputArgs,
    '-filter_complex',
    filterParts.join(';'),
    '-map',
    '[aout]',
    '-ar',
    '44100',
    '-ac',
    '2',
    '-c:a',
    'pcm_s16le',
    masterVoicePath,
  ]);

  return measureAudioDuration(masterVoicePath);
}

/**
 * Pipes pre-rendered 1080x1920 animated PNG frames (30fps) directly into a single FFmpeg
 * H.264 encode pass (`image2pipe`). When `brollVideoPath` is provided, composites transparent
 * overlay frames smoothly on top of the looped/cropped 9:16 B-roll clip.
 */
async function renderAnimatedFramesToVideo(params: {
  ffmpegPath: string;
  timeline: ReelTimeline;
  scenes: ReelScene[];
  postTitle: string;
  direction: CreativeDirection;
  outputVideoPath: string;
  posterPath: string;
  brollVideoPath?: string;
}): Promise<void> {
  const {
    ffmpegPath,
    timeline,
    scenes,
    postTitle,
    direction,
    outputVideoPath,
    posterPath,
    brollVideoPath,
  } = params;

  const hasBroll = Boolean(brollVideoPath && fs.existsSync(brollVideoPath));
  const args: string[] = ['-y'];

  if (hasBroll && brollVideoPath) {
    args.push(
      '-stream_loop',
      '-1',
      '-i',
      brollVideoPath,
      '-f',
      'image2pipe',
      '-vcodec',
      'png',
      '-r',
      String(REEL_FPS),
      '-i',
      'pipe:0',
      '-filter_complex',
      `[0:v]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1,fps=${REEL_FPS}[bg];[bg][1:v]overlay=0:0:shortest=1[vout]`,
      '-map',
      '[vout]'
    );
  } else {
    args.push(
      '-f',
      'image2pipe',
      '-vcodec',
      'png',
      '-r',
      String(REEL_FPS),
      '-i',
      'pipe:0'
    );
  }

  args.push(
    '-an',
    '-c:v',
    'libx264',
    '-preset',
    'veryfast',
    '-crf',
    '20',
    '-pix_fmt',
    'yuv420p',
    '-r',
    String(REEL_FPS),
    '-frames:v',
    String(timeline.totalFrames),
    outputVideoPath
  );

  const ffmpegProc = spawn(ffmpegPath, args, { stdio: ['pipe', 'ignore', 'pipe'] });
  let stderrBuf = '';
  ffmpegProc.stderr?.on('data', (chunk: Buffer) => {
    stderrBuf += chunk.toString();
    if (stderrBuf.length > 8000) stderrBuf = stderrBuf.slice(-8000);
  });

  const exitPromise = new Promise<void>((resolve, reject) => {
    ffmpegProc.on('error', reject);
    ffmpegProc.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`FFmpeg image2pipe exited with code ${code}: ${stderrBuf.slice(-600)}`));
    });
  });

  const beat0 = timeline.beats[0];
  const posterFrameIdx = Math.min(
    Math.max(0, (beat0?.sceneDurationFrames || 1) - 1),
    Math.round(REEL_FPS * 0.65)
  );

  // Build flat frame descriptor list mapped strictly to timeline beats
  const frameTasks: Array<{
    globalFrame: number;
    beatIndex: number;
    beatLocalFrame: number;
  }> = [];

  for (let bIdx = 0; bIdx < timeline.beats.length; bIdx++) {
    const tb = timeline.beats[bIdx];
    for (let lf = 0; lf < tb.sceneDurationFrames; lf++) {
      frameTasks.push({
        globalFrame: tb.sceneStartFrame + lf,
        beatIndex: bIdx,
        beatLocalFrame: lf,
      });
    }
  }

  const BATCH_SIZE = 8;
  try {
    for (let offset = 0; offset < frameTasks.length; offset += BATCH_SIZE) {
      const batch = frameTasks.slice(offset, offset + BATCH_SIZE);
      const pngBuffers = await Promise.all(
        batch.map(async (task) => {
          const svg = renderAnimatedReelFrameSvg({
            scene: scenes[task.beatIndex],
            beat: timeline.beats[task.beatIndex],
            beatIndex: task.beatIndex,
            beatLocalFrame: task.beatLocalFrame,
            globalFrame: task.globalFrame,
            timeline,
            title: postTitle,
            direction,
            transparentBg: hasBroll,
          });
          const png = await sharp(Buffer.from(svg), { density: 72 }).png({ compressionLevel: 1 }).toBuffer();
          if (task.globalFrame === posterFrameIdx) {
            fs.writeFileSync(posterPath, png);
          }
          return png;
        })
      );

      for (const png of pngBuffers) {
        if (!ffmpegProc.stdin.write(png)) {
          await new Promise<void>((resolve, reject) => {
            const onDrain = () => {
              ffmpegProc.stdin.removeListener('error', onErr);
              resolve();
            };
            const onErr = (err: Error) => {
              ffmpegProc.stdin.removeListener('drain', onDrain);
              reject(err);
            };
            ffmpegProc.stdin.once('drain', onDrain);
            ffmpegProc.stdin.once('error', onErr);
          });
        }
      }
    }

    ffmpegProc.stdin.end();
    await exitPromise;
  } catch (err) {
    try {
      ffmpegProc.stdin.destroy();
      ffmpegProc.kill('SIGKILL');
    } catch {}
    await exitPromise.catch(() => {});
    throw err;
  }
}

/**
 * Runs pure-TypeScript A/V QA checks against a rendered MP4 and timeline.json path
 * without shelling out to bash/mktemp/node scripts.
 */
export async function runReelQaScript(
  videoPath: string,
  timelinePath: string
): Promise<ReelQaReport> {
  const fallbackAt = new Date().toISOString();
  try {
    const timelineRaw = fs.readFileSync(timelinePath, 'utf8');
    const timeline = JSON.parse(timelineRaw) as ReelTimeline;
    return await runReelQa(videoPath, timeline, getFfmpegPath());
  } catch (err: any) {
    return {
      passed: false,
      checkedAt: fallbackAt,
      videoDurationSec: 0,
      audioDurationSec: 0,
      avDeltaMs: 9999,
      maxFreezeSec: 0,
      freezeEvents: 0,
      silenceCount: 0,
      integratedLufs: null,
      truePeakDb: null,
      sceneCutMaxErrorFrames: 0,
      failures: [err instanceof Error ? err.message : 'QA execution failed'],
    };
  }
}

/**
 * Extracts a poster frame PNG at ~0.5s from a rendered MP4 buffer (e.g., from Higgsfield or Veo)
 * and persists it via cloud/local storage. Returns `undefined` on non-fatal failure.
 */
export async function extractAndStoreVideoPoster(
  videoBuffer: Buffer,
  postId: string,
  title: string,
  userId?: string
): Promise<string | undefined> {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'regardless-poster-'));
  const videoPath = path.join(tempDir, 'input.mp4');
  const posterPath = path.join(tempDir, 'poster.png');
  const ffmpegPath = getFfmpegPath();

  try {
    fs.writeFileSync(videoPath, videoBuffer);
    await execFileAsync(ffmpegPath, [
      '-y',
      '-ss',
      '0.5',
      '-i',
      videoPath,
      '-frames:v',
      '1',
      '-q:v',
      '2',
      posterPath,
    ]);
    if (!fs.existsSync(posterPath) || fs.statSync(posterPath).size === 0) {
      await execFileAsync(ffmpegPath, [
        '-y',
        '-i',
        videoPath,
        '-frames:v',
        '1',
        posterPath,
      ]);
    }
    if (!fs.existsSync(posterPath) || fs.statSync(posterPath).size === 0) {
      return undefined;
    }

    const stored = await copyAssetFile('reels', `reel-${postId}-cover.png`, posterPath, {
      userId,
      postId,
      kind: 'poster',
      label: `${title} (Poster)`,
      mimeType: 'image/png',
    });
    return stored.publicUrl;
  } catch (err) {
    console.warn('[ReelGenerator] Poster extraction failed:', err);
    return undefined;
  } finally {
    try {
      if (fs.existsSync(tempDir)) {
        fs.rmSync(tempDir, { recursive: true, force: true });
      }
    } catch {}
  }
}

/**
 * Legacy helper preserved for backwards compatibility with callers/tests.
 */
export function buildDefaultScenes(
  title: string,
  keyPoints: string[] = []
): ReelScene[] {
  const beats = buildBeatFallbackFromScenesOrPoints(title, keyPoints);
  return beatsToReelScenes(beats, title);
}

/**
 * Generates an audio-synced 1080x1920 30fps vertical Reel MP4 where measured TTS audio
 * is the single source of truth for timeline, visual cuts (3-frame pre-roll), and muxing.
 */
export async function generateLocalReelVideo(
  postId: string,
  reelData?: Partial<ReelData>,
  postTitle = 'Story Breakdown',
  keyPoints: string[] = [],
  creativeDirection?: Partial<CreativeDirection>,
  userId?: string,
  options?: { geminiApiKey?: string; brollVideoPath?: string }
): Promise<{
  videoUrl: string;
  localFilePath: string;
  posterUrl: string;
  durationSeconds: number;
  scenes: ReelScene[];
  beats: ReelBeat[];
  timeline: ReelTimeline;
  timelineUrl: string;
  qaReport: ReelQaReport;
}> {
  ensureDir(REELS_PUBLIC_DIR);
  ensureDir(AUDIO_PUBLIC_DIR);

  const resolvedDirection = creativeDirection?.brandInspiration
    ? parseCreativeDirection(creativeDirection)
    : inferBrandAndMoodDirection(postTitle, creativeDirection);
  const beats = buildBeatFallbackFromScenesOrPoints(
    postTitle,
    keyPoints,
    reelData?.scenes,
    reelData?.beats
  );

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), `regardless-reel-${postId}-`));

  const finalVideoFileName = `reel-${postId}.mp4`;
  const finalPosterFileName = `reel-${postId}-cover.png`;
  const finalTimelineFileName = `reel-${postId}-timeline.json`;
  const tempVideoOnlyPath = path.join(tempDir, 'video-only.mp4');
  const tempMixedAudioPath = path.join(tempDir, 'audio-mixed.wav');
  const tempFinalVideoPath = path.join(tempDir, finalVideoFileName);
  const tempTimelinePath = path.join(tempDir, 'timeline.json');
  const publicTimelinePath = path.join(REELS_PUBLIC_DIR, finalTimelineFileName);
  const ffmpegPath = getFfmpegPath();

  let storedPosterUrl = `/reels/${finalPosterFileName}`;
  let timelineWrittenToPublic = false;

  try {
    // 1. Audio step: probe beat 1 first to cache working TTS model, then generate remaining beats (max 2 concurrent)
    const preferredTtsModelRef: { model?: string } = {};
    const beatAudioPaths = beats.map((_, i) => path.join(tempDir, `voice-${i + 1}.wav`));
    const measuredDurations = new Array<number>(beats.length);

    if (beats.length > 0) {
      measuredDurations[0] = await generateSpeechAudioForBeat(
        beats[0].narration,
        beatAudioPaths[0],
        options?.geminiApiKey,
        preferredTtsModelRef
      );
    }

    if (beats.length > 1) {
      const restDurations = await mapWithConcurrency(
        beats.slice(1),
        2,
        async (beat, relIdx) =>
          generateSpeechAudioForBeat(
            beat.narration,
            beatAudioPaths[relIdx + 1],
            options?.geminiApiKey,
            preferredTtsModelRef
          )
      );
      restDurations.forEach((d, relIdx) => {
        measuredDurations[relIdx + 1] = d;
      });
    }

    // 2. Write timeline.json from measured audio durations (0.3s lead-in, 0.5s tail, 3-frame scene lead)
    const timeline = buildAudioDrivenTimeline(beats, measuredDurations);
    const timelineJsonStr = JSON.stringify(timeline, null, 2);
    fs.writeFileSync(tempTimelinePath, timelineJsonStr, 'utf8');
    try {
      ensureDir(REELS_PUBLIC_DIR);
      fs.writeFileSync(publicTimelinePath, timelineJsonStr, 'utf8');
      timelineWrittenToPublic = true;
    } catch {
      // Read-only filesystem (e.g., serverless); timeline remains embedded in Post content JSON
    }

    // 3. Assemble master continuous voice track at absolute offsets outside any visual cuts
    const masterVoicePath = path.join(tempDir, 'master-voice.wav');
    const masterVoiceDur = await buildMasterVoiceTrack(beatAudioPaths, timeline, masterVoicePath);
    assertCompositionCoversAudio(timeline.totalFrames, masterVoiceDur);

    // 4. Render 30fps spring-animated 1080x1920 frames piped directly into a single H.264 encode
    // (or composited over AI B-roll when `options.brollVideoPath` is provided)
    const legacyScenes = beatsToReelScenes(beats, postTitle);
    const mergedScenes: ReelScene[] = timeline.beats.map((tb, i) => {
      const existingScene = reelData?.scenes?.[i];
      const fallbackScene = legacyScenes[i];
      if (!existingScene) return fallbackScene;
      return {
        ...fallbackScene,
        ...existingScene,
        headline: tb.onscreen_text.replace(/\n/g, ' '),
        onScreenText: tb.onscreen_text,
        spokenNarration: tb.narration,
        visualType: tb.visual_type,
        visualPayload:
          existingScene.visualPayload && Object.keys(existingScene.visualPayload).length > 0
            ? existingScene.visualPayload
            : fallbackScene.visualPayload,
      };
    });

    const posterTempPath = path.join(tempDir, 'poster.png');
    await renderAnimatedFramesToVideo({
      ffmpegPath,
      timeline,
      scenes: mergedScenes,
      postTitle,
      direction: resolvedDirection,
      outputVideoPath: tempVideoOnlyPath,
      posterPath: posterTempPath,
      brollVideoPath: options?.brollVideoPath,
    });

    if (fs.existsSync(posterTempPath)) {
      const storedPoster = await copyAssetFile('reels', finalPosterFileName, posterTempPath, {
        userId,
        postId,
        kind: 'poster',
        label: `${postTitle} (Poster)`,
        mimeType: 'image/png',
      });
      storedPosterUrl = storedPoster.publicUrl;
    }

    // 5. Build mood-matched music bed + beat-aligned transition SFX track
    const musicBedPath = path.join(tempDir, 'mood-bed.wav');
    const sfxTrackPath = path.join(tempDir, 'sfx-track.wav');

    const [musicBed, sfxReady] = await Promise.all([
      resolveMoodMusicBed(
        resolvedDirection.audioMood,
        timeline.totalSec,
        musicBedPath,
        ffmpegPath,
        AUDIO_PUBLIC_DIR
      ),
      buildSfxTrack(timeline, tempDir, sfxTrackPath, ffmpegPath)
        .then(() => true)
        .catch((sfxErr) => {
          console.warn('[ReelGenerator] SFX synthesis skipped:', sfxErr);
          return false;
        }),
    ]);

    // 6. Mix masterVoice + mood music bed + SFX track -> EBU R128 loudness normalization
    const bgFadeOutStart = Math.max(0.2, Number((timeline.totalSec - 0.5).toFixed(3)));
    const mixArgs: string[] = ['-y', '-i', masterVoicePath];
    const mixFilterParts: string[] = [];
    const mixLabels: string[] = ['[0:a]'];
    let inputIndex = 1;

    if (musicBed) {
      mixArgs.push('-stream_loop', '-1', '-i', musicBed.path);
      mixFilterParts.push(
        `[${inputIndex}:a]atrim=0:${timeline.totalSec},asetpts=PTS-STARTPTS,volume=${musicBed.volume},afade=t=in:st=0:d=0.35,afade=t=out:st=${bgFadeOutStart}:d=0.45[bgm]`
      );
      mixLabels.push('[bgm]');
      inputIndex += 1;
    }

    if (sfxReady && fs.existsSync(sfxTrackPath)) {
      mixArgs.push('-i', sfxTrackPath);
      mixFilterParts.push(
        `[${inputIndex}:a]atrim=0:${timeline.totalSec},asetpts=PTS-STARTPTS,volume=0.22[sfx]`
      );
      mixLabels.push('[sfx]');
      inputIndex += 1;
    }

    const paddedAudioDur = Number((timeline.totalSec + 0.06).toFixed(4));
    if (mixLabels.length > 1) {
      mixFilterParts.push(
        `${mixLabels.join('')}amix=inputs=${mixLabels.length}:duration=first:dropout_transition=0:normalize=0,loudnorm=I=-16:TP=-2.0:LRA=11,alimiter=limit=-1.0dB,apad=pad_dur=0.25,atrim=0:${paddedAudioDur},asetpts=PTS-STARTPTS[aout]`
      );
      await execFileAsync(ffmpegPath, [
        ...mixArgs,
        '-filter_complex',
        mixFilterParts.join(';'),
        '-map',
        '[aout]',
        '-ar',
        '44100',
        '-ac',
        '2',
        '-c:a',
        'pcm_s16le',
        '-t',
        String(paddedAudioDur),
        tempMixedAudioPath,
      ]);
    } else {
      await execFileAsync(ffmpegPath, [
        '-y',
        '-i',
        masterVoicePath,
        '-af',
        `loudnorm=I=-16:TP=-2.0:LRA=11,alimiter=limit=-1.0dB,apad=pad_dur=0.25,atrim=0:${paddedAudioDur},asetpts=PTS-STARTPTS`,
        '-ar',
        '44100',
        '-ac',
        '2',
        '-c:a',
        'pcm_s16le',
        '-t',
        String(paddedAudioDur),
        tempMixedAudioPath,
      ]);
    }

    // 7. Mux exact-length video and exact-length audio into MP4 (clamp to timeline.totalSec without -shortest)
    await execFileAsync(ffmpegPath, [
      '-y',
      '-i',
      tempVideoOnlyPath,
      '-i',
      tempMixedAudioPath,
      '-map',
      '0:v:0',
      '-map',
      '1:a:0',
      '-c:v',
      'copy',
      '-c:a',
      'aac',
      '-b:a',
      '192k',
      '-t',
      String(timeline.totalSec),
      '-movflags',
      '+faststart',
      tempFinalVideoPath,
    ]);

    // 8. Run pure-TS QA check against rendered MP4 and timeline
    const qaReport = await runReelQa(tempFinalVideoPath, timeline, ffmpegPath);

    const storedVideo = await copyAssetFile('reels', finalVideoFileName, tempFinalVideoPath, {
      userId,
      postId,
      kind: 'reel',
      label: postTitle,
      mimeType: 'video/mp4',
    });

    return {
      videoUrl: storedVideo.publicUrl,
      localFilePath: storedVideo.localFilePath,
      posterUrl: storedPosterUrl,
      durationSeconds: Number(timeline.totalSec.toFixed(2)),
      scenes: mergedScenes,
      beats,
      timeline,
      timelineUrl: timelineWrittenToPublic ? `/reels/${finalTimelineFileName}` : '',
      qaReport,
    };
  } catch (err) {
    if (timelineWrittenToPublic) {
      try {
        if (fs.existsSync(publicTimelinePath)) fs.unlinkSync(publicTimelinePath);
      } catch {}
    }
    console.error('[ReelGenerator] Failed to compile audio-synced Reel:', err);
    throw new Error(
      `Reel compilation failed: ${err instanceof Error ? err.message : String(err)}`
    );
  } finally {
    try {
      if (fs.existsSync(tempDir)) {
        fs.rmSync(tempDir, { recursive: true, force: true });
      }
    } catch {}
  }
}
