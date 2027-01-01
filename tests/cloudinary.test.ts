/** @jest-environment node */
import crypto from 'crypto';

const mockUserStorageFindUnique = jest.fn();
const mockUserStorageUpsert = jest.fn();
const mockUserStorageUpdate = jest.fn();
const mockStorageAssetCreate = jest.fn();
const mockQueryRaw = jest.fn();
const mockExecuteRaw = jest.fn();

jest.mock('@/lib/prisma', () => ({
  prisma: {
    userStorageSetting: {
      findUnique: (...args: unknown[]) => mockUserStorageFindUnique(...args),
      upsert: (...args: unknown[]) => mockUserStorageUpsert(...args),
      update: (...args: unknown[]) => mockUserStorageUpdate(...args),
    },
    storageAsset: {
      create: (...args: unknown[]) => mockStorageAssetCreate(...args),
    },
    $queryRaw: (...args: unknown[]) => mockQueryRaw(...args),
    $executeRaw: (...args: unknown[]) => mockExecuteRaw(...args),
  },
}));

import {
  getMaskedCloudinaryStatus,
  isVisualPostFormat,
  saveUserCloudinaryConfig,
  signCloudinaryParams,
  testCloudinaryConnection,
  uploadBufferToCloudinary,
} from '@/lib/storage/cloudinary';
import { saveAssetFile } from '@/lib/storage/local-storage';

describe('Cloudinary storage integration', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('distinguishes text-only posts from visual slide/image/reel posts', () => {
    expect(isVisualPostFormat('text')).toBe(false);
    expect(isVisualPostFormat('TEXT')).toBe(false);
    expect(isVisualPostFormat('carousel')).toBe(true);
    expect(isVisualPostFormat('single-image')).toBe(true);
    expect(isVisualPostFormat('video')).toBe(true);
    expect(isVisualPostFormat('pin')).toBe(true);
  });

  it('computes SHA-1 Cloudinary signatures sorted alphabetically by key', () => {
    const sig = signCloudinaryParams(
      { timestamp: 1700000000, folder: 'regardless/uploads', public_id: 'slide_1' },
      'my_api_secret'
    );
    const expected = crypto
      .createHash('sha1')
      .update('folder=regardless/uploads&public_id=slide_1&timestamp=1700000000my_api_secret')
      .digest('hex');
    expect(sig).toBe(expected);
  });

  it('verifies Cloudinary credentials against the ping endpoint', async () => {
    const fetchMock = jest.fn().mockResolvedValueOnce({ ok: true, status: 200 });
    global.fetch = fetchMock as any;

    const result = await testCloudinaryConnection({
      cloudName: 'demo-cloud',
      apiKey: '123456',
      apiSecret: 'secret789',
    });

    expect(result.success).toBe(true);
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.cloudinary.com/v1_1/demo-cloud/ping',
      expect.objectContaining({
        method: 'GET',
        headers: expect.objectContaining({
          Authorization: expect.stringMatching(/^Basic /),
        }),
      })
    );
  });

  it('uploads buffers to Cloudinary and records StorageAsset when user has connected credentials', async () => {
    mockUserStorageFindUnique.mockResolvedValueOnce({
      userId: 'user-1',
      connected: true,
      cloudinaryCloudName: 'my-cloud',
      cloudinaryApiKey: 'key12345678',
      cloudinaryApiSecret: 'secret123',
      cloudinaryFolder: 'regardless',
    });
    mockStorageAssetCreate.mockResolvedValueOnce({ id: 'asset-row-1' });

    const fetchMock = jest.fn().mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        secure_url: 'https://res.cloudinary.com/my-cloud/image/upload/v1/regardless/uploads/slide.png',
        public_id: 'regardless/uploads/slide',
        resource_type: 'image',
        format: 'png',
        bytes: 42,
        width: 1080,
        height: 1350,
      }),
    });
    global.fetch = fetchMock as any;

    const stored = await saveAssetFile('uploads', 'slide.png', Buffer.from('hello'), {
      userId: 'user-1',
      postId: 'post-9',
      kind: 'slide',
      slideNumber: 1,
      label: 'Cover Slide',
    });

    expect(stored.provider).toBe('cloudinary');
    expect(stored.publicUrl).toBe(
      'https://res.cloudinary.com/my-cloud/image/upload/v1/regardless/uploads/slide.png'
    );
    expect(stored.assetId).toBe('asset-row-1');
    expect(mockStorageAssetCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: 'user-1',
        postId: 'post-9',
        kind: 'slide',
        resourceType: 'image',
        slideNumber: 1,
        label: 'Cover Slide',
        publicId: 'regardless/uploads/slide',
      }),
      select: { id: true },
    });
  });

  it('falls back to raw SQL when prisma.userStorageSetting delegate is missing on stale singleton', async () => {
    const { prisma } = await import('@/lib/prisma');
    const savedDelegate = (prisma as any).userStorageSetting;
    delete (prisma as any).userStorageSetting;

    mockQueryRaw
      .mockResolvedValueOnce([]) // existing check in saveUserCloudinaryConfig
      .mockResolvedValueOnce([
        {
          userId: 'user-stale-1',
          provider: 'cloudinary',
          cloudinaryCloudName: 'stale-cloud',
          cloudinaryApiKey: 'key98765432',
          cloudinaryApiSecret: 'secret_abc',
          cloudinaryFolder: 'regardless',
          connected: true,
          verifiedAt: new Date('2026-11-23T00:00:00Z'),
        },
      ]);
    mockExecuteRaw.mockResolvedValueOnce(1);

    try {
      const saved = await saveUserCloudinaryConfig('user-stale-1', {
        cloudName: 'stale-cloud',
        apiKey: 'key98765432',
        apiSecret: 'secret_abc',
        folder: 'regardless',
      });

      expect(mockExecuteRaw).toHaveBeenCalledTimes(1);
      expect(saved.connected).toBe(true);
      expect(saved.cloudName).toBe('stale-cloud');
      expect(saved.apiKeyMasked).toBe('key9••••5432');

      mockQueryRaw.mockResolvedValueOnce([
        {
          userId: 'user-stale-1',
          provider: 'cloudinary',
          cloudinaryCloudName: 'stale-cloud',
          cloudinaryApiKey: 'key98765432',
          cloudinaryApiSecret: 'secret_abc',
          cloudinaryFolder: 'regardless',
          connected: true,
          verifiedAt: '2026-11-23T00:00:00.000Z',
        },
      ]);

      const masked = await getMaskedCloudinaryStatus('user-stale-1');
      expect(masked.connected).toBe(true);
      expect(masked.cloudName).toBe('stale-cloud');
    } finally {
      (prisma as any).userStorageSetting = savedDelegate;
    }
  });

  it('throws clear error when Cloudinary upload API fails', async () => {
    global.fetch = jest.fn().mockResolvedValueOnce({
      ok: false,
      status: 401,
      text: async () => JSON.stringify({ error: { message: 'Invalid Signature' } }),
    }) as any;

    await expect(
      uploadBufferToCloudinary(
        {
          cloudName: 'my-cloud',
          apiKey: 'key',
          apiSecret: 'wrong',
          folder: 'regardless',
        },
        {
          buffer: Buffer.from('abc'),
          fileName: 'slide.png',
          mimeType: 'image/png',
          resourceType: 'image',
        }
      )
    ).rejects.toThrow('Invalid Signature');
  });
});
