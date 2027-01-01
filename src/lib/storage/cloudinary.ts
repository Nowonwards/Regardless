import crypto from 'crypto';
import path from 'path';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { decryptSecret, encryptSecret } from '@/lib/crypto';

export interface CloudinaryCredentials {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
  folder: string;
}

export interface CloudinaryUploadResult {
  secureUrl: string;
  publicId: string;
  resourceType: 'image' | 'video';
  format?: string;
  bytes?: number;
  width?: number;
  height?: number;
  duration?: number;
}

export interface MaskedCloudinaryStatus {
  connected: boolean;
  provider: 'cloudinary';
  cloudName: string | null;
  apiKeyMasked: string | null;
  hasSecret: boolean;
  folder: string;
  verifiedAt: string | null;
}

export type StorageAssetKind = 'slide' | 'image' | 'video' | 'reel' | 'poster';

export interface RecordStorageAssetInput {
  userId: string;
  postId?: string | null;
  kind: StorageAssetKind;
  resourceType: 'image' | 'video';
  provider?: string;
  publicId?: string | null;
  url: string;
  format?: string | null;
  bytes?: number | null;
  width?: number | null;
  height?: number | null;
  duration?: number | null;
  slideNumber?: number | null;
  label?: string | null;
}

function maskKey(key?: string | null): string | null {
  if (!key) return null;
  const trimmed = key.trim();
  if (trimmed.length <= 6) return '••••••';
  return `${trimmed.slice(0, 4)}••••${trimmed.slice(-4)}`;
}

function normalizeFolder(folder?: string | null): string {
  const cleaned = (folder || 'regardless').trim().replace(/^\/+|\/+$/g, '');
  return cleaned || 'regardless';
}

/**
 * Computes Cloudinary's required SHA-1 upload/destroy signature from signed parameters.
 */
export function signCloudinaryParams(
  params: Record<string, string | number | undefined | null>,
  apiSecret: string
): string {
  const entries = Object.entries(params)
    .filter(([, value]) => value !== undefined && value !== null && String(value) !== '')
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${value}`);

  const payload = `${entries.join('&')}${apiSecret.trim()}`;
  return crypto.createHash('sha1').update(payload).digest('hex');
}

/**
 * Verifies Cloudinary API credentials via the Admin Ping endpoint.
 */
export async function testCloudinaryConnection(input: {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
}): Promise<{ success: boolean; message: string }> {
  const cloudName = input.cloudName.trim();
  const apiKey = input.apiKey.trim();
  const apiSecret = input.apiSecret.trim();

  if (!cloudName || !apiKey || !apiSecret) {
    return {
      success: false,
      message: 'Cloud Name, API Key, and API Secret are all required.',
    };
  }

  try {
    const basicToken = Buffer.from(`${apiKey}:${apiSecret}`).toString('base64');
    const url = `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/ping`;
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Basic ${basicToken}`,
      },
      signal: AbortSignal.timeout(10000),
    });

    if (res.ok) {
      return {
        success: true,
        message: `Connected to Cloudinary cloud "${cloudName}".`,
      };
    }

    const errText = await res.text().catch(() => '');
    let detail = '';
    try {
      const parsed = JSON.parse(errText);
      detail = parsed?.error?.message || '';
    } catch {
      detail = errText.slice(0, 140);
    }

    return {
      success: false,
      message:
        detail ||
        `Cloudinary rejected credentials (HTTP ${res.status}). Check your Cloud Name, API Key, and API Secret.`,
    };
  } catch (err) {
    return {
      success: false,
      message: err instanceof Error ? err.message : 'Failed to reach Cloudinary API.',
    };
  }
}

/**
 * Uploads an in-memory buffer directly to Cloudinary's Upload API.
 */
export async function uploadBufferToCloudinary(
  creds: CloudinaryCredentials,
  options: {
    buffer: Buffer | Uint8Array;
    fileName: string;
    mimeType: string;
    resourceType: 'image' | 'video';
    subFolder?: string;
  }
): Promise<CloudinaryUploadResult> {
  const cloudName = creds.cloudName.trim();
  const apiKey = creds.apiKey.trim();
  const apiSecret = creds.apiSecret.trim();
  const baseFolder = normalizeFolder(creds.folder);
  const cleanSub = (options.subFolder || '').trim().replace(/^\/+|\/+$/g, '');
  const folder = cleanSub ? `${baseFolder}/${cleanSub}` : baseFolder;

  const rawStem = path.basename(options.fileName, path.extname(options.fileName));
  const safeStem = rawStem.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80) || `asset_${Date.now()}`;
  const timestamp = Math.floor(Date.now() / 1000);

  const signature = signCloudinaryParams(
    {
      folder,
      public_id: safeStem,
      timestamp,
    },
    apiSecret
  );

  const form = new FormData();
  const blob = new Blob([new Uint8Array(options.buffer)], { type: options.mimeType });
  form.append('file', blob, options.fileName);
  form.append('api_key', apiKey);
  form.append('timestamp', String(timestamp));
  form.append('folder', folder);
  form.append('public_id', safeStem);
  form.append('signature', signature);

  const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/${options.resourceType}/upload`;
  const res = await fetch(endpoint, {
    method: 'POST',
    body: form,
    signal: AbortSignal.timeout(60000),
  });

  if (!res.ok) {
    const errBody = await res.text().catch(() => '');
    let errMsg = `Cloudinary upload failed (HTTP ${res.status})`;
    try {
      const parsed = JSON.parse(errBody);
      if (parsed?.error?.message) errMsg = `Cloudinary upload failed: ${parsed.error.message}`;
    } catch {
      if (errBody) errMsg = `Cloudinary upload failed: ${errBody.slice(0, 160)}`;
    }
    throw new Error(errMsg);
  }

  const data = await res.json();
  if (!data?.secure_url || !data?.public_id) {
    throw new Error('Cloudinary upload response was missing secure_url or public_id.');
  }

  return {
    secureUrl: String(data.secure_url),
    publicId: String(data.public_id),
    resourceType: (data.resource_type === 'video' ? 'video' : 'image'),
    format: typeof data.format === 'string' ? data.format : undefined,
    bytes: typeof data.bytes === 'number' ? data.bytes : undefined,
    width: typeof data.width === 'number' ? data.width : undefined,
    height: typeof data.height === 'number' ? data.height : undefined,
    duration: typeof data.duration === 'number' ? data.duration : undefined,
  };
}

/**
 * Deletes an uploaded asset from Cloudinary by publicId and resource type.
 */
export async function deleteCloudinaryAsset(
  creds: CloudinaryCredentials,
  publicId: string,
  resourceType: 'image' | 'video' = 'image'
): Promise<boolean> {
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = signCloudinaryParams(
    {
      public_id: publicId,
      timestamp,
    },
    creds.apiSecret
  );

  const body = new URLSearchParams({
    public_id: publicId,
    api_key: creds.apiKey.trim(),
    timestamp: String(timestamp),
    signature,
  });

  const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(creds.cloudName.trim())}/${resourceType}/destroy`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
    signal: AbortSignal.timeout(15000),
  });

  if (!res.ok) return false;
  const data = await res.json().catch(() => ({}));
  return data?.result === 'ok' || data?.result === 'not found';
}

export interface RawUserStorageSettingRow {
  userId: string;
  provider: string;
  activeProvider?: string | null;
  fallbackEnabled?: boolean | null;
  cloudinaryCloudName: string | null;
  cloudinaryApiKey: string | null;
  cloudinaryApiSecret: string | null;
  cloudinaryFolder: string | null;
  connected: boolean;
  verifiedAt: Date | string | null;
  googleDriveConnected?: boolean | null;
  googleDriveEmail?: string | null;
  googleDriveClientId?: string | null;
  googleDriveClientSecret?: string | null;
  googleDriveRefreshToken?: string | null;
  googleDriveAccessToken?: string | null;
  googleDriveTokenExpiry?: Date | string | null;
  googleDriveFolderId?: string | null;
  googleDriveFolderName?: string | null;
  googleDriveVerifiedAt?: Date | string | null;
}

function hasUserStorageDelegate(): boolean {
  const client = prisma as any;
  return (
    typeof client?.userStorageSetting?.findUnique === 'function' &&
    typeof client?.userStorageSetting?.upsert === 'function'
  );
}

function hasStorageAssetCreateDelegate(): boolean {
  const client = prisma as any;
  return typeof client?.storageAsset?.create === 'function';
}

function hasStorageAssetUpdateManyDelegate(): boolean {
  const client = prisma as any;
  return typeof client?.storageAsset?.updateMany === 'function';
}

/**
 * Fetches UserStorageSetting for a user, seamlessly falling back to raw SQL
 * when Next.js dev mode holds a stale globalThis.prisma singleton without UserStorageSetting.
 */
export async function getRawUserStorageSetting(
  userId?: string | null
): Promise<RawUserStorageSettingRow | null> {
  if (!userId) return null;

  try {
    if (hasUserStorageDelegate()) {
      return (await prisma.userStorageSetting.findUnique({
        where: { userId },
      })) as RawUserStorageSettingRow | null;
    }

    const rows = await prisma.$queryRaw<RawUserStorageSettingRow[]>`
      SELECT
        "userId",
        "provider",
        "activeProvider",
        "fallbackEnabled",
        "cloudinaryCloudName",
        "cloudinaryApiKey",
        "cloudinaryApiSecret",
        "cloudinaryFolder",
        "connected",
        "verifiedAt",
        "googleDriveConnected",
        "googleDriveEmail",
        "googleDriveClientId",
        "googleDriveClientSecret",
        "googleDriveRefreshToken",
        "googleDriveAccessToken",
        "googleDriveTokenExpiry",
        "googleDriveFolderId",
        "googleDriveFolderName",
        "googleDriveVerifiedAt"
      FROM "UserStorageSetting"
      WHERE "userId" = ${userId}
      LIMIT 1
    `;
    return rows[0] || null;
  } catch (err) {
    console.warn('[Cloudinary] Failed to query UserStorageSetting:', err);
    return null;
  }
}

/**
 * Extracts validated Cloudinary credentials from a raw UserStorageSetting row.
 */
export function extractCloudinaryCredsFromRow(
  row?: RawUserStorageSettingRow | null
): CloudinaryCredentials | null {
  const apiSecret = decryptSecret(row?.cloudinaryApiSecret)?.trim();
  if (
    !row ||
    !row.connected ||
    !row.cloudinaryCloudName ||
    !row.cloudinaryApiKey ||
    !apiSecret
  ) {
    return null;
  }

  return {
    cloudName: row.cloudinaryCloudName.trim(),
    apiKey: row.cloudinaryApiKey.trim(),
    apiSecret,
    folder: normalizeFolder(row.cloudinaryFolder),
  };
}

/**
 * Fetches decrypted Cloudinary credentials for a user when connected.
 */
export async function getUserCloudinaryConfig(
  userId?: string | null
): Promise<CloudinaryCredentials | null> {
  if (!userId) return null;

  try {
    const row = await getRawUserStorageSetting(userId);
    return extractCloudinaryCredsFromRow(row);
  } catch (err) {
    console.warn('[Cloudinary] Failed to load user storage config:', err);
    return null;
  }
}

/**
 * Returns masked Cloudinary connection status suitable for client UI responses.
 */
export async function getMaskedCloudinaryStatus(
  userId: string
): Promise<MaskedCloudinaryStatus> {
  try {
    const row = await getRawUserStorageSetting(userId);
    if (!row) {
      return {
        connected: false,
        provider: 'cloudinary',
        cloudName: null,
        apiKeyMasked: null,
        hasSecret: false,
        folder: 'regardless',
        verifiedAt: null,
      };
    }

    const connected = Boolean(
      row.connected &&
        row.cloudinaryCloudName &&
        row.cloudinaryApiKey &&
        row.cloudinaryApiSecret
    );

    const verifiedDate =
      row.verifiedAt instanceof Date
        ? row.verifiedAt
        : row.verifiedAt
        ? new Date(row.verifiedAt)
        : null;

    return {
      connected,
      provider: 'cloudinary',
      cloudName: row.cloudinaryCloudName || null,
      apiKeyMasked: maskKey(row.cloudinaryApiKey),
      hasSecret: Boolean(row.cloudinaryApiSecret),
      folder: normalizeFolder(row.cloudinaryFolder),
      verifiedAt: verifiedDate && !isNaN(verifiedDate.getTime()) ? verifiedDate.toISOString() : null,
    };
  } catch (err) {
    console.warn('[Cloudinary] Failed to read masked storage status:', err);
    return {
      connected: false,
      provider: 'cloudinary',
      cloudName: null,
      apiKeyMasked: null,
      hasSecret: false,
      folder: 'regardless',
      verifiedAt: null,
    };
  }
}

/**
 * Saves a user's verified Cloudinary credentials and returns masked status.
 */
export async function saveUserCloudinaryConfig(
  userId: string,
  input: {
    cloudName: string;
    apiKey: string;
    apiSecret?: string;
    folder?: string;
  }
): Promise<MaskedCloudinaryStatus> {
  const existing = await getRawUserStorageSetting(userId);

  const cloudName = input.cloudName.trim();
  const apiKey = input.apiKey.trim();
  const apiSecret = (
    input.apiSecret ||
    decryptSecret(existing?.cloudinaryApiSecret) ||
    ''
  ).trim();
  const encryptedApiSecret = encryptSecret(apiSecret) || '';
  const folder = normalizeFolder(input.folder ?? existing?.cloudinaryFolder);

  if (!cloudName || !apiKey || !apiSecret) {
    throw new Error('Cloud Name, API Key, and API Secret are required.');
  }

  if (hasUserStorageDelegate()) {
    await prisma.userStorageSetting.upsert({
      where: { userId },
      create: {
        userId,
        provider: 'cloudinary',
        cloudinaryCloudName: cloudName,
        cloudinaryApiKey: apiKey,
        cloudinaryApiSecret: encryptedApiSecret,
        cloudinaryFolder: folder,
        connected: true,
        verifiedAt: new Date(),
      },
      update: {
        provider: 'cloudinary',
        cloudinaryCloudName: cloudName,
        cloudinaryApiKey: apiKey,
        cloudinaryApiSecret: encryptedApiSecret,
        cloudinaryFolder: folder,
        connected: true,
        verifiedAt: new Date(),
      },
    });
  } else {
    const id = crypto.randomUUID();
    await prisma.$executeRaw`
      INSERT INTO "UserStorageSetting" (
        "id",
        "userId",
        "provider",
        "cloudinaryCloudName",
        "cloudinaryApiKey",
        "cloudinaryApiSecret",
        "cloudinaryFolder",
        "connected",
        "verifiedAt",
        "createdAt",
        "updatedAt"
      ) VALUES (
        ${id},
        ${userId},
        'cloudinary',
        ${cloudName},
        ${apiKey},
        ${encryptedApiSecret},
        ${folder},
        true,
        NOW(),
        NOW(),
        NOW()
      )
      ON CONFLICT ("userId") DO UPDATE SET
        "provider" = 'cloudinary',
        "cloudinaryCloudName" = EXCLUDED."cloudinaryCloudName",
        "cloudinaryApiKey" = EXCLUDED."cloudinaryApiKey",
        "cloudinaryApiSecret" = EXCLUDED."cloudinaryApiSecret",
        "cloudinaryFolder" = EXCLUDED."cloudinaryFolder",
        "connected" = true,
        "verifiedAt" = NOW(),
        "updatedAt" = NOW()
    `;
  }

  return getMaskedCloudinaryStatus(userId);
}

/**
 * Disconnects and clears a user's stored Cloudinary credentials.
 */
export async function disconnectUserCloudinary(
  userId: string
): Promise<MaskedCloudinaryStatus> {
  if (hasUserStorageDelegate() && typeof (prisma as any)?.userStorageSetting?.update === 'function') {
    await prisma.userStorageSetting
      .update({
        where: { userId },
        data: {
          cloudinaryCloudName: null,
          cloudinaryApiKey: null,
          cloudinaryApiSecret: null,
          connected: false,
          verifiedAt: null,
        },
      })
      .catch(() => null);
  } else {
    await prisma.$executeRaw`
      UPDATE "UserStorageSetting"
      SET
        "cloudinaryCloudName" = NULL,
        "cloudinaryApiKey" = NULL,
        "cloudinaryApiSecret" = NULL,
        "connected" = false,
        "verifiedAt" = NULL,
        "updatedAt" = NOW()
      WHERE "userId" = ${userId}
    `.catch(() => null);
  }

  return getMaskedCloudinaryStatus(userId);
}

/**
 * Persists metadata for an uploaded slide, image, poster, or reel in StorageAsset.
 */
export async function recordStorageAsset(
  input: RecordStorageAssetInput
): Promise<{ id: string } | null> {
  try {
    if (hasStorageAssetCreateDelegate()) {
      const created = await prisma.storageAsset.create({
        data: {
          userId: input.userId,
          postId: input.postId || null,
          kind: input.kind,
          resourceType: input.resourceType,
          provider: input.provider || 'cloudinary',
          publicId: input.publicId || null,
          url: input.url,
          format: input.format || null,
          bytes: input.bytes ?? null,
          width: input.width ?? null,
          height: input.height ?? null,
          duration: input.duration ?? null,
          slideNumber: input.slideNumber ?? null,
          label: input.label || null,
        },
        select: { id: true },
      });
      return created;
    }

    const id = crypto.randomUUID();
    const provider = input.provider || 'cloudinary';
    await prisma.$executeRaw`
      INSERT INTO "StorageAsset" (
        "id",
        "userId",
        "postId",
        "kind",
        "resourceType",
        "provider",
        "publicId",
        "url",
        "format",
        "bytes",
        "width",
        "height",
        "duration",
        "slideNumber",
        "label",
        "createdAt"
      ) VALUES (
        ${id},
        ${input.userId},
        ${input.postId || null},
        ${input.kind},
        ${input.resourceType},
        ${provider},
        ${input.publicId || null},
        ${input.url},
        ${input.format || null},
        ${input.bytes ?? null},
        ${input.width ?? null},
        ${input.height ?? null},
        ${input.duration ?? null},
        ${input.slideNumber ?? null},
        ${input.label || null},
        NOW()
      )
    `;
    return { id };
  } catch (err) {
    console.warn('[StorageAsset] Failed to persist asset record:', err);
    return null;
  }
}

/**
 * Links uploaded StorageAsset rows matching slide URLs to a newly created Post.
 */
export async function linkStorageAssetsToPost(
  userId: string,
  postId: string,
  urls: string[]
): Promise<void> {
  const cleanUrls = urls.filter((u) => Boolean(u && u.trim()));
  if (cleanUrls.length === 0) return;

  try {
    if (hasStorageAssetUpdateManyDelegate()) {
      await prisma.storageAsset.updateMany({
        where: {
          userId,
          postId: null,
          url: { in: cleanUrls },
        },
        data: { postId },
      });
      return;
    }

    await prisma.$executeRaw`
      UPDATE "StorageAsset"
      SET "postId" = ${postId}
      WHERE "userId" = ${userId}
        AND "postId" IS NULL
        AND "url" IN (${Prisma.join(cleanUrls)})
    `;
  } catch (err) {
    console.warn('[StorageAsset] Failed to link storage assets to post:', err);
  }
}

/**
 * Returns true if the post format involves visual media (slides, images, pins, reels/videos).
 * Returns false only for plain text-only posts.
 */
export function isVisualPostFormat(format?: string | null): boolean {
  const normalized = (format || '').trim().toLowerCase();
  if (normalized === 'text') return false;
  return true;
}

/**
 * Returns a standardized API payload when cloud storage (Cloudinary or Google Drive)
 * is required before generating visual media.
 */
export function buildCloudinaryRequiredPayload() {
  return {
    error:
      'Connect Cloudinary or Google Drive before creating or generating slides, images, or reels. Text-only posts can still be created without cloud storage.',
    code: 'CLOUDINARY_REQUIRED',
    actionUrl: '/storage?setup=1',
    actionLabel: 'Connect Storage',
  };
}
