/**
 * @jest-environment node
 */
import React from 'react';
import {
  BRAND_DNA_PROFILES,
  detectBrandProfileId,
  inferBrandAndMoodDirection,
} from '@/lib/brand-dna';
import { chooseSlideLayout, createDynamicSlideElement } from '@/lib/og/slide-layouts';
import {
  buildSlideOgImageUrl,
  parseSlideOgImageUrl,
} from '@/lib/og/slide-generator';
import {
  buildAudioDrivenTimeline,
  buildWordCaptionPages,
  parseReelScriptBeats,
  synthesizeVisualPayload,
} from '@/lib/video/reel-timeline';
import { renderAnimatedReelFrameSvg } from '@/lib/video/motion-frame-renderer';

describe('Brand DNA & Mood Direction Engine', () => {
  it('detects brand profiles from natural topic prompts', () => {
    expect(detectBrandProfileId('Introducing Gemini 4 Argon from Google DeepMind')).toBe(
      'google_gemini'
    );
    expect(detectBrandProfileId('How Anthropic designed Claude Sonnet reasoning')).toBe(
      'anthropic_claude'
    );
    expect(detectBrandProfileId('Apple WWDC keynote M5 Pro chips')).toBe('apple');
    expect(detectBrandProfileId('OpenAI ChatGPT o3 benchmark breakdown')).toBe('openai');
    expect(detectBrandProfileId('Solo travel itinerary in Kyoto Japan')).toBe('travel_journal');
    expect(detectBrandProfileId('Why local SQLite drops API p95 latency')).toBe('developer_dark');
    expect(detectBrandProfileId('Simple morning stretching tips')).toBeNull();
  });

  it('infers Gemini VisualDNA and preserves brand aurora when overridden to light mode', () => {
    const dir = inferBrandAndMoodDirection(
      'Google Gemini 4 launch breakdown',
      undefined,
      'light mode clean background'
    );
    expect(dir.theme).toBe('light');
    expect(dir.brandInspiration).toBe('Google Gemini');
    expect(dir.motif).toBe('spark');
    expect(dir.gradientStops).toEqual(BRAND_DNA_PROFILES.google_gemini.gradientStops);
    expect(dir.palette.background).toBe('#F7F9FF');
  });

  it('keeps backwards-compatible OG URL serialization with new VisualDNA & layout fields', () => {
    const direction = inferBrandAndMoodDirection('Google Gemini 4 launch');
    const url = buildSlideOgImageUrl({
      headline: 'Gemini 4 Is Here',
      take: 'Multimodal reasoning just leaped forward.',
      slideNumber: 2,
      totalSlides: 4,
      direction,
      layout: 'bento_grid',
      kicker: 'LAUNCH',
      metricValue: '2.4x',
      metricLabel: 'Faster reasoning',
      bentoItems: [
        { label: 'Speed', value: '2.4x', detail: 'Lower latency' },
        { label: 'Context', value: '2M', detail: 'Native tokens' },
      ],
    });
    const parsed = parseSlideOgImageUrl(url);
    expect(parsed).not.toBeNull();
    expect(parsed?.layout).toBe('bento_grid');
    expect(parsed?.kicker).toBe('LAUNCH');
    expect(parsed?.metricValue).toBe('2.4x');
    expect(parsed?.bentoItems).toHaveLength(2);
    expect(parsed?.direction?.brandInspiration).toBe('Google Gemini');
    expect(parsed?.direction?.motif).toBe('spark');
  });
});

describe('Multi-layout dynamic slide engine', () => {
  it('varies layouts across slides for advancement mood', () => {
    const geminiDir = inferBrandAndMoodDirection('Google Gemini 4 launch');
    const slide1 = chooseSlideLayout(
      { headline: 'Gemini 4', take: 'A new era.', slideNumber: 1, totalSlides: 4 },
      geminiDir
    );
    const slide2 = chooseSlideLayout(
      { headline: 'Capabilities', take: 'Faster and sharper.', slideNumber: 2, totalSlides: 4 },
      geminiDir
    );
    const slide3 = chooseSlideLayout(
      { headline: 'Speedup', take: 'Real workloads.', slideNumber: 3, totalSlides: 4 },
      geminiDir
    );
    expect(slide1).toBe('keynote_hero');
    expect(slide2).toBe('bento_grid');
    expect(slide3).toBe('metric_spotlight');
  });

  it('constructs valid React elements for all 6 dynamic layout archetypes', () => {
    const geminiDir = inferBrandAndMoodDirection('Google Gemini 4 launch');
    const archetypes = [
      'keynote_hero',
      'metric_spotlight',
      'bento_grid',
      'editorial_quote',
      'split_visual',
      'full_bleed_overlay',
    ] as const;

    for (const layout of archetypes) {
      const el = createDynamicSlideElement({
        headline: 'Dynamic Layout Headline',
        take: 'Supporting copy for layout test.',
        slideNumber: 1,
        totalSlides: 3,
        direction: geminiDir,
        layout,
      });
      expect(React.isValidElement(el)).toBe(true);
    }
  });

  it('renders unified top slide counter chrome and footer handle across core carousel layouts', () => {
    const geminiDir = inferBrandAndMoodDirection('Google Gemini 4 launch');
    const layouts = [
      'keynote_hero',
      'split_visual',
      'metric_spotlight',
      'bento_grid',
      'editorial_quote',
    ] as const;

    const collectText = (node: unknown): string => {
      if (node === null || node === undefined || typeof node === 'boolean') return '';
      if (typeof node === 'string' || typeof node === 'number') return String(node);
      if (Array.isArray(node)) return node.map(collectText).join(' ');
      if (React.isValidElement<{ children?: unknown }>(node)) {
        return collectText(node.props?.children);
      }
      return '';
    };

    for (const layout of layouts) {
      const el = createDynamicSlideElement({
        headline: 'Unified Deck Styling',
        take: 'Every slide shares consistent chrome and visual identity.',
        slideNumber: 2,
        totalSlides: 4,
        handle: '@regardless.ai',
        direction: geminiDir,
        layout,
      });
      const text = collectText(el);
      expect(text).toMatch(/2\s*\/\s*4/);
      expect(text).toContain('@regardless.ai');
      expect(el.props.style.backgroundColor).toBe(geminiDir.palette.background);
      expect(el.props.style.borderTop).toBeUndefined();
    }
  });
});

describe('30fps animated reel renderer & timeline helpers', () => {
  it('fixes acronym casing and replaces non-contrastive comparison beats with bento_grid', () => {
    const [beat] = parseReelScriptBeats([
      {
        id: 'beat-1',
        narration: 'Try local db reads on your app today and measure the api speed.',
        onscreen_text: 'Measure local db speed',
        visual_type: 'comparison',
        broll_keywords: ['local db', 'api'],
      },
    ]);
    const payload = synthesizeVisualPayload(beat, 'Local DB', 0);
    expect(payload._fallbackLayout).toBe('bento_grid');
    expect(Array.isArray(payload.items)).toBe(true);
    expect(String(payload.title)).toContain('DB');
  });

  it('chunks timed words into kinetic caption pages without truncating sentences', () => {
    const words = [
      { w: 'Gemini', startSec: 0.3, endSec: 0.6 },
      { w: '4', startSec: 0.6, endSec: 0.8 },
      { w: 'just', startSec: 0.8, endSec: 1.0 },
      { w: 'changed', startSec: 1.0, endSec: 1.4 },
      { w: 'everything', startSec: 1.4, endSec: 1.9 },
      { w: 'overnight.', startSec: 1.9, endSec: 2.3 },
    ];
    const pages = buildWordCaptionPages(words, 4);
    expect(pages).toHaveLength(2);
    expect(pages[0].words.map((w) => w.w)).toEqual(['Gemini', '4', 'just', 'changed']);
    expect(pages[1].words.map((w) => w.w)).toEqual(['everything', 'overnight.']);
  });

  it('renders progressive animation frames and transparent hybrid B-roll overlay mode', () => {
    const geminiDir = inferBrandAndMoodDirection('Google Gemini 4 launch');
    const beats = parseReelScriptBeats([
      {
        id: 'beat-1',
        narration: 'Google Gemini 4 runs two times faster on multimodal tasks.',
        onscreen_text: 'Gemini 4\n2x Faster',
        visual_type: 'stat_card',
        broll_keywords: ['gemini', 'speed'],
      },
    ]);
    const timeline = buildAudioDrivenTimeline(beats, [3.0]);
    const scene = {
      sceneNumber: 1,
      timeRange: '00:00 - 00:03',
      headline: 'Gemini 4 2x Faster',
      visualCue: 'gemini, speed',
      spokenNarration: beats[0].narration,
      onScreenText: beats[0].onscreen_text,
      takeaway: beats[0].narration,
      visualType: 'stat_card' as const,
      visualPayload: {
        label: 'MULTIMODAL SPEED',
        metrics: [{ name: 'Gemini 4', value: '2.0x', ratio: 0.9 }],
        callout: 'Faster reasoning across modalities',
      },
    };

    const frameStart = renderAnimatedReelFrameSvg({
      scene,
      beat: timeline.beats[0],
      beatIndex: 0,
      beatLocalFrame: 1,
      globalFrame: 1,
      timeline,
      title: 'Gemini 4 Launch',
      direction: geminiDir,
    });
    const frameLater = renderAnimatedReelFrameSvg({
      scene,
      beat: timeline.beats[0],
      beatIndex: 0,
      beatLocalFrame: 45,
      globalFrame: 45,
      timeline,
      title: 'Gemini 4 Launch',
      direction: geminiDir,
    });
    const frameTransparent = renderAnimatedReelFrameSvg({
      scene,
      beat: timeline.beats[0],
      beatIndex: 0,
      beatLocalFrame: 20,
      globalFrame: 20,
      timeline,
      title: 'Gemini 4 Launch',
      direction: geminiDir,
      transparentBg: true,
    });

    expect(frameStart).not.toEqual(frameLater);
    expect(frameStart).toContain('<svg');
    expect(frameStart).toContain('MULTIMODAL SPEED');
    expect(frameTransparent).toContain('scrimGrad');
    expect(frameTransparent).not.toContain('<rect x="0" y="0" width="1080" height="1920" fill="#0B1020"');
  });
});
