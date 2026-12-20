/** @jest-environment node */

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
  buildGoogleDrivePublicUrl,
  testGoogleDriveConnection,
  uploadBufferToGoogleDrive,
} from '@/lib/storage/google-drive';
import { saveAssetFile } from '@/lib/storage/local-storage';
import { hasConnectedCloudStorage } from '@/lib/storage/provider';

describe('Google Drive storage & overflow fallback', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('builds public thumbnail and download URLs for Drive images and videos', () => {
    expect(buildGoogleDrivePublicUrl('file_abc_123', 'image')).toBe(
      'https://drive.google.com/thumbnail?id=file_abc_123&sz=w2000'
    );
    expect(buildGoogleDrivePublicUrl('vid_xyz_789', 'video')).toBe(
      'https://drive.google.com/uc?export=download&id=vid_xyz_789'
    );
  });

  it('verifies Google Drive credentials and reports email + free storage quota', async () => {
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ access_token: 'ya29.test_token', expires_in: 3600 }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          user: { emailAddress: 'creator@gmail.com' },
          storageQuota: {
            limit: String(15 * 1024 * 1024 * 1024),
            usage: String(3 * 1024 * 1024 * 1024),
          },
        }),
      });
    global.fetch = fetchMock as any;

    const result = await testGoogleDriveConnection({
      clientId: 'client-id-123',
      clientSecret: 'client-secret-456',
      refreshToken: '1//refresh-token',
    });

    expect(result.success).toBe(true);
    expect(result.email).toBe('creator@gmail.com');
    expect(result.message).toContain('creator@gmail.com');
    expect(result.message).toContain('12.0 GB free');
    expect(result.quota?.freeBytes).toBe(12 * 1024 * 1024 * 1024);
  });

  it('uploads buffers to a Google Drive folder and grants public reader permissions', async () => {
    const fetchMock = jest
      .fn()
      // 1. Folder search returns empty
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ files: [] }),
      })
      // 2. Folder creation returns new folder ID
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ id: 'folder_regardless_1', name: 'Regardless' }),
      })
      // 3. Multipart upload returns created file metadata
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          id: 'drive_file_1',
          name: 'slide-1.png',
          size: '128',
          webViewLink: 'https://drive.google.com/file/d/drive_file_1/view',
        }),
      })
      // 4. Public reader permission call
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ id: 'anyoneWithLink' }),
      });
    global.fetch = fetchMock as any;

    const uploaded = await uploadBufferToGoogleDrive(
      {
        clientId: 'client-id',
        clientSecret: 'client-secret',
        refreshToken: 'refresh-tok',
        accessToken: 'cached-valid-access-token',
        tokenExpiry: new Date(Date.now() + 30 * 60 * 1000),
        folderName: 'Regardless',
      },
      {
        buffer: Buffer.from('fake-png-bytes'),
        fileName: 'slide-1.png',
        mimeType: 'image/png',
        resourceType: 'image',
      }
    );

    expect(uploaded.fileId).toBe('drive_file_1');
    expect(uploaded.url).toBe('https://drive.google.com/thumbnail?id=drive_file_1&sz=w2000');
    expect(uploaded.bytes).toBe(128);
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(String(fetchMock.mock.calls[2][0])).toContain(
      'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart'
    );
    expect(String(fetchMock.mock.calls[3][0])).toContain(
      'https://www.googleapis.com/drive/v3/files/drive_file_1/permissions'
    );
  });

  it('automatically falls back to Google Drive when Cloudinary is out of storage/quota', async () => {
    mockUserStorageFindUnique.mockResolvedValueOnce({
      userId: 'user-1',
      provider: 'cloudinary',
      activeProvider: 'cloudinary',
      fallbackEnabled: true,
      connected: true,
      cloudinaryCloudName: 'my-cloud',
      cloudinaryApiKey: 'key123456',
      cloudinaryApiSecret: 'secret123',
      cloudinaryFolder: 'regardless',
      googleDriveConnected: true,
      googleDriveClientId: 'gd-client-id',
      googleDriveClientSecret: 'gd-client-secret',
      googleDriveRefreshToken: 'gd-refresh',
      googleDriveAccessToken: 'gd-valid-token',
      googleDriveTokenExpiry: new Date(Date.now() + 30 * 60 * 1000),
      googleDriveFolderId: 'folder-existing-1',
      googleDriveFolderName: 'Regardless',
    });
    mockStorageAssetCreate.mockResolvedValueOnce({ id: 'asset-drive-fallback-1' });

    const fetchMock = jest
      .fn()
      // 1. Cloudinary returns 420 / quota exceeded error
      .mockResolvedValueOnce({
        ok: false,
        status: 420,
        text: async () => JSON.stringify({ error: { message: 'Storage quota exceeded' } }),
      })
      // 2. Fallback Google Drive multipart upload succeeds
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          id: 'drive_fallback_99',
          name: 'slide.png',
          size: '256',
        }),
      })
      // 3. Fallback Drive public permission succeeds
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ id: 'anyoneWithLink' }),
      });
    global.fetch = fetchMock as any;

    const stored = await saveAssetFile('uploads', 'slide.png', Buffer.from('img-bytes'), {
      userId: 'user-1',
      postId: 'post-42',
      kind: 'slide',
      slideNumber: 1,
      label: 'Overflow Slide',
    });

    expect(stored.provider).toBe('google_drive');
    expect(stored.fallbackUsed).toBe(true);
    expect(stored.publicId).toBe('drive_fallback_99');
    expect(stored.publicUrl).toBe(
      'https://drive.google.com/thumbnail?id=drive_fallback_99&sz=w2000'
    );
    expect(stored.assetId).toBe('asset-drive-fallback-1');
    expect(mockStorageAssetCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: 'user-1',
        postId: 'post-42',
        provider: 'google_drive',
        publicId: 'drive_fallback_99',
      }),
      select: { id: true },
    });
  });

  it('uploads directly to Google Drive first when activeProvider is google_drive', async () => {
    mockUserStorageFindUnique.mockResolvedValueOnce({
      userId: 'user-2',
      provider: 'google_drive',
      activeProvider: 'google_drive',
      fallbackEnabled: true,
      connected: true,
      cloudinaryCloudName: 'my-cloud',
      cloudinaryApiKey: 'key123456',
      cloudinaryApiSecret: 'secret123',
      cloudinaryFolder: 'regardless',
      googleDriveConnected: true,
      googleDriveClientId: 'gd-client-id',
      googleDriveClientSecret: 'gd-client-secret',
      googleDriveRefreshToken: 'gd-refresh',
      googleDriveAccessToken: 'gd-valid-token',
      googleDriveTokenExpiry: new Date(Date.now() + 30 * 60 * 1000),
      googleDriveFolderId: 'folder-existing-2',
      googleDriveFolderName: 'Regardless',
    });
    mockStorageAssetCreate.mockResolvedValueOnce({ id: 'asset-drive-primary-1' });

    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          id: 'drive_primary_77',
          name: 'reel.mp4',
          size: '4096',
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ id: 'anyoneWithLink' }),
      });
    global.fetch = fetchMock as any;

    const stored = await saveAssetFile('reels', 'reel.mp4', Buffer.from('mp4-bytes'), {
      userId: 'user-2',
      kind: 'reel',
    });

    expect(stored.provider).toBe('google_drive');
    expect(stored.fallbackUsed).toBe(false);
    expect(stored.publicUrl).toBe(
      'https://drive.google.com/uc?export=download&id=drive_primary_77'
    );
    expect(String(fetchMock.mock.calls[0][0])).toContain('googleapis.com/upload/drive/v3/files');
  });

  it('unlocks visual post gating via hasConnectedCloudStorage when only Google Drive is connected', async () => {
    const driveOnlyRow = {
      userId: 'user-3',
      connected: false,
      cloudinaryCloudName: null,
      cloudinaryApiKey: null,
      cloudinaryApiSecret: null,
      googleDriveConnected: true,
      googleDriveClientId: 'gd-id',
      googleDriveClientSecret: 'gd-secret',
      googleDriveRefreshToken: 'gd-refresh',
    };
    mockUserStorageFindUnique
      .mockResolvedValueOnce(driveOnlyRow)
      .mockResolvedValueOnce(driveOnlyRow);

    await expect(hasConnectedCloudStorage('user-3')).resolves.toBe(true);
  });

  it('uses Google Drive resumable upload for files larger than 4 MB', async () => {
    const bigBuffer = Buffer.alloc(4 * 1024 * 1024 + 1024, 1);
    const fetchMock = jest
      .fn()
      // 1. Initiate resumable session
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: {
          get: (key: string) =>
            key.toLowerCase() === 'location'
              ? 'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&upload_id=abc123'
              : null,
        },
      })
      // 2. PUT payload to session URL
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          id: 'drive_big_video_1',
          name: 'big-reel.mp4',
          size: String(bigBuffer.byteLength),
        }),
      })
      // 3. Public reader permission
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ id: 'anyoneWithLink' }),
      });
    global.fetch = fetchMock as any;

    const uploaded = await uploadBufferToGoogleDrive(
      {
        clientId: 'client-id',
        clientSecret: 'client-secret',
        refreshToken: 'refresh-tok',
        accessToken: 'cached-valid-access-token',
        tokenExpiry: new Date(Date.now() + 30 * 60 * 1000),
        folderId: 'existing-folder-id',
        folderName: 'Regardless',
      },
      {
        buffer: bigBuffer,
        fileName: 'big-reel.mp4',
        mimeType: 'video/mp4',
        resourceType: 'video',
      }
    );

    expect(uploaded.fileId).toBe('drive_big_video_1');
    expect(String(fetchMock.mock.calls[0][0])).toContain('uploadType=resumable');
    expect(fetchMock.mock.calls[1][1].method).toBe('PUT');
    expect(String(fetchMock.mock.calls[1][0])).toContain('upload_id=abc123');
  });
});
