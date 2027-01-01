/** @jest-environment node */
import { NextRequest } from 'next/server';

const mockGetAuthUser = jest.fn();
const mockGetResolvedAiCredentials = jest.fn();
const mockGenerateTextWithRouting = jest.fn();
const mockHasConnectedCloudStorage = jest.fn();
const mockRenderSlideImageBuffer = jest.fn();
const mockSaveAssetFile = jest.fn();
const mockPostFindUnique = jest.fn();
const mockPostUpdate = jest.fn();

jest.mock('@/lib/auth', () => ({
  getAuthUser: (...args: unknown[]) => mockGetAuthUser(...args),
}));

jest.mock('@/lib/ai-config', () => ({
  getResolvedAiCredentials: (...args: unknown[]) => mockGetResolvedAiCredentials(...args),
}));

jest.mock('@/lib/ai-text', () => ({
  generateTextWithRouting: (...args: unknown[]) => mockGenerateTextWithRouting(...args),
}));

jest.mock('@/lib/storage/provider', () => ({
  hasConnectedCloudStorage: (...args: unknown[]) => mockHasConnectedCloudStorage(...args),
}));

jest.mock('@/lib/og/slide-generator', () => {
  const actual = jest.requireActual('@/lib/og/slide-generator');
  return {
    ...actual,
    renderSlideImageBuffer: (...args: unknown[]) => mockRenderSlideImageBuffer(...args),
  };
});

jest.mock('@/lib/storage/local-storage', () => ({
  saveAssetFile: (...args: unknown[]) => mockSaveAssetFile(...args),
}));

jest.mock('@/lib/composio', () => ({
  generateSlideImage: jest.fn(),
  generateReelWithGemini: jest.fn(),
}));

jest.mock('@/lib/prisma', () => ({
  prisma: {
    post: {
      findUnique: (...args: unknown[]) => mockPostFindUnique(...args),
      update: (...args: unknown[]) => mockPostUpdate(...args),
    },
  },
}));

import { PATCH } from '@/app/api/drafts/route';

describe('PATCH /api/drafts action=revise feedback loop', () => {
  const baseDirection = {
    theme: 'light' as const,
    visualMode: 'mixed' as const,
    palette: {
      background: '#F8F8F8',
      surface: '#FFFFFF',
      primaryText: '#1A1A1A',
      secondaryText: '#5A5A5A',
      accent: '#007AFF',
    },
    typography: {
      headingFont: 'Inter',
      bodyFont: 'Inter',
      style: 'bold' as const,
    },
    tone: 'clear, actionable, and modern',
    handle: '@regardless.ai',
    mood: 'advancement' as const,
    motif: 'grid' as const,
    gradientStops: ['#4285F4', '#34A853', '#FBBC05'],
    brandInspiration: 'Google AI Product Launches',
  };

  const baseSlides = [
    {
      id: 'slide-1',
      type: 'mixed' as const,
      layout: 'keynote_hero' as const,
      headline: 'Original Hook',
      body: 'Original body 1',
      text: 'Original body 1',
      order: 1,
      imageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/og-slide-1.png',
    },
    {
      id: 'slide-2',
      type: 'mixed' as const,
      layout: 'split_visual' as const,
      headline: 'Original Step 2',
      body: 'Original body 2',
      text: 'Original body 2',
      order: 2,
      imageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/og-slide-2.png',
    },
    {
      id: 'slide-3',
      type: 'mixed' as const,
      layout: 'metric_spotlight' as const,
      headline: 'Original Stat',
      body: 'Original body 3',
      text: 'Original body 3',
      metricValue: '8',
      metricLabel: 'Slides',
      order: 3,
      imageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/og-slide-3.png',
    },
  ];

  const baseSources = [
    { title: 'Verified Source', url: 'https://example.com/article', content: 'Verified snippet' },
  ];

  beforeEach(() => {
    jest.clearAllMocks();
    mockGetAuthUser.mockResolvedValue({ id: 'user-1', email: 'u@example.com' });
    mockGetResolvedAiCredentials.mockResolvedValue({
      geminiApiKey: 'AIzaTestKey',
      routing: { textProvider: 'gemini', slideProvider: 'gemini', reelProvider: 'local_motion' },
    });
    mockHasConnectedCloudStorage.mockResolvedValue(true);
    mockRenderSlideImageBuffer.mockResolvedValue(Buffer.from('png-bytes'));
    mockSaveAssetFile.mockImplementation(async (_bucket, _name, _buf, opts) => ({
      publicUrl: `https://res.cloudinary.com/demo/image/upload/v2/og-slide-rerender-${opts?.slideNumber}.png`,
      localFilePath: '',
      absolutePath: '',
      provider: 'cloudinary',
    }));
    mockPostUpdate.mockImplementation(async ({ data }) => ({
      id: 'post-rev-1',
      userId: 'user-1',
      platform: 'INSTAGRAM',
      title: 'URL to Carousel',
      status: data.status,
      currentVersion: data.currentVersion,
      content: data.content,
      versions: [],
      idea: { title: 'URL to Carousel' },
    }));
  });

  it('preserves creativeDirection, sources, and untouched slides when LLM omits them on copy feedback', async () => {
    mockPostFindUnique.mockResolvedValueOnce({
      id: 'post-rev-1',
      userId: 'user-1',
      platform: 'INSTAGRAM',
      status: 'DRAFTED',
      title: 'URL to Carousel',
      currentVersion: 1,
      idea: { title: 'URL to Carousel' },
      content: {
        format: 'carousel',
        caption: 'Original caption',
        hashtags: ['#ai'],
        altTexts: ['A1', 'A2', 'A3'],
        creativeDirection: baseDirection,
        sources: baseSources,
        sourcePrompt: 'Write an IG carousel',
        slides: baseSlides,
      },
    });

    // Simulate LLM omitting creativeDirection, sources, layout, and imageUrl
    mockGenerateTextWithRouting.mockResolvedValueOnce(
      JSON.stringify({
        caption: 'Updated caption',
        hashtags: ['#ai', '#carousels'],
        slides: [
          { id: 'slide-1', headline: 'Original Hook', body: 'Original body 1' },
          { id: 'slide-2', headline: 'Punchier Step 2', body: 'Sharper body 2' },
          {
            id: 'slide-3',
            headline: 'Original Stat',
            body: 'Original body 3',
            metricValue: '8',
            metricLabel: 'Slides',
          },
        ],
      })
    );

    const req = new NextRequest('http://localhost:3000/api/drafts', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        postId: 'post-rev-1',
        action: 'revise',
        feedback: 'Make slide 2 punchier',
      }),
    });

    const res = await PATCH(req);
    expect(res.status).toBe(200);
    const data = await res.json();

    // Preserved top-level metadata
    expect(data.content.creativeDirection.theme).toBe('light');
    expect(data.content.creativeDirection.brandInspiration).toBe('Google AI Product Launches');
    expect(data.content.sources).toEqual(baseSources);
    expect(data.content.sourcePrompt).toBe('Write an IG carousel');

    // Only slide 2 re-rendered using preserved creativeDirection & layout
    expect(mockRenderSlideImageBuffer).toHaveBeenCalledTimes(1);
    expect(mockRenderSlideImageBuffer).toHaveBeenCalledWith(
      expect.objectContaining({
        slideNumber: 2,
        headline: 'Punchier Step 2',
        layout: 'split_visual',
        direction: expect.objectContaining({ theme: 'light' }),
      })
    );
    expect(data.content.slides[0].imageUrl).toBe(baseSlides[0].imageUrl);
    expect(data.content.slides[0].layout).toBe('keynote_hero');
    expect(data.content.slides[1].imageUrl).toContain('og-slide-rerender-2.png');
    expect(data.content.slides[2].imageUrl).toBe(baseSlides[2].imageUrl);
    expect(data.content.slides[2].layout).toBe('metric_spotlight');
  });

  it('updates creativeDirection and re-renders ALL slides on styling feedback', async () => {
    mockPostFindUnique.mockResolvedValueOnce({
      id: 'post-rev-1',
      userId: 'user-1',
      platform: 'INSTAGRAM',
      status: 'DRAFTED',
      title: 'URL to Carousel',
      currentVersion: 1,
      idea: { title: 'URL to Carousel' },
      content: {
        format: 'carousel',
        caption: 'Original caption',
        hashtags: ['#ai'],
        altTexts: ['A1', 'A2', 'A3'],
        creativeDirection: { ...baseDirection, theme: 'dark' },
        slides: baseSlides,
      },
    });

    mockGenerateTextWithRouting.mockResolvedValueOnce(
      JSON.stringify({
        caption: 'Original caption',
        hashtags: ['#ai'],
        slides: baseSlides.map(({ id, headline, body }) => ({ id, headline, body })),
      })
    );

    const req = new NextRequest('http://localhost:3000/api/drafts', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        postId: 'post-rev-1',
        action: 'revise',
        feedback: 'Switch to light theme with consistent styling across all slides',
      }),
    });

    const res = await PATCH(req);
    expect(res.status).toBe(200);
    const data = await res.json();

    expect(data.content.creativeDirection.theme).toBe('light');
    expect(mockRenderSlideImageBuffer).toHaveBeenCalledTimes(3);
    expect(data.content.slides[0].imageUrl).toContain('og-slide-rerender-1.png');
    expect(data.content.slides[1].imageUrl).toContain('og-slide-rerender-2.png');
    expect(data.content.slides[2].imageUrl).toContain('og-slide-rerender-3.png');
  });

  it('re-renders all slides when slide count changes and re-renders affected slide when metricValue changes', async () => {
    // 1. Slide count changed 3 -> 2
    mockPostFindUnique.mockResolvedValueOnce({
      id: 'post-rev-1',
      userId: 'user-1',
      platform: 'INSTAGRAM',
      status: 'DRAFTED',
      title: 'URL to Carousel',
      currentVersion: 1,
      idea: { title: 'URL to Carousel' },
      content: {
        format: 'carousel',
        caption: 'Original caption',
        hashtags: ['#ai'],
        altTexts: ['A1', 'A2', 'A3'],
        creativeDirection: baseDirection,
        slides: baseSlides,
      },
    });
    mockGenerateTextWithRouting.mockResolvedValueOnce(
      JSON.stringify({
        caption: 'Tighter deck',
        slides: [baseSlides[0], baseSlides[1]].map(({ id, headline, body }) => ({
          id,
          headline,
          body,
        })),
      })
    );

    const shrinkRes = await PATCH(
      new NextRequest('http://localhost:3000/api/drafts', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          postId: 'post-rev-1',
          action: 'revise',
          feedback: 'Trim to 2 slides',
        }),
      })
    );
    expect(shrinkRes.status).toBe(200);
    expect(mockRenderSlideImageBuffer).toHaveBeenCalledTimes(2);
    expect(mockRenderSlideImageBuffer).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ slideNumber: 1, totalSlides: 2 })
    );
    expect(mockRenderSlideImageBuffer).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ slideNumber: 2, totalSlides: 2 })
    );

    // 2. metricValue changed on slide 3 only
    mockRenderSlideImageBuffer.mockClear();
    mockPostFindUnique.mockResolvedValueOnce({
      id: 'post-rev-1',
      userId: 'user-1',
      platform: 'INSTAGRAM',
      status: 'DRAFTED',
      title: 'URL to Carousel',
      currentVersion: 2,
      idea: { title: 'URL to Carousel' },
      content: {
        format: 'carousel',
        caption: 'Original caption',
        hashtags: ['#ai'],
        altTexts: ['A1', 'A2', 'A3'],
        creativeDirection: baseDirection,
        slides: baseSlides,
      },
    });
    mockGenerateTextWithRouting.mockResolvedValueOnce(
      JSON.stringify({
        caption: 'Original caption',
        slides: [
          { id: 'slide-1', headline: 'Original Hook', body: 'Original body 1' },
          { id: 'slide-2', headline: 'Original Step 2', body: 'Original body 2' },
          {
            id: 'slide-3',
            headline: 'Original Stat',
            body: 'Original body 3',
            metricValue: '20',
            metricLabel: 'Max Slides',
          },
        ],
      })
    );

    const metricRes = await PATCH(
      new NextRequest('http://localhost:3000/api/drafts', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          postId: 'post-rev-1',
          action: 'revise',
          feedback: 'Update slide 3 stat from 8 to 20 max slides',
        }),
      })
    );
    expect(metricRes.status).toBe(200);
    expect(mockRenderSlideImageBuffer).toHaveBeenCalledTimes(1);
    expect(mockRenderSlideImageBuffer).toHaveBeenCalledWith(
      expect.objectContaining({
        slideNumber: 3,
        metricValue: '20',
        metricLabel: 'Max Slides',
      })
    );
  });
});
