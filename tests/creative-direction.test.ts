/**
 * @jest-environment node
 */
import fs from 'fs';
import {
  DEFAULT_CREATIVE_DIRECTION,
  extractStyleOverridesFromPrompt,
  parseCreativeDirection,
  buildRemoteReelPrompt,
} from '@/lib/creative-direction';
import { buildSlideOgImageUrl, parseSlideOgImageUrl } from '@/lib/og/slide-generator';
import { buildSceneSvg } from '@/lib/video/scene-svg-renderers';
import { buildDefaultScenes } from '@/lib/video/reel-generator';
import { saveAssetFile } from '@/lib/storage/local-storage';

describe('CreativeDirection & topic-agnostic generation', () => {
  it('safely parses malformed creativeDirection inputs into valid defaults without throwing', () => {
    const nullResult = parseCreativeDirection(null);
    expect(nullResult.theme).toBe('dark');
    expect(nullResult.palette.background).toBe(DEFAULT_CREATIVE_DIRECTION.palette.background);

    const badResult = parseCreativeDirection({
      theme: 'neon-banana',
      visualMode: '3d_hologram',
      palette: {
        background: 'not-a-hex',
        surface: '#12',
        primaryText: 'rgb(0,0,0)',
        secondaryText: '#9C98AE',
        accent: 'purple',
      },
      typography: {
        headingFont: '',
        bodyFont: '',
        style: 'comic-sans',
      },
      tone: '',
    });

    expect(badResult.theme).toBe('dark');
    expect(badResult.visualMode).toBe('typography');
    expect(badResult.palette.background).toBe(DEFAULT_CREATIVE_DIRECTION.palette.background);
    expect(badResult.palette.surface).toBe(DEFAULT_CREATIVE_DIRECTION.palette.surface);
    expect(badResult.palette.primaryText).toBe(DEFAULT_CREATIVE_DIRECTION.palette.primaryText);
    expect(badResult.palette.secondaryText).toBe('#9C98AE');
    expect(badResult.palette.accent).toBe(DEFAULT_CREATIVE_DIRECTION.palette.accent);
    expect(badResult.typography.style).toBe('technical');
  });

  it('gives explicit userOverrides precedence over model choices', () => {
    const modelDirection = {
      theme: 'dark',
      visualMode: 'ai_illustration',
      palette: {
        background: '#12141C',
        surface: '#1B1E2B',
        primaryText: '#F5F4FA',
        secondaryText: '#9C98AE',
        accent: '#8B7FE8',
      },
      typography: {
        headingFont: 'Inter',
        bodyFont: 'Inter',
        style: 'technical',
      },
      tone: 'technical dark mode',
    };

    const overrideStr = 'Clean light minimal style, typography only, accent #E11D48';
    const resolved = parseCreativeDirection(modelDirection, overrideStr);

    expect(['light', 'minimal']).toContain(resolved.theme);
    expect(resolved.visualMode).toBe('typography');
    expect(resolved.palette.accent).toBe('#E11D48');
    expect(resolved.palette.background).not.toBe('#12141C');
    expect(resolved.userOverrides).toBe(overrideStr);
  });

  it('extracts styling instructions from natural chat prompts', () => {
    const extracted = extractStyleOverridesFromPrompt(
      'Give me 4 Instagram carousel ideas about personal finance. Style: warm editorial light theme, serif headings, accent #C84B31'
    );
    expect(extracted).toContain('warm editorial light theme');
    expect(extracted).toContain('#C84B31');
  });

  it('round-trips CreativeDirection through slide OG image URLs', () => {
    const editorialDir = parseCreativeDirection({ theme: 'editorial', handle: '@finance.daily' });
    const url = buildSlideOgImageUrl({
      headline: '50/30/20 Budget Rule',
      take: 'Allocate 50% to needs, 30% to wants, 20% to savings.',
      slideNumber: 1,
      totalSlides: 5,
      direction: editorialDir,
    });

    const parsed = parseSlideOgImageUrl(url);
    expect(parsed).not.toBeNull();
    expect(parsed?.handle).toBe('@finance.daily');
    expect(parsed?.direction?.theme).toBe('editorial');
    expect(parsed?.direction?.palette?.background).toBe('#F4F1EA');
    expect(parsed?.direction?.palette?.accent).toBe('#C84B31');
  });

  it('renders non-tech reel SVG scenes and default scenes with zero Gemini 4 Pro content', () => {
    const direction = parseCreativeDirection({
      theme: 'editorial',
      handle: '@wander.notes',
      brandLabel: 'TRAVEL GUIDE',
    });

    const financeSvg = buildSceneSvg(
      {
        sceneNumber: 1,
        timeRange: '00:00 - 00:10',
        headline: 'Index Fund Compounding',
        visualCue: 'Warm editorial chart comparing savings vs index fund',
        spokenNarration: 'Consistent monthly contributions compound dramatically over 20 years.',
        onScreenText: 'Compounding turns $500/month into $380k+ over 20 years.',
        takeaway: 'Time in the market beats timing the market.',
        visualType: 'stat_card',
        visualPayload: {
          label: '20-YEAR GROWTH',
          metrics: [
            { name: 'Cash Savings (1%)', value: '$132,000', ratio: 0.35 },
            { name: 'Index Fund (8%)', value: '$294,000', ratio: 0.88 },
          ],
          callout: 'Starting 5 years earlier doubles your compounding curve',
        },
      },
      0,
      3,
      'Personal Finance Basics',
      direction
    );

    expect(financeSvg).toContain('Index Fund Compounding');
    expect(financeSvg).toContain('20-YEAR GROWTH');
    expect(financeSvg).toContain('$294,000');
    expect(financeSvg).toContain('@wander.notes');
    expect(financeSvg).toContain('#F4F1EA');

    const defaultTravelScenes = buildDefaultScenes('Mediterranean Solo Travel Guide', [
      'Book shoulder-season rail passes early',
      'Pack one 35L carry-on backpack',
    ]);
    const travelSvg = buildSceneSvg(defaultTravelScenes[0], 0, 3, 'Mediterranean Solo Travel Guide', direction);

    for (const svg of [financeSvg, travelSvg]) {
      expect(svg).not.toContain('Gemini 4 Pro');
      expect(svg).not.toContain('144.0s');
      expect(svg).not.toContain('2.4m');
      expect(svg).not.toContain('gemini-reasoning-config');
      expect(svg).not.toContain('TECH BRIEFING');
      expect(svg).not.toContain('EXPERT ANALYSIS');
    }

    const remotePrompt = buildRemoteReelPrompt(
      'Mediterranean Solo Travel Guide',
      ['Shoulder season rail', 'Carry-on only'],
      { scriptOverview: 'Practical coastal itinerary', scenes: defaultTravelScenes },
      direction
    );
    expect(remotePrompt).toContain('Mediterranean Solo Travel Guide');
    expect(remotePrompt).toContain('editorial');
    expect(remotePrompt).not.toContain('cyberpunk');
  });

  it('saves assets through the local storage helper', async () => {
    const testName = `test_asset_${Date.now()}.txt`;
    const stored = await saveAssetFile('uploads', testName, Buffer.from('ok'));
    try {
      expect(stored.publicUrl).toBe(`/uploads/${testName}`);
      expect(stored.localFilePath).toBe(`public/uploads/${testName}`);
      expect(fs.existsSync(stored.absolutePath)).toBe(true);
    } finally {
      if (fs.existsSync(stored.absolutePath)) {
        fs.unlinkSync(stored.absolutePath);
      }
    }
  });
});
