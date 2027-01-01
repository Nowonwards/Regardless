/** @jest-environment node */
import { NextRequest } from 'next/server';

const mockGetAuthUser = jest.fn();
const mockGetUserCloudinaryConfig = jest.fn();
const mockGetResolvedAiCredentials = jest.fn();
const mockIdeaFindMany = jest.fn();
const mockIdeaCreate = jest.fn();
const mockIdeaUpdate = jest.fn();
const mockPostCreate = jest.fn();
const mockStorageAssetUpdateMany = jest.fn();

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

jest.mock('@/lib/composio', () => ({
  generateSlideImage: jest.fn(),
  generateReelWithGemini: jest.fn(),
  generateGeminiText: jest.fn(),
}));

jest.mock('@/lib/video/higgsfield', () => ({
  generateHiggsfieldSlideImage: jest.fn(),
  generateReelWithHiggsfield: jest.fn(),
}));

jest.mock('@/lib/drafts/pipeline', () => {
  const actual = jest.requireActual('@/lib/drafts/pipeline');
  return {
    ...actual,
    generateDraftTextStage: jest.fn().mockResolvedValue({
      slides: [{ id: 's1', type: 'text', headline: 'Headline', body: 'Body', order: 1 }],
      caption: 'Text caption',
      hashtags: ['#ai'],
      altTexts: ['Headline'],
      format: 'text',
    }),
    resolveCreativeDirectionStage: jest.fn(),
    generateSlideAssetsStage: jest.fn(async (d) => d),
  };
});

jest.mock('@/lib/prisma', () => ({
  prisma: {
    idea: {
      findMany: (...args: unknown[]) => mockIdeaFindMany(...args),
      create: (...args: unknown[]) => mockIdeaCreate(...args),
      update: (...args: unknown[]) => mockIdeaUpdate(...args),
    },
    post: {
      create: (...args: unknown[]) => mockPostCreate(...args),
    },
    storageAsset: {
      updateMany: (...args: unknown[]) => mockStorageAssetUpdateMany(...args),
    },
  },
}));

import { POST } from '@/app/api/drafts/route';

describe('Cloudinary visual-asset gating on POST /api/drafts', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetAuthUser.mockResolvedValue({ id: 'user-1', email: 'u@example.com' });
    mockIdeaFindMany.mockResolvedValue([]);
    mockGetResolvedAiCredentials.mockResolvedValue({
      geminiApiKey: null,
      ollamaApiKey: null,
      composioApiKey: null,
      routing: { reelProvider: 'local_motion', slideProvider: 'og_typography', textProvider: 'auto' },
    });
  });

  it('blocks carousel/slide/reel draft creation with CLOUDINARY_REQUIRED when Cloudinary is not connected', async () => {
    mockGetUserCloudinaryConfig.mockResolvedValueOnce(null);

    const req = new NextRequest('http://localhost:3000/api/drafts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ideas: [
          {
            title: 'AI Slides',
            platform: 'INSTAGRAM',
            suggestedFormat: 'carousel',
          },
        ],
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.code).toBe('CLOUDINARY_REQUIRED');
    expect(mockPostCreate).not.toHaveBeenCalled();
  });

  it('allows text-only draft creation even when Cloudinary is not connected', async () => {
    mockGetUserCloudinaryConfig.mockResolvedValueOnce(null);
    mockIdeaCreate.mockResolvedValueOnce({
      id: 'idea-txt-1',
      title: 'Text Only Insight',
      description: 'Short commentary',
      platform: 'LINKEDIN',
      content: { suggestedFormat: 'text' },
    });
    mockPostCreate.mockResolvedValueOnce({
      id: 'post-txt-1',
      title: 'Text Only Insight',
      versions: [],
    });

    const req = new NextRequest('http://localhost:3000/api/drafts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ideas: [
          {
            title: 'Text Only Insight',
            platform: 'LINKEDIN',
            suggestedFormat: 'text',
          },
        ],
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(mockPostCreate).toHaveBeenCalledTimes(1);
  });
});
