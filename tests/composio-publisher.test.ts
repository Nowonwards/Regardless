/** @jest-environment node */
import sharp from 'sharp';

const mockSessionExecute = jest.fn();
const mockFilesUpload = jest.fn();
const mockCreateSession = jest.fn();

jest.mock('@composio/core', () => ({
  Composio: jest.fn().mockImplementation(() => ({
    create: mockCreateSession,
    files: {
      upload: mockFilesUpload,
    },
    connectedAccounts: {
      list: jest.fn(),
      delete: jest.fn(),
    },
  })),
}));

jest.mock('@/lib/prisma', () => ({
  prisma: {
    userAiSetting: {
      findUnique: jest.fn(),
    },
  },
}));

import { generateSlideImage, generateVeoVideo, publishToPlatform } from '@/lib/composio';
import { InstagramPublisher } from '@/lib/publisher';

describe('Composio publisher & platform formatting', () => {
  let tinyPngDataUrl: string;

  beforeAll(async () => {
    const pngBuf = await sharp({
      create: {
        width: 4,
        height: 4,
        channels: 3,
        background: { r: 18, g: 20, b: 28 },
      },
    })
      .png()
      .toBuffer();
    tinyPngDataUrl = `data:image/png;base64,${pngBuf.toString('base64')}`;
  });

  beforeEach(() => {
    jest.clearAllMocks();
    mockCreateSession.mockResolvedValue({
      execute: mockSessionExecute,
    });
    mockFilesUpload.mockResolvedValue({
      name: 'uploaded.bin',
      mimetype: 'application/octet-stream',
      s3key: 's3://composio/uploaded.bin',
    });
  });

  it('publishes Pinterest pins using PINTEREST_LIST_BOARDS and PINTEREST_CREATE_PIN with board_id and image_base64', async () => {
    mockSessionExecute
      .mockResolvedValueOnce({
        data: { items: [{ id: 'board-123', name: 'Tech Insights' }] },
      })
      .mockResolvedValueOnce({
        data: { id: 'pin-456' },
      });

    const result = await publishToPlatform('user-1', 'PINTEREST', {
      caption: 'AI Latency Deep Dive',
      mediaUrls: [tinyPngDataUrl],
      mediaType: 'image',
      hashtags: ['ai', 'engineering'],
      altText: 'Latency chart',
    });

    expect(mockSessionExecute).toHaveBeenNthCalledWith(1, 'PINTEREST_LIST_BOARDS', {});
    expect(mockSessionExecute).toHaveBeenNthCalledWith(
      2,
      'PINTEREST_CREATE_PIN',
      expect.objectContaining({
        board_id: 'board-123',
        title: 'AI Latency Deep Dive',
        alt_text: 'Latency chart',
        media_source: expect.objectContaining({
          source_type: 'image_base64',
          content_type: 'image/jpeg',
          data: expect.any(String),
        }),
      })
    );
    expect(result).toEqual({
      postId: 'pin-456',
      url: 'https://www.pinterest.com/pin/pin-456/',
    });
  });

  it('publishes Instagram Reels using REELS media_type and video_file without sharp JPEG conversion', async () => {
    const originalFetch = global.fetch;
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      arrayBuffer: async () => Uint8Array.from([0, 0, 0, 24, 102, 116, 121, 112]).buffer,
    }) as any;

    mockSessionExecute
      .mockResolvedValueOnce({ data: { id: 'container-789' } })
      .mockResolvedValueOnce({ data: { id: 'media-999', permalink: 'https://instagram.com/reel/abc' } });

    try {
      const result = await publishToPlatform('user-1', 'INSTAGRAM', {
        caption: 'New Reel',
        mediaUrls: ['https://cdn.example.com/reel.mp4'],
        mediaType: 'video',
        hashtags: ['reels'],
      });

      expect(mockFilesUpload).toHaveBeenCalledWith(
        expect.objectContaining({
          toolSlug: 'INSTAGRAM_POST_IG_USER_MEDIA',
          toolkitSlug: 'instagram',
        })
      );
      expect(mockSessionExecute).toHaveBeenNthCalledWith(
        1,
        'INSTAGRAM_POST_IG_USER_MEDIA',
        expect.objectContaining({
          ig_user_id: 'me',
          media_type: 'REELS',
          video_file: expect.objectContaining({ mimetype: 'video/mp4' }),
        })
      );
      expect(mockSessionExecute).toHaveBeenNthCalledWith(
        2,
        'INSTAGRAM_POST_IG_USER_MEDIA_PUBLISH',
        expect.objectContaining({
          ig_user_id: 'me',
          creation_id: 'container-789',
        })
      );
      expect(result).toEqual({
        postId: 'media-999',
        url: 'https://instagram.com/reel/abc',
      });
    } finally {
      global.fetch = originalFetch;
    }
  });

  it('publishes single-image Instagram posts without media_type and uploads with INSTAGRAM_POST_IG_USER_MEDIA', async () => {
    mockSessionExecute
      .mockResolvedValueOnce({ data: { id: 'img-container-1' } })
      .mockResolvedValueOnce({ data: { id: 'img-media-2', permalink: 'https://instagram.com/p/xyz' } });

    const result = await publishToPlatform('user-1', 'INSTAGRAM', {
      caption: 'Meet Gemini 4 Neon',
      mediaUrls: [tinyPngDataUrl],
      mediaType: 'image',
      hashtags: ['GeminiNeon'],
    });

    expect(mockFilesUpload).toHaveBeenCalledWith(
      expect.objectContaining({
        toolSlug: 'INSTAGRAM_POST_IG_USER_MEDIA',
        toolkitSlug: 'instagram',
      })
    );
    expect(mockSessionExecute).toHaveBeenNthCalledWith(
      1,
      'INSTAGRAM_POST_IG_USER_MEDIA',
      expect.objectContaining({
        ig_user_id: 'me',
        image_file: expect.objectContaining({ mimetype: 'image/jpeg' }),
      })
    );
    const firstCallPayload = mockSessionExecute.mock.calls[0][1];
    expect(firstCallPayload).not.toHaveProperty('media_type');
    expect(mockSessionExecute).toHaveBeenNthCalledWith(
      2,
      'INSTAGRAM_POST_IG_USER_MEDIA_PUBLISH',
      expect.objectContaining({
        ig_user_id: 'me',
        creation_id: 'img-container-1',
      })
    );
    expect(result).toEqual({
      postId: 'img-media-2',
      url: 'https://instagram.com/p/xyz',
    });
  });

  it('publishes LinkedIn video posts using LINKEDIN_CREATE_VIDEO_POST', async () => {
    const originalFetch = global.fetch;
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      arrayBuffer: async () => Uint8Array.from([0, 0, 0, 24, 102, 116, 121, 112]).buffer,
    }) as any;

    mockSessionExecute
      .mockResolvedValueOnce({ data: { id: 'person-42' } })
      .mockResolvedValueOnce({ data: { id: 'urn:li:share:111' } });

    try {
      const result = await publishToPlatform('user-1', 'LINKEDIN', {
        caption: 'LinkedIn video post',
        mediaUrls: ['https://cdn.example.com/reel.mp4'],
        mediaType: 'video',
      });

      expect(mockSessionExecute).toHaveBeenNthCalledWith(1, 'LINKEDIN_GET_MY_INFO', {});
      expect(mockSessionExecute).toHaveBeenNthCalledWith(
        2,
        'LINKEDIN_CREATE_VIDEO_POST',
        expect.objectContaining({
          author: 'urn:li:person:person-42',
          commentary: 'LinkedIn video post',
          video: expect.objectContaining({ mimetype: 'video/mp4' }),
        })
      );
      expect(result.postId).toBe('urn:li:share:111');
    } finally {
      global.fetch = originalFetch;
    }
  });

  it('routes reel.videoUrl in BasePublisher.formatContentForPlatform when format is video', async () => {
    const publisher = new InstagramPublisher();
    const formatted = (publisher as any).formatContentForPlatform({
      caption: 'Reel caption',
      hashtags: ['tech'],
      format: 'video',
      slides: [{ id: '1', order: 1, headline: 'Cover' }],
      reel: {
        durationSeconds: 30,
        videoUrl: '/reels/reel-123.mp4',
      },
    });

    expect(formatted.mediaType).toBe('video');
    expect(formatted.mediaUrls).toHaveLength(1);
    expect(formatted.mediaUrls[0]).toMatch(/\/reels\/reel-123\.mp4$/);
  });

  it('polls GEMINI_WAIT_FOR_VIDEO across pending responses using only operation_name', async () => {
    mockSessionExecute
      .mockResolvedValueOnce({ data: { operation_name: 'op_omni_99' } })
      .mockResolvedValueOnce({ data: { pending: true, operation_name: 'op_omni_99' } })
      .mockResolvedValueOnce({
        data: { video_file: { s3url: 'https://s3.example.com/omni-video.mp4' } },
      });

    const url = await generateVeoVideo(
      'A sleek launch clip'.padEnd(1100, '!'),
      5,
      '9:16',
      'user-1',
      'ck_test_key',
      { resolution: '720p', maxPollAttempts: 3 }
    );

    expect(url).toBe('https://s3.example.com/omni-video.mp4');
    expect(mockSessionExecute).toHaveBeenNthCalledWith(
      1,
      'GEMINI_GENERATE_VIDEOS',
      expect.objectContaining({
        duration_seconds: 5,
        aspect_ratio: '9:16',
        resolution: '720p',
      })
    );
    const firstArgs = mockSessionExecute.mock.calls[0][1];
    expect(firstArgs.prompt.length).toBeLessThanOrEqual(980);
    expect(mockSessionExecute).toHaveBeenNthCalledWith(2, 'GEMINI_WAIT_FOR_VIDEO', {
      operation_name: 'op_omni_99',
    });
    expect(mockSessionExecute).toHaveBeenNthCalledWith(3, 'GEMINI_WAIT_FOR_VIDEO', {
      operation_name: 'op_omni_99',
    });
  });

  it('uses gemini-nano-banana-2.1 and retries 1:1 when Instant rejects non-square aspect ratio', async () => {
    mockSessionExecute
      .mockResolvedValueOnce({ error: 'Instant connections accept only aspect_ratio 1:1' })
      .mockResolvedValueOnce({ data: { image: { s3url: 'https://s3.example.com/slide.png' } } });

    const imgUrl = await generateSlideImage('Minimalist studio visual', 'user-1', '4:5', 'ck_test');

    expect(imgUrl).toBe('https://s3.example.com/slide.png');
    expect(mockSessionExecute).toHaveBeenNthCalledWith(
      1,
      'GEMINI_GENERATE_IMAGE',
      expect.objectContaining({ model: 'gemini-nano-banana-2.1', aspect_ratio: '4:5' })
    );
    expect(mockSessionExecute).toHaveBeenNthCalledWith(
      2,
      'GEMINI_GENERATE_IMAGE',
      expect.objectContaining({ model: 'gemini-nano-banana-2.1', aspect_ratio: '1:1' })
    );
  });
});
