import fs from 'fs';
import path from 'path';
import {
  recordStorageAsset,
  StorageAssetKind,
  uploadBufferToCloudinary,
} from './cloudinary';
import { uploadBufferToGoogleDrive } from './google-drive';
import { resolveUserUploadPlan, StorageProviderId } from './provider';

export type StorageBucket = 'reels' | 'uploads';

export interface AssetStorageOptions {
  userId?: string;
  postId?: string;
  kind?: StorageAssetKind;
  slideNumber?: number;
  label?: string;
  mimeType?: string;
  subFolder?: string;
}

export interface StoredAsset {
  publicUrl: string;
  localFilePath: string;
  absolutePath: string;
  provider?: StorageProviderId | 'local';
  fallbackUsed?: boolean;
  publicId?: string;
  assetId?: string;
}

function getBucketDir(bucket: StorageBucket): string {
  return path.join(process.cwd(), 'public', bucket);
}

function ensureBucketDir(bucket: StorageBucket): string {
  const dir = getBucketDir(bucket);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

function inferMimeType(
  fileName: string,
  bucket: StorageBucket,
  explicitMime?: string
): string {
  if (explicitMime) return explicitMime;
  const ext = path.extname(fileName).toLowerCase();
  if (ext === '.mp4') return 'video/mp4';
  if (ext === '.mov') return 'video/quicktime';
  if (ext === '.webm') return 'video/webm';
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.png') return 'image/png';
  return bucket === 'reels' ? 'video/mp4' : 'image/png';
}

function inferResourceType(bucket: StorageBucket, mimeType: string): 'image' | 'video' {
  if (mimeType.startsWith('image/')) return 'image';
  if (mimeType.startsWith('video/')) return 'video';
  return bucket === 'reels' ? 'video' : 'image';
}

/**
 * Saves a binary buffer to the user's primary cloud storage (Cloudinary or Google Drive)
 * with automatic overflow fallback to the secondary connected provider on failure/quota limit,
 * or falls back to local disk when no cloud provider is configured.
 */
export async function saveAssetFile(
  bucket: StorageBucket,
  fileName: string,
  data: Buffer | Uint8Array,
  options?: AssetStorageOptions
): Promise<StoredAsset> {
  const safeName = path.basename(fileName);
  const mimeType = inferMimeType(safeName, bucket, options?.mimeType);
  const resourceType = inferResourceType(bucket, mimeType);

  if (options?.userId) {
    const plan = await resolveUserUploadPlan(options.userId);
    if (plan.providers.length > 0) {
      let lastError: unknown = null;

      for (let idx = 0; idx < plan.providers.length; idx += 1) {
        const provider = plan.providers[idx];
        try {
          if (provider === 'cloudinary' && plan.cloudinaryCreds) {
            const uploaded = await uploadBufferToCloudinary(plan.cloudinaryCreds, {
              buffer: data,
              fileName: safeName,
              mimeType,
              resourceType,
              subFolder: options.subFolder || bucket,
            });

            const recorded = await recordStorageAsset({
              userId: options.userId,
              postId: options.postId,
              kind: options.kind || (resourceType === 'video' ? 'reel' : 'image'),
              resourceType: uploaded.resourceType,
              provider: 'cloudinary',
              publicId: uploaded.publicId,
              url: uploaded.secureUrl,
              format: uploaded.format,
              bytes: uploaded.bytes ?? data.byteLength,
              width: uploaded.width,
              height: uploaded.height,
              duration: uploaded.duration,
              slideNumber: options.slideNumber,
              label: options.label || safeName,
            });

            return {
              publicUrl: uploaded.secureUrl,
              localFilePath: uploaded.secureUrl,
              absolutePath: '',
              provider: 'cloudinary',
              fallbackUsed: idx > 0,
              publicId: uploaded.publicId,
              assetId: recorded?.id,
            };
          }

          if (provider === 'google_drive' && plan.googleDriveCreds) {
            const uploaded = await uploadBufferToGoogleDrive(plan.googleDriveCreds, {
              userId: options.userId,
              buffer: data,
              fileName: safeName,
              mimeType,
              resourceType,
              subFolder: options.subFolder || bucket,
            });

            const recorded = await recordStorageAsset({
              userId: options.userId,
              postId: options.postId,
              kind: options.kind || (resourceType === 'video' ? 'reel' : 'image'),
              resourceType: uploaded.resourceType,
              provider: 'google_drive',
              publicId: uploaded.fileId,
              url: uploaded.url,
              format: uploaded.format,
              bytes: uploaded.bytes ?? data.byteLength,
              slideNumber: options.slideNumber,
              label: options.label || safeName,
            });

            return {
              publicUrl: uploaded.url,
              localFilePath: uploaded.url,
              absolutePath: '',
              provider: 'google_drive',
              fallbackUsed: idx > 0,
              publicId: uploaded.fileId,
              assetId: recorded?.id,
            };
          }
        } catch (err) {
          lastError = err;
          const nextProvider = plan.providers[idx + 1];
          if (nextProvider) {
            console.warn(
              `[Storage] Primary upload via ${provider} failed (${
                err instanceof Error ? err.message : String(err)
              }); falling back to ${nextProvider}.`
            );
            continue;
          }
          throw err;
        }
      }

      if (lastError) {
        throw lastError;
      }
    }
  }

  const dir = ensureBucketDir(bucket);
  const absolutePath = path.join(dir, safeName);
  await fs.promises.writeFile(absolutePath, data);

  return {
    publicUrl: `/${bucket}/${safeName}`,
    localFilePath: `public/${bucket}/${safeName}`,
    absolutePath,
    provider: 'local',
  };
}

/**
 * Copies a generated local temp file into connected cloud storage (Cloudinary / Google Drive
 * with overflow fallback) or local storage when unconfigured.
 */
export async function copyAssetFile(
  bucket: StorageBucket,
  fileName: string,
  sourceFilePath: string,
  options?: AssetStorageOptions
): Promise<StoredAsset> {
  const safeName = path.basename(fileName);

  if (options?.userId) {
    const plan = await resolveUserUploadPlan(options.userId);
    if (plan.providers.length > 0) {
      const buffer = await fs.promises.readFile(sourceFilePath);
      return saveAssetFile(bucket, safeName, buffer, options);
    }
  }

  const dir = ensureBucketDir(bucket);
  const absolutePath = path.join(dir, safeName);
  await fs.promises.copyFile(sourceFilePath, absolutePath);

  return {
    publicUrl: `/${bucket}/${safeName}`,
    localFilePath: `public/${bucket}/${safeName}`,
    absolutePath,
    provider: 'local',
  };
}

/**
 * Downloads a remote asset (skipping URLs already hosted on Cloudinary or Google Drive)
 * and persists it into the user's connected cloud storage. Returns the original URL on failure.
 */
export async function mirrorRemoteAssetToStorage(
  remoteUrl: string,
  options: {
    userId: string;
    postId?: string;
    slideNumber?: number;
    label?: string;
    bucket?: StorageBucket;
    kind?: StorageAssetKind;
  }
): Promise<string> {
  if (
    !remoteUrl ||
    (!remoteUrl.startsWith('http://') && !remoteUrl.startsWith('https://')) ||
    remoteUrl.includes('res.cloudinary.com') ||
    remoteUrl.includes('drive.google.com')
  ) {
    return remoteUrl;
  }

  try {
    const res = await fetch(remoteUrl, { signal: AbortSignal.timeout(20000) });
    if (!res.ok) return remoteUrl;
    const contentType = res.headers.get('content-type') || 'image/png';
    const ext =
      contentType.includes('jpeg') || contentType.includes('jpg')
        ? 'jpg'
        : contentType.includes('webp')
        ? 'webp'
        : contentType.includes('mp4')
        ? 'mp4'
        : 'png';
    const buffer = Buffer.from(await res.arrayBuffer());
    const prefix = options.kind === 'reel' || options.kind === 'video' ? 'video' : 'slide';
    const suffix = options.slideNumber ? `-${options.slideNumber}` : '';
    const stored = await saveAssetFile(
      options.bucket || 'uploads',
      `${prefix}-${Date.now()}${suffix}.${ext}`,
      buffer,
      {
        userId: options.userId,
        postId: options.postId,
        kind: options.kind || 'slide',
        slideNumber: options.slideNumber,
        label: options.label,
        mimeType: contentType,
      }
    );
    return stored.publicUrl;
  } catch (err) {
    console.warn('[Storage] Failed to mirror remote asset to cloud storage:', err);
    return remoteUrl;
  }
}

/**
 * Checks whether a local `/reels/...` or `/uploads/...` URL exists on disk under `public/`,
 * or whether an external HTTPS/data URL is non-empty.
 */
export function assetExists(publicUrl?: string | null): boolean {
  if (!publicUrl || typeof publicUrl !== 'string') return false;
  if (!publicUrl.startsWith('/reels/') && !publicUrl.startsWith('/uploads/')) {
    return publicUrl.startsWith('http://') || publicUrl.startsWith('https://') || publicUrl.startsWith('data:');
  }
  const rel = publicUrl.replace(/^\/+/, '');
  return fs.existsSync(path.join(process.cwd(), 'public', rel));
}
