import crypto from 'crypto';
import { prisma } from '@/lib/prisma';
import {
  CloudinaryCredentials,
  extractCloudinaryCredsFromRow,
  getMaskedCloudinaryStatus,
  getRawUserStorageSetting,
  getUserCloudinaryConfig,
  MaskedCloudinaryStatus,
} from '@/lib/storage/cloudinary';
import {
  extractGoogleDriveCredsFromRow,
  getMaskedGoogleDriveStatus,
  getUserGoogleDriveConfig,
  GoogleDriveCredentials,
  MaskedGoogleDriveStatus,
} from '@/lib/storage/google-drive';

export type StorageProviderId = 'cloudinary' | 'google_drive';

export interface UnifiedStorageStatus {
  /** True when at least one external cloud storage provider (Cloudinary or Google Drive) is connected. */
  connected: boolean;
  /** Primary configured provider ('cloudinary' | 'google_drive'). Kept backwards-compatible as 'provider'. */
  provider: StorageProviderId;
  activeProvider: StorageProviderId;
  fallbackEnabled: boolean;
  /** Legacy top-level Cloudinary fields preserved for backwards compatibility. */
  cloudName: string | null;
  apiKeyMasked: string | null;
  hasSecret: boolean;
  folder: string;
  verifiedAt: string | null;
  cloudinary: MaskedCloudinaryStatus;
  googleDrive: MaskedGoogleDriveStatus;
}

function hasUserStorageUpdateDelegate(): boolean {
  const client = prisma as any;
  return (
    typeof client?.userStorageSetting?.upsert === 'function' &&
    typeof client?.userStorageSetting?.update === 'function'
  );
}

function normalizeActiveProvider(val?: string | null): StorageProviderId {
  return val === 'google_drive' ? 'google_drive' : 'cloudinary';
}

/**
 * Returns true if the user has ANY cloud storage provider connected
 * (checks Cloudinary first for backwards compatibility with single-provider mocks, then Google Drive).
 */
export async function hasConnectedCloudStorage(userId?: string | null): Promise<boolean> {
  if (!userId) return false;
  const cloudinary = await getUserCloudinaryConfig(userId);
  if (cloudinary) return true;
  const googleDrive = await getUserGoogleDriveConfig(userId);
  return Boolean(googleDrive);
}

/**
 * Resolves the user's connected cloud providers in upload priority order
 * using a single storage settings query.
 */
export async function resolveUserUploadPlan(userId?: string | null): Promise<{
  providers: StorageProviderId[];
  cloudinaryCreds: CloudinaryCredentials | null;
  googleDriveCreds: GoogleDriveCredentials | null;
  fallbackEnabled: boolean;
}> {
  if (!userId) {
    return {
      providers: [],
      cloudinaryCreds: null,
      googleDriveCreds: null,
      fallbackEnabled: true,
    };
  }

  const row = await getRawUserStorageSetting(userId);
  const cloudinaryCreds = extractCloudinaryCredsFromRow(row);
  const googleDriveCreds = extractGoogleDriveCredsFromRow(row);
  const active = normalizeActiveProvider(row?.activeProvider || row?.provider);
  const fallbackEnabled =
    typeof row?.fallbackEnabled === 'boolean' ? row.fallbackEnabled : true;

  const candidates: StorageProviderId[] =
    active === 'google_drive'
      ? ['google_drive', 'cloudinary']
      : ['cloudinary', 'google_drive'];

  const connected = candidates.filter((p) =>
    p === 'cloudinary' ? Boolean(cloudinaryCreds) : Boolean(googleDriveCreds)
  );

  const providers =
    !fallbackEnabled && connected.length > 1 ? [connected[0]] : connected;

  return {
    providers,
    cloudinaryCreds,
    googleDriveCreds,
    fallbackEnabled,
  };
}

/**
 * Returns the combined, masked connection status and routing settings for both
 * Cloudinary and Google Drive.
 */
export async function getUnifiedStorageStatus(
  userId: string
): Promise<UnifiedStorageStatus> {
  const [rawRow, cloudinary, googleDrive] = await Promise.all([
    getRawUserStorageSetting(userId),
    getMaskedCloudinaryStatus(userId),
    getMaskedGoogleDriveStatus(userId),
  ]);

  let activeProvider = normalizeActiveProvider(rawRow?.activeProvider || rawRow?.provider);
  // If chosen activeProvider isn't connected but the other provider IS connected, surface the connected one
  if (activeProvider === 'cloudinary' && !cloudinary.connected && googleDrive.connected) {
    activeProvider = 'google_drive';
  } else if (activeProvider === 'google_drive' && !googleDrive.connected && cloudinary.connected) {
    activeProvider = 'cloudinary';
  }

  const fallbackEnabled =
    typeof rawRow?.fallbackEnabled === 'boolean' ? rawRow.fallbackEnabled : true;
  const connected = cloudinary.connected || googleDrive.connected;

  return {
    connected,
    provider: activeProvider,
    activeProvider,
    fallbackEnabled,
    cloudName: cloudinary.cloudName,
    apiKeyMasked: cloudinary.apiKeyMasked,
    hasSecret: cloudinary.hasSecret,
    folder: cloudinary.folder,
    verifiedAt:
      activeProvider === 'google_drive'
        ? googleDrive.verifiedAt || cloudinary.verifiedAt
        : cloudinary.verifiedAt || googleDrive.verifiedAt,
    cloudinary,
    googleDrive,
  };
}

/**
 * Updates primary storage provider selection and automatic overflow fallback preference.
 */
export async function updateStorageRouting(
  userId: string,
  input: {
    activeProvider?: StorageProviderId;
    fallbackEnabled?: boolean;
  }
): Promise<UnifiedStorageStatus> {
  const existing = await getRawUserStorageSetting(userId);
  const nextActive = input.activeProvider
    ? normalizeActiveProvider(input.activeProvider)
    : normalizeActiveProvider(existing?.activeProvider || existing?.provider);
  const nextFallback =
    typeof input.fallbackEnabled === 'boolean'
      ? input.fallbackEnabled
      : typeof existing?.fallbackEnabled === 'boolean'
      ? existing.fallbackEnabled
      : true;

  if (hasUserStorageUpdateDelegate()) {
    await prisma.userStorageSetting.upsert({
      where: { userId },
      create: {
        userId,
        provider: nextActive,
        activeProvider: nextActive,
        fallbackEnabled: nextFallback,
      },
      update: {
        provider: nextActive,
        activeProvider: nextActive,
        fallbackEnabled: nextFallback,
      },
    });
  } else {
    const id = crypto.randomUUID();
    await prisma.$executeRaw`
      INSERT INTO "UserStorageSetting" (
        "id",
        "userId",
        "provider",
        "activeProvider",
        "fallbackEnabled",
        "createdAt",
        "updatedAt"
      ) VALUES (
        ${id},
        ${userId},
        ${nextActive},
        ${nextActive},
        ${nextFallback},
        NOW(),
        NOW()
      )
      ON CONFLICT ("userId") DO UPDATE SET
        "provider" = ${nextActive},
        "activeProvider" = ${nextActive},
        "fallbackEnabled" = ${nextFallback},
        "updatedAt" = NOW()
    `;
  }

  return getUnifiedStorageStatus(userId);
}
