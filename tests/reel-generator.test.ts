import { buildSceneSvg, fitText, measureTextWidth } from '@/lib/video/scene-svg-renderers';
import { buildDefaultScenes } from '@/lib/video/reel-generator';
import {
  assertCompositionCoversAudio,
  beatsToReelScenes,
  buildAudioDrivenTimeline,
  clampOnscreenText,
  parseReelScriptBeats,
  REEL_FPS,
  REEL_LEAD_IN_SEC,
  REEL_TAIL_SEC,
  SCENE_LEAD_FRAMES,
  secToFrames,
  synthesizeVisualPayload,
} from '@/lib/video/reel-timeline';
import { evaluateReelQaMetrics } from '@/lib/video/reel-qa';
import { reconcileStaleReelStatus, REEL_STALE_TIMEOUT_MS } from '@/lib/video/reel-queue';
import { userRequestedVideoOrReel } from '@/lib/creative-direction';

describe('Audio-First Reel Pipeline & Clean Renderer', () => {
  it('validates structured beat JSON and enforces max 28 chars/line, max 2 lines on onscreen_text', () => {
    const beats = parseReelScriptBeats([
      {
        id: 'beat-1',
        narration: 'Gemini 4 Neon cuts inference latency in half. Extra sentence ignored.',
        onscreen_text: 'Gemini 4 Neon cuts production inference latency in half right now.',
        visual_type: 'stat_card',
        broker_keywords: ['latency', 'benchmark'],
        source_url: 'https://example.com',
      },
      {
        id: 'beat-2',
        narration: 'Streaming tokens start before the model finishes planning',
        onscreen_text: 'Faster streaming tokens.\nLower token cost.',
        visual_type: 'architecture_diagram',
        broll_keywords: ['streaming', 'tokens'],
        source_url: null,
      },
    ]);

    expect(beats).toHaveLength(2);
    expect(beats[0].narration).toBe('Gemini 4 Neon cuts inference latency in half.');
    expect(beats[0].broll_keywords).toEqual(['latency', 'benchmark']);
    expect(beats[1].narration.endsWith('.')).toBe(true);

    for (const beat of beats) {
      const lines = beat.onscreen_text.split('\n');
      expect(lines.length).toBeLessThanOrEqual(2);
      for (const line of lines) {
        expect(line.length).toBeLessThanOrEqual(28);
      }
    }

    const clamped = clampOnscreenText('Predictable edge performance across every single production workload');
    const clampedLines = clamped.split('\n');
    expect(clampedLines.length).toBeLessThanOrEqual(2);
    expect(clampedLines.every((l) => l.length <= 28)).toBe(true);
  });

  it('builds audio-driven timeline.json with 0.3s lead-in, 0.5s tail, 3-frame scene lead, and all scenes preserved', () => {
    const beats = parseReelScriptBeats([
      { id: 'beat-1', narration: 'Hook sentence here.', visual_type: 'typography', broll_keywords: ['hook'] },
      { id: 'beat-2', narration: 'Second point matters.', visual_type: 'stat_card', broll_keywords: ['stat'] },
      { id: 'beat-3', narration: 'Third point architecture.', visual_type: 'architecture_diagram', broll_keywords: ['arch'] },
      { id: 'beat-4', narration: 'Fourth point conclusion and CTA.', visual_type: 'comparison', broll_keywords: ['cta'] },
    ]);
    const measuredDurations = [2.4, 3.1, 2.8, 3.2];

    const timeline = buildAudioDrivenTimeline(beats, measuredDurations);

    expect(timeline.fps).toBe(REEL_FPS);
    expect(timeline.leadInSec).toBe(REEL_LEAD_IN_SEC);
    expect(timeline.tailSec).toBe(REEL_TAIL_SEC);
    expect(timeline.beats).toHaveLength(4);

    // Beat 1 starts at lead-in 0.3s; Scene 1 starts at frame 0
    expect(timeline.beats[0].startSec).toBe(REEL_LEAD_IN_SEC);
    expect(timeline.beats[0].sceneStartFrame).toBe(0);

    // Beats 2..4 start scenes 3 frames before their beat's first word
    for (let i = 1; i < timeline.beats.length; i++) {
      const b = timeline.beats[i];
      const expectedLeadFrame = Math.max(1, secToFrames(b.words[0].startSec) - SCENE_LEAD_FRAMES);
      expect(b.sceneStartFrame).toBe(expectedLeadFrame);
      expect(b.words.length).toBeGreaterThan(0);
    }

    // Visual frame sum equals totalFrames strictly so the last scene (Beat 4) never drops
    const totalSceneFrames = timeline.beats.reduce((sum, b) => sum + b.sceneDurationFrames, 0);
    expect(totalSceneFrames).toBe(timeline.totalFrames);
    expect(timeline.totalSec).toBeCloseTo(timeline.totalFrames / REEL_FPS, 3);
    expect(timeline.beats[3].sceneDurationFrames).toBeGreaterThanOrEqual(6);

    // Composition >= audio guard
    expect(() => assertCompositionCoversAudio(timeline.totalFrames, timeline.beats[3].endSec)).not.toThrow();
    expect(() => assertCompositionCoversAudio(timeline.totalFrames - 30, timeline.totalSec)).toThrow(
      /shorter than measured audio/i
    );
  });

  it('renders clean 1080x1920 SVG without template labels, PART pills, or fake waveforms', () => {
    const scenes = buildDefaultScenes('Gemini 4 Neon Architecture', [
      'Sub-100ms streaming latency at lower cost.',
      'Native multimodal reasoning in production.',
      'Drop-in replacement via REST API.',
    ]);

    expect(scenes.length).toBeGreaterThanOrEqual(4);
    const svg = buildSceneSvg(scenes[0], 0, scenes.length, 'Gemini 4 Neon Architecture', {
      theme: 'cinematic',
    });

    expect(svg).toContain('width="1080" height="1920" viewBox="0 0 720 1280"');
    expect(svg).toContain('<linearGradient id="bg-base"');
    expect(svg).toContain('<radialGradient id="ambient-glow"');

    // No template chrome or fake waveform
    expect(svg).not.toContain('AUDIO SPECTRUM');
    expect(svg).not.toContain('NARRATION');
    expect(svg).not.toContain('TYPOGRAPHY');
    expect(svg).not.toContain('ARCHITECTURE DIAGRAM');
    expect(svg).not.toContain('COMPARISON');
    expect(svg).not.toContain('CINEMATIC • REEL');
    expect(svg).not.toContain('Studio Voiceover');
    expect(svg).not.toContain('PART 1 OF');
  });

  it('fits text dynamically with measureTextWidth + fitText instead of mid-word char slicing', () => {
    const narrow = measureTextWidth('iiii', 20);
    const wide = measureTextWidth('WWWW', 20);
    expect(wide).toBeGreaterThan(narrow);

    const fitted = fitText('Predictable Sub-100ms Streaming Architecture Across Workloads', 420, 44, 24, 2);
    expect(fitted.lines.length).toBeLessThanOrEqual(2);
    expect(fitted.fontSize).toBeLessThanOrEqual(44);
    expect(fitted.fontSize).toBeGreaterThanOrEqual(24);
  });

  it('detects explicit video/reel requests cleanly', () => {
    expect(userRequestedVideoOrReel('Create 3 LinkedIn post ideas on AI agents')).toBe(false);
    expect(userRequestedVideoOrReel('Make a short Instagram reel about Redis')).toBe(true);
    expect(userRequestedVideoOrReel('Draft a 30s video script comparing Neon vs Opus')).toBe(true);
  });

  it('synthesizes structured visualPayload for all 6 visual types and avoids duplicating identical text 3x', () => {
    const types = [
      'stat_card',
      'terminal',
      'architecture_diagram',
      'timeline',
      'comparison',
      'typography',
    ] as const;

    const beats = parseReelScriptBeats(
      types.map((visual_type, i) => ({
        id: `beat-${i + 1}`,
        narration: `Latency dropped 48% when moving from batch queues to streaming workers.`,
        onscreen_text: `Beat ${i + 1} Headline`,
        visual_type,
        broll_keywords: ['latency', 'streaming', 'workers'],
      }))
    );

    const scenes = beatsToReelScenes(beats, 'Streaming Latency');
    expect(scenes).toHaveLength(6);

    for (const scene of scenes) {
      expect(scene.visualPayload).toBeDefined();
      expect(Object.keys(scene.visualPayload || {}).length).toBeGreaterThan(0);
    }

    expect(synthesizeVisualPayload(beats[0], 'Streaming Latency', 0)).toHaveProperty('metrics');
    expect(synthesizeVisualPayload(beats[1], 'Streaming Latency', 1)).toHaveProperty('lines');
    expect(synthesizeVisualPayload(beats[2], 'Streaming Latency', 2)).toHaveProperty('nodes');
    expect(synthesizeVisualPayload(beats[3], 'Streaming Latency', 3)).toHaveProperty('steps');
    expect(synthesizeVisualPayload(beats[4], 'Streaming Latency', 4)).toHaveProperty('rows');

    // Verify typography scene does not repeat the exact same headline string 3 times
    const dupScene = {
      ...scenes[5],
      headline: 'Short Hook',
      onScreenText: 'Short Hook',
      spokenNarration: 'This fuller narration explains why the hook matters in practice.',
      visualPayload: {},
    };
    const svg = buildSceneSvg(dupScene, 0, 6, 'Streaming Latency', { theme: 'dark' });
    const occurrences = svg.split('Short Hook').length - 1;
    expect(occurrences).toBe(1);
  });

  it('evaluates Reel QA metrics accurately for passing and failing renders', () => {
    const beats = parseReelScriptBeats([
      { id: 'beat-1', narration: 'Hook beat one.', visual_type: 'typography' },
      { id: 'beat-2', narration: 'Point beat two.', visual_type: 'stat_card' },
    ]);
    const timeline = buildAudioDrivenTimeline(beats, [2.0, 2.0]);
    const cut2Sec = timeline.beats[1].sceneStartFrame / REEL_FPS;

    const passing = evaluateReelQaMetrics({
      videoDurationSec: timeline.totalSec,
      audioDurationSec: timeline.totalSec - 0.01,
      freezeDurationsSec: [],
      detectedCutTimesSec: [cut2Sec],
      silenceDurationsSec: [],
      integratedLufs: -16.1,
      truePeakDb: -2.1,
      timeline,
    });
    expect(passing.passed).toBe(true);
    expect(passing.failures).toEqual([]);

    const failing = evaluateReelQaMetrics({
      videoDurationSec: timeline.totalSec,
      audioDurationSec: timeline.totalSec - 0.35,
      freezeDurationsSec: [2.2],
      detectedCutTimesSec: [cut2Sec + 0.5],
      silenceDurationsSec: [timeline.totalSec],
      integratedLufs: null,
      truePeakDb: null,
      timeline,
    });
    expect(failing.passed).toBe(false);
    expect(failing.failures.length).toBeGreaterThanOrEqual(3);
  });

  it('reconciles stale queued/rendering reel statuses into failed state', () => {
    const now = Date.now();
    const staleContent: any = {
      slides: [],
      caption: 'Reel',
      hashtags: [],
      altTexts: [],
      format: 'video',
      assetStatus: {
        reel: {
          status: 'rendering',
          updatedAt: new Date(now - REEL_STALE_TIMEOUT_MS - 1000).toISOString(),
        },
      },
    };

    const reconciled = reconcileStaleReelStatus(staleContent, 'stale-post-999', now);
    expect(reconciled.updated).toBe(true);
    expect(reconciled.content.assetStatus?.reel?.status).toBe('failed');
    expect(reconciled.content.assetStatus?.reel?.error).toMatch(/timed out|interrupted/i);

    const freshContent: any = {
      ...staleContent,
      assetStatus: {
        reel: {
          status: 'rendering',
          updatedAt: new Date(now - 5000).toISOString(),
        },
      },
    };
    const freshCheck = reconcileStaleReelStatus(freshContent, 'fresh-post-1', now);
    expect(freshCheck.updated).toBe(false);
  });
});
