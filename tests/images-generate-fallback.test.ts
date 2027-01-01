/** @jest-environment node */
import { NextRequest } from 'next/server';

const mockGetAuthUser = jest.fn();
const mockGetUserCloudinaryConfig = jest.fn();
const mockGetResolvedAiCredentials = jest.fn();
const mockGenerateDirectGeminiImage = jest.fn();
const mockRenderSlideImageBuffer = jest.fn();
const mockSaveAssetFile = jest.fn();
const mockPostFindUnique = jest.fn();
const mockPostUpdate = jest.fn();

jest.mock('@/lib/auth', () => ({
  getAuthUser: (...args: unknown[]) => mockGetAuthUser(...args),
}));

jest.mock('@/lib/storage/cloudinary', () => {
  const actual = jest.requireActual('@/lib/storage/cloudinary');
  return {
    ...actual,
    getUserCloudinaryConfig: (...args: unknown[]) => mockGetUserCloudinaryConfig(...args),
  };
});

jest.mock('@/lib/ai-config', () => ({
  getResolvedAiCredentials: (...args: unknown[]) => mockGetResolvedAiCredentials(...args),
}));

jest.mock('@/lib/gemini', () => ({
  generateDirectGeminiImage: (...args: unknown[]) => mockGenerateDirectGeminiImage(...args),
}));

jest.mock('@/lib/composio', () => ({
  generateSlideImage: jest.fn(),
}));

jest.mock('@/lib/video/higgsfield', () => ({
  generateHiggsfieldSlideImage: jest.fn(),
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

jest.mock('@/lib/prisma', () => ({
  prisma: {
    post: {
      findUnique: (...args: unknown[]) => mockPostFindUnique(...args),
      update: (...args: unknown[]) => mockPostUpdate(...args),
    },
  },
}));

import { POST } from '@/app/api/images/generate/route';
import { getPlatformSlideAspectRatio } from '@/lib/creative-direction';

describe('POST /api/images/generate all-slides Cloudinary fallback', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetAuthUser.mockResolvedValue({ id: 'user-1', email: 'u@example.com' });
    mockGetUserCloudinaryConfig.mockResolvedValue({
      cloudName: 'demo-cloud',
      apiKey: 'key123',
      apiSecret: 'secret123',
      folder: 'regardless',
    });
    mockGetResolvedAiCredentials.mockResolvedValue({
      geminiApiKey: 'AIzaTestKey',
      geminiImageModel: 'gemini-3.1-flash-lite-image',
      ollamaApiKey: null,
      higgsfieldKey: null,
      composioApiKey: null,
      routing: {
        reelProvider: 'local_motion',
        slideProvider: 'gemini',
        textProvider: 'gemini',
      },
    });
    mockRenderSlideImageBuffer.mockResolvedValue(Buffer.from('png-bytes'));
    let counter = 0;
    mockSaveAssetFile.mockImplementation(async (_bucket, _name, _buf, opts) => {
      counter += 1;
      return {
        publicUrl: `https://res.cloudinary.com/demo-cloud/image/upload/v1/slide-${opts?.slideNumber || counter}.png`,
        localFilePath: '',
        absolutePath: '',
        provider: 'cloudinary',
      };
    });
  });

  it('uploads all 4 carousel slides to Cloudinary via template fallback when AI image model fails', async () => {
    mockGenerateDirectGeminiImage.mockRejectedValue(
      new Error('Model "gemini-3.1-flash-lite-image" is unavailable on the Free Tier (quota limit: 0).')
    );

    mockPostFindUnique.mockResolvedValueOnce({
      id: 'post-4-slides',
      userId: 'user-1',
      title: 'Gemini 4: The Next Evolution',
      currentVersion: 1,
      idea: { title: 'Gemini 4: The Next Evolution' },
      content: {
        format: 'carousel',
        caption: 'Breakdown',
        hashtags: ['#ai'],
        altTexts: ['S1', 'S2', 'S3', 'S4'],
        slides: [
          { id: 'slide-1', headline: 'Slide 1', body: 'Body 1', imageUrl: '/api/og/slide?headline=Slide+1', order: 1 },
          { id: 'slide-2', headline: 'Slide 2', body: 'Body 2', imageUrl: '/api/og/slide?headline=Slide+2', order: 2 },
          { id: 'slide-3', headline: 'Slide 3', body: 'Body 3', imageUrl: '/api/og/slide?headline=Slide+3', order: 3 },
          { id: 'slide-4', headline: 'Slide 4', body: 'Body 4', imageUrl: '/api/og/slide?headline=Slide+4', order: 4 },
        ],
      },
    });

    mockPostUpdate.mockImplementationOnce(async ({ data }) => ({
      id: 'post-4-slides',
      userId: 'user-1',
      title: 'Gemini 4: The Next Evolution',
      currentVersion: data.currentVersion,
      content: data.content,
      idea: { title: 'Gemini 4: The Next Evolution' },
      versions: [],
    }));

    const req = new NextRequest('http://localhost:3000/api/images/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        postId: 'post-4-slides',
        generateAll: true,
        mode: 'ai',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);

    const data = await res.json();
    expect(data.success).toBe(true);
    expect(mockSaveAssetFile).toHaveBeenCalledTimes(4);

    const savedSlides = data.post.content.slides;
    expect(savedSlides).toHaveLength(4);
    for (let i = 0; i < 4; i++) {
      expect(savedSlides[i].imageUrl).toContain('https://res.cloudinary.com/demo-cloud/');
      expect(mockSaveAssetFile).toHaveBeenCalledWith(
        'uploads',
        expect.any(String),
        expect.any(Buffer),
        expect.objectContaining({
          userId: 'user-1',
          postId: 'post-4-slides',
          kind: 'slide',
          slideNumber: i + 1,
        })
      );
    }
  });

  it('preserves existing valid slide image on transient single-slide AI failure and maps platform aspect ratios', async () => {
    expect(getPlatformSlideAspectRatio('PINTEREST', 'pin')).toBe('2:3');
    expect(getPlatformSlideAspectRatio('LINKEDIN', 'single-image')).toBe('16:9');
    expect(getPlatformSlideAspectRatio('INSTAGRAM', 'carousel')).toBe('4:5');
    expect(getPlatformSlideAspectRatio('INSTAGRAM', 'video')).toBe('9:16');

    const existingUrl = 'https://res.cloudinary.com/demo-cloud/image/upload/v1/existing-good.png';
    mockGenerateDirectGeminiImage.mockRejectedValueOnce(
      new Error('Model "gemini-3.1-flash-lite-image" is unavailable on the Free Tier (quota limit: 0).')
    );

    mockPostFindUnique.mockResolvedValueOnce({
      id: 'post-single',
      userId: 'user-1',
      platform: 'INSTAGRAM',
      title: 'Existing Good Slide',
      currentVersion: 2,
      idea: { title: 'Existing Good Slide' },
      content: {
        format: 'carousel',
        caption: 'Caption',
        hashtags: ['#ai'],
        altTexts: ['S1'],
        slides: [{ id: 'slide-1', headline: 'Slide 1', body: 'Body 1', imageUrl: existingUrl, order: 1 }],
      },
    });

    mockPostUpdate.mockImplementationOnce(async ({ data }) => ({
      id: 'post-single',
      userId: 'user-1',
      title: 'Existing Good Slide',
      currentVersion: data.currentVersion,
      content: data.content,
      idea: { title: 'Existing Good Slide' },
      versions: [],
    }));

    const req = new NextRequest('http://localhost:3000/api/images/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        postId: 'post-single',
        slideId: 'slide-1',
        mode: 'ai',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.imageUrl).toBe(existingUrl);
    expect(data.post.content.slides[0].imageUrl).toBe(existingUrl);
    expect(data.post.content.assetStatus.slides['slide-1'].status).toBe('failed');
    expect(mockSaveAssetFile).not.toHaveBeenCalled();
  });

  it('re-renders all 4 slides including stale Cloudinary og-slide-*.png when creativeDirection changes to light', async () => {
    mockGenerateDirectGeminiImage.mockRejectedValue(
      new Error('Model "gemini-3.1-flash-lite-image" is unavailable on the Free Tier (quota limit: 0).')
    );

    mockPostFindUnique.mockResolvedValueOnce({
      id: 'cmws7o74n001f10nxdd7tzzo4',
      userId: 'user-1',
      platform: 'INSTAGRAM',
      title: 'Gemini 4: The Next Evolution',
      currentVersion: 3,
      idea: { title: 'Gemini 4: The Next Evolution' },
      content: {
        format: 'carousel',
        caption: 'Breakdown',
        hashtags: ['#ai'],
        altTexts: ['S1', 'S2', 'S3', 'S4'],
        creativeDirection: {
          theme: 'dark',
          visualMode: 'ai_illustration',
          palette: {
            background: '#12141C',
            surface: '#1B1E2B',
            primaryText: '#F5F4FA',
            secondaryText: '#9C98AE',
            accent: '#8B7FE8',
          },
          typography: { headingFont: 'Inter', bodyFont: 'Inter', style: 'technical' },
          tone: 'technical',
        },
        slides: [
          { id: 'slide-1', headline: 'Slide 1', body: 'Body 1', imageUrl: '/api/og/slide?headline=Slide+1', order: 1 },
          { id: 'slide-2', headline: 'Slide 2', body: 'Body 2', imageUrl: '/api/og/slide?headline=Slide+2', order: 2 },
          { id: 'slide-3', headline: 'Slide 3', body: 'Body 3', imageUrl: '/api/og/slide?headline=Slide+3', order: 3 },
          {
            id: 'slide-4',
            headline: 'Slide 4',
            body: 'Body 4',
            imageUrl: 'https://res.cloudinary.com/demo-cloud/image/upload/v1795375033/regardless/uploads/og-slide-1795375032003-4.png',
            order: 4,
          },
        ],
      },
    });

    mockPostUpdate.mockImplementationOnce(async ({ data }) => ({
      id: 'cmws7o74n001f10nxdd7tzzo4',
      userId: 'user-1',
      title: 'Gemini 4: The Next Evolution',
      currentVersion: data.currentVersion,
      content: data.content,
      idea: { title: 'Gemini 4: The Next Evolution' },
      versions: [],
    }));

    const req = new NextRequest('http://localhost:3000/api/images/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        postId: 'cmws7o74n001f10nxdd7tzzo4',
        generateAll: true,
        mode: 'ai',
        creativeDirection: {
          theme: 'light',
          visualMode: 'ai_illustration',
          userOverrides: 'light theme',
        },
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(mockRenderSlideImageBuffer).toHaveBeenCalledTimes(4);
    expect(mockSaveAssetFile).toHaveBeenCalledTimes(4);
    for (let i = 0; i < 4; i++) {
      expect(mockRenderSlideImageBuffer).toHaveBeenCalledWith(
        expect.objectContaining({
          slideNumber: i + 1,
          direction: expect.objectContaining({ theme: 'light' }),
        })
      );
      expect(data.post.content.slides[i].imageUrl).toContain(`slide-${i + 1}.png`);
    }
  });
});
