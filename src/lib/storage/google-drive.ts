import crypto from 'crypto';
import path from 'path';
import { prisma } from '@/lib/prisma';
import { decryptSecret, encryptSecret } from '@/lib/crypto';
import {
  getRawUserStorageSetting,
  RawUserStorageSettingRow,
} from '@/lib/storage/cloudinary';

export interface GoogleDriveCredentials {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  accessToken?: string | null;
  tokenExpiry?: Date | null;
  folderId?: string | null;
  folderName: string;
  email?: string | null;
}

export interface GoogleDriveUploadResult {
  fileId: string;
  url: string;
  webViewLink?: string;
  resourceType: 'image' | 'video';
  format?: string;
  bytes?: number;
}

export interface MaskedGoogleDriveStatus {
  connected: boolean;
  email: string | null;
  folderId: string | null;
  folderName: string;
  clientIdMasked: string | null;
  hasSecret: boolean;
  hasRefreshToken: boolean;
  oauthConfigured: boolean;
  verifiedAt: string | null;
}

export interface GoogleDriveQuotaInfo {
  limitBytes: number | null;
  usageBytes: number | null;
  freeBytes: number | null;
}

function maskKey(key?: string | null): string | null {
  if (!key) return null;
  const trimmed = key.trim();
  if (trimmed.length <= 8) return '••••••••';
  return `${trimmed.slice(0, 6)}••••${trimmed.slice(-4)}`;
}

function normalizeDriveFolderName(name?: string | null): string {
  const cleaned = (name || 'Regardless').trim().replace(/[\\/]+/g, '-');
  return cleaned || 'Regardless';
}

function formatGigabytes(bytes: number): string {
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb >= 1) return `${gb.toFixed(1)} GB`;
  const mb = bytes / (1024 * 1024);
  return `${mb.toFixed(0)} MB`;
}

function hasUserStorageDelegate(): boolean {
  const client = prisma as any;
  return (
    typeof client?.userStorageSetting?.findUnique === 'function' &&
    typeof client?.userStorageSetting?.upsert === 'function'
  );
}

function hasUserStorageUpdateDelegate(): boolean {
  const client = prisma as any;
  return typeof client?.userStorageSetting?.update === 'function';
}

/**
 * Returns true if server-level Google OAuth credentials are configured for 1-click sign-in.
 */
export function isGoogleOAuthConfigured(): boolean {
  return Boolean(
    process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_CLIENT_SECRET?.trim()
  );
}

/**
 * Builds a direct public-rendering URL for an uploaded Google Drive file.
 */
export function buildGoogleDrivePublicUrl(
  fileId: string,
  resourceType: 'image' | 'video'
): string {
  const encodedId = encodeURIComponent(fileId);
  if (resourceType === 'video') {
    return `https://drive.google.com/uc?export=download&id=${encodedId}`;
  }
  return `https://drive.google.com/thumbnail?id=${encodedId}&sz=w2000`;
}

/**
 * Exchanges a Google OAuth refresh token for a fresh short-lived access token.
 */
export async function refreshGoogleAccessToken(creds: {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
}): Promise<{ accessToken: string; expiresAt: Date }> {
  const clientId = creds.clientId.trim();
  const clientSecret = creds.clientSecret.trim();
  const refreshToken = creds.refreshToken.trim();

  if (!clientId || !clientSecret || !refreshToken) {
    throw new Error('Google Drive Client ID, Client Secret, and Refresh Token are required.');
  }

  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    refresh_token: refreshToken,
    grant_type: 'refresh_token',
  });

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
    signal: AbortSignal.timeout(15000),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.access_token) {
    const detail = data?.error_description || data?.error || `HTTP ${res.status}`;
    throw new Error(`Google OAuth token refresh failed: ${detail}`);
  }

  const expiresInSec = typeof data.expires_in === 'number' ? data.expires_in : 3600;
  const expiresAt = new Date(Date.now() + expiresInSec * 1000);
  return {
    accessToken: String(data.access_token),
    expiresAt,
  };
}

async function persistGoogleDriveToken(
  userId: string,
  accessToken: string,
  expiresAt: Date
): Promise<void> {
  const encryptedAccessToken = encryptSecret(accessToken) || accessToken;
  try {
    if (hasUserStorageUpdateDelegate()) {
      await prisma.userStorageSetting.update({
        where: { userId },
        data: {
          googleDriveAccessToken: encryptedAccessToken,
          googleDriveTokenExpiry: expiresAt,
        },
      });
      return;
    }

    await prisma.$executeRaw`
      UPDATE "UserStorageSetting"
      SET
        "googleDriveAccessToken" = ${encryptedAccessToken},
        "googleDriveTokenExpiry" = ${expiresAt},
        "updatedAt" = NOW()
      WHERE "userId" = ${userId}
    `;
  } catch {
    // Non-fatal cache write failure
  }
}

async function persistGoogleDriveFolderId(
  userId: string,
  folderId: string
): Promise<void> {
  try {
    if (hasUserStorageUpdateDelegate()) {
      await prisma.userStorageSetting.update({
        where: { userId },
        data: { googleDriveFolderId: folderId },
      });
      return;
    }

    await prisma.$executeRaw`
      UPDATE "UserStorageSetting"
      SET
        "googleDriveFolderId" = ${folderId},
        "updatedAt" = NOW()
      WHERE "userId" = ${userId}
    `;
  } catch {
    // Non-fatal
  }
}

/**
 * Returns a valid Google Drive OAuth access token, refreshing it if expired or near expiry.
 */
export async function getValidGoogleAccessToken(
  userId: string | undefined,
  creds: GoogleDriveCredentials
): Promise<string> {
  const twoMinutesFromNow = Date.now() + 2 * 60 * 1000;
  if (
    creds.accessToken &&
    creds.tokenExpiry &&
    creds.tokenExpiry.getTime() > twoMinutesFromNow
  ) {
    return creds.accessToken;
  }

  const refreshed = await refreshGoogleAccessToken(creds);
  creds.accessToken = refreshed.accessToken;
  creds.tokenExpiry = refreshed.expiresAt;

  if (userId) {
    await persistGoogleDriveToken(userId, refreshed.accessToken, refreshed.expiresAt);
  }

  return refreshed.accessToken;
}

/**
 * Verifies Google Drive OAuth credentials, fetches connected account email & storage quota,
 * and validates an optional custom target folder ID.
 */
export async function testGoogleDriveConnection(input: {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  folderId?: string | null;
}): Promise<{
  success: boolean;
  message: string;
  email?: string | null;
  quota?: GoogleDriveQuotaInfo;
}> {
  const clientId = input.clientId.trim();
  const clientSecret = input.clientSecret.trim();
  const refreshToken = input.refreshToken.trim();
  const folderId = input.folderId?.trim() || null;

  if (!clientId || !clientSecret || !refreshToken) {
    return {
      success: false,
      message: 'Google Drive Client ID, Client Secret, and Refresh Token are all required.',
    };
  }

  try {
    const { accessToken } = await refreshGoogleAccessToken({
      clientId,
      clientSecret,
      refreshToken,
    });

    const aboutRes = await fetch(
      'https://www.googleapis.com/drive/v3/about?fields=user(emailAddress),storageQuota(limit,usage)',
      {
        method: 'GET',
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(12000),
      }
    );

    const aboutData = await aboutRes.json().catch(() => ({}));
    if (!aboutRes.ok) {
      const detail = aboutData?.error?.message || `HTTP ${aboutRes.status}`;
      return {
        success: false,
        message: `Google Drive API rejected credentials: ${detail}`,
      };
    }

    if (folderId) {
      const folderRes = await fetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(folderId)}?fields=id,name,mimeType`,
        {
          method: 'GET',
          headers: { Authorization: `Bearer ${accessToken}` },
          signal: AbortSignal.timeout(10000),
        }
      );
      if (!folderRes.ok) {
        return {
          success: false,
          message: `Google Drive connected, but Folder ID "${folderId}" could not be accessed (HTTP ${folderRes.status}).`,
        };
      }
    }

    const email =
      typeof aboutData?.user?.emailAddress === 'string'
        ? aboutData.user.emailAddress
        : null;
    const rawLimit = aboutData?.storageQuota?.limit
      ? Number(aboutData.storageQuota.limit)
      : null;
    const rawUsage = aboutData?.storageQuota?.usage
      ? Number(aboutData.storageQuota.usage)
      : null;
    const freeBytes =
      rawLimit !== null && rawUsage !== null && Number.isFinite(rawLimit - rawUsage)
        ? Math.max(0, rawLimit - rawUsage)
        : null;

    const quotaSummary = freeBytes !== null ? ` · ${formatGigabytes(freeBytes)} free` : '';
    const who = email || 'Google Drive account';

    return {
      success: true,
      message: `Connected to ${who}${quotaSummary}.`,
      email,
      quota: {
        limitBytes: rawLimit,
        usageBytes: rawUsage,
        freeBytes,
      },
    };
  } catch (err) {
    return {
      success: false,
      message: err instanceof Error ? err.message : 'Failed to connect to Google Drive.',
    };
  }
}

/**
 * Resolves or creates a top-level folder in Google Drive for storing Regardless media assets.
 */
export async function ensureGoogleDriveFolder(
  accessToken: string,
  folderName: string,
  existingFolderId?: string | null
): Promise<string> {
  if (existingFolderId && existingFolderId.trim()) {
    return existingFolderId.trim();
  }

  const safeFolderName = normalizeDriveFolderName(folderName).replace(/'/g, "\\'");
  const query = encodeURIComponent(
    `name = '${safeFolderName}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`
  );

  const searchRes = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${query}&fields=files(id,name)&pageSize=1`,
    {
      method: 'GET',
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(10000),
    }
  );

  if (searchRes.ok) {
    const searchData = await searchRes.json().catch(() => ({}));
    const firstFile = Array.isArray(searchData?.files) ? searchData.files[0] : null;
    if (firstFile?.id) {
      return String(firstFile.id);
    }
  }

  const createRes = await fetch('https://www.googleapis.com/drive/v3/files?fields=id,name', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: normalizeDriveFolderName(folderName),
      mimeType: 'application/vnd.google-apps.folder',
    }),
    signal: AbortSignal.timeout(10000),
  });

  const created = await createRes.json().catch(() => ({}));
  if (!createRes.ok || !created?.id) {
    const detail = created?.error?.message || `HTTP ${createRes.status}`;
    throw new Error(`Could not create Google Drive folder "${folderName}": ${detail}`);
  }

  return String(created.id);
}

/**
 * Uploads a binary buffer directly to Google Drive, grants public reader access so
 * generated images and reels render cleanly, and returns the resolved URL & metadata.
 */
export async function uploadBufferToGoogleDrive(
  creds: GoogleDriveCredentials,
  options: {
    userId?: string;
    buffer: Buffer | Uint8Array;
    fileName: string;
    mimeType: string;
    resourceType: 'image' | 'video';
    subFolder?: string;
  }
): Promise<GoogleDriveUploadResult> {
  const accessToken = await getValidGoogleAccessToken(options.userId, creds);
  const folderId = await ensureGoogleDriveFolder(
    accessToken,
    creds.folderName || 'Regardless',
    creds.folderId
  );

  if (!creds.folderId && options.userId) {
    creds.folderId = folderId;
    await persistGoogleDriveFolderId(options.userId, folderId);
  }

  const safeName = path.basename(options.fileName) || `asset-${Date.now()}`;
  const ext = path.extname(safeName).replace('.', '').toLowerCase() || undefined;
  const RESUMABLE_THRESHOLD_BYTES = 4 * 1024 * 1024;
  let data: any;

  if (options.buffer.byteLength > RESUMABLE_THRESHOLD_BYTES) {
    // Google Drive API v3 resumable upload for files > 4 MB (multipart is capped at 5 MB)
    const initRes = await fetch(
      'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,mimeType,size,webViewLink',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json; charset=UTF-8',
          'X-Upload-Content-Type': options.mimeType,
          'X-Upload-Content-Length': String(options.buffer.byteLength),
        },
        body: JSON.stringify({
          name: safeName,
          parents: [folderId],
        }),
        signal: AbortSignal.timeout(30000),
      }
    );

    if (!initRes.ok) {
      const errText = await initRes.text().catch(() => '');
      throw new Error(
        `Google Drive resumable upload init failed (HTTP ${initRes.status}): ${errText.slice(0, 160)}`
      );
    }

    const uploadUrl = initRes.headers.get('location');
    if (!uploadUrl) {
      throw new Error('Google Drive resumable upload did not return a session Location header.');
    }

    const putRes = await fetch(uploadUrl, {
      method: 'PUT',
      headers: {
        'Content-Type': options.mimeType,
        'Content-Length': String(options.buffer.byteLength),
      },
      body: Buffer.from(options.buffer),
      signal: AbortSignal.timeout(120000),
    });

    if (!putRes.ok) {
      const errText = await putRes.text().catch(() => '');
      throw new Error(
        `Google Drive resumable upload failed (HTTP ${putRes.status}): ${errText.slice(0, 160)}`
      );
    }

    data = await putRes.json();
  } else {
    const boundary = `regardless_${crypto.randomBytes(12).toString('hex')}`;

    const metadata = {
      name: safeName,
      parents: [folderId],
    };

    const preamble = Buffer.from(
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(
        metadata
      )}\r\n--${boundary}\r\nContent-Type: ${options.mimeType}\r\n\r\n`,
      'utf8'
    );
    const epilogue = Buffer.from(`\r\n--${boundary}--`, 'utf8');
    const multipartBody = Buffer.concat([
      preamble,
      Buffer.from(options.buffer),
      epilogue,
    ]);

    const uploadRes = await fetch(
      'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,size,webViewLink',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': `multipart/related; boundary=${boundary}`,
        },
        body: multipartBody,
        signal: AbortSignal.timeout(60000),
      }
    );

    if (!uploadRes.ok) {
      const errText = await uploadRes.text().catch(() => '');
      let errMsg = `Google Drive upload failed (HTTP ${uploadRes.status})`;
      try {
        const parsed = JSON.parse(errText);
        if (parsed?.error?.message) {
          errMsg = `Google Drive upload failed: ${parsed.error.message}`;
        }
      } catch {
        if (errText) {
          errMsg = `Google Drive upload failed: ${errText.slice(0, 160)}`;
        }
      }
      throw new Error(errMsg);
    }

    data = await uploadRes.json();
  }

  if (!data?.id) {
    throw new Error('Google Drive upload response did not include a file ID.');
  }

  const fileId = String(data.id);

  // Set public read permission so slides/images/reels render inside the app without Google cookies
  await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}/permissions`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        role: 'reader',
        type: 'anyone',
      }),
      signal: AbortSignal.timeout(10000),
    }
  ).catch((permErr) => {
    console.warn('[GoogleDrive] Warning setting public reader permission:', permErr);
  });

  const parsedBytes =
    typeof data.size === 'string' || typeof data.size === 'number'
      ? Number(data.size)
      : options.buffer.byteLength;

  return {
    fileId,
    url: buildGoogleDrivePublicUrl(fileId, options.resourceType),
    webViewLink: typeof data.webViewLink === 'string' ? data.webViewLink : undefined,
    resourceType: options.resourceType,
    format: ext,
    bytes: Number.isFinite(parsedBytes) ? parsedBytes : options.buffer.byteLength,
  };
}

/**
 * Deletes an uploaded file from Google Drive by file ID.
 */
export async function deleteGoogleDriveAsset(
  creds: GoogleDriveCredentials,
  fileId: string,
  userId?: string
): Promise<boolean> {
  try {
    const accessToken = await getValidGoogleAccessToken(userId, creds);
    const res = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(15000),
      }
    );
    return res.ok || res.status === 404;
  } catch (err) {
    console.warn('[GoogleDrive] Delete asset failed:', err);
    return false;
  }
}

/**
 * Extracts validated Google Drive OAuth credentials from a raw UserStorageSetting row.
 */
export function extractGoogleDriveCredsFromRow(
  row?: RawUserStorageSettingRow | null
): GoogleDriveCredentials | null {
  const clientSecret = decryptSecret(row?.googleDriveClientSecret)?.trim();
  const refreshToken = decryptSecret(row?.googleDriveRefreshToken)?.trim();
  const accessToken = decryptSecret(row?.googleDriveAccessToken) || null;
  if (
    !row ||
    !row.googleDriveConnected ||
    !row.googleDriveClientId ||
    !clientSecret ||
    !refreshToken
  ) {
    return null;
  }

  const expiryDate =
    row.googleDriveTokenExpiry instanceof Date
      ? row.googleDriveTokenExpiry
      : row.googleDriveTokenExpiry
      ? new Date(row.googleDriveTokenExpiry)
      : null;

  return {
    clientId: row.googleDriveClientId.trim(),
    clientSecret,
    refreshToken,
    accessToken,
    tokenExpiry: expiryDate && !isNaN(expiryDate.getTime()) ? expiryDate : null,
    folderId: row.googleDriveFolderId || null,
    folderName: normalizeDriveFolderName(row.googleDriveFolderName),
    email: row.googleDriveEmail || null,
  };
}

/**
 * Loads saved Google Drive OAuth credentials for a user when connected.
 */
export async function getUserGoogleDriveConfig(
  userId?: string | null
): Promise<GoogleDriveCredentials | null> {
  if (!userId) return null;

  try {
    const row = await getRawUserStorageSetting(userId);
    return extractGoogleDriveCredsFromRow(row);
  } catch (err) {
    console.warn('[GoogleDrive] Failed to load user Drive config:', err);
    return null;
  }
}

/**
 * Returns masked Google Drive connection status suitable for client UI responses.
 */
export async function getMaskedGoogleDriveStatus(
  userId: string
): Promise<MaskedGoogleDriveStatus> {
  const oauthConfigured = isGoogleOAuthConfigured();
  try {
    const row = await getRawUserStorageSetting(userId);
    if (!row) {
      return {
        connected: false,
        email: null,
        folderId: null,
        folderName: 'Regardless',
        clientIdMasked: null,
        hasSecret: false,
        hasRefreshToken: false,
        oauthConfigured,
        verifiedAt: null,
      };
    }

    const connected = Boolean(
      row.googleDriveConnected &&
        row.googleDriveClientId &&
        row.googleDriveClientSecret &&
        row.googleDriveRefreshToken
    );

    const verifiedDate =
      row.googleDriveVerifiedAt instanceof Date
        ? row.googleDriveVerifiedAt
        : row.googleDriveVerifiedAt
        ? new Date(row.googleDriveVerifiedAt)
        : null;

    return {
      connected,
      email: row.googleDriveEmail || null,
      folderId: row.googleDriveFolderId || null,
      folderName: normalizeDriveFolderName(row.googleDriveFolderName),
      clientIdMasked: maskKey(row.googleDriveClientId),
      hasSecret: Boolean(row.googleDriveClientSecret),
      hasRefreshToken: Boolean(row.googleDriveRefreshToken),
      oauthConfigured,
      verifiedAt:
        verifiedDate && !isNaN(verifiedDate.getTime()) ? verifiedDate.toISOString() : null,
    };
  } catch (err) {
    console.warn('[GoogleDrive] Failed to read masked Drive status:', err);
    return {
      connected: false,
      email: null,
      folderId: null,
      folderName: 'Regardless',
      clientIdMasked: null,
      hasSecret: false,
      hasRefreshToken: false,
      oauthConfigured,
      verifiedAt: null,
    };
  }
}

/**
 * Saves verified Google Drive OAuth credentials for a user and returns masked status.
 */
export async function saveUserGoogleDriveConfig(
  userId: string,
  input: {
    clientId: string;
    clientSecret?: string;
    refreshToken?: string;
    accessToken?: string | null;
    tokenExpiry?: Date | null;
    email?: string | null;
    folderId?: string | null;
    folderName?: string;
    setAsActive?: boolean;
  }
): Promise<MaskedGoogleDriveStatus> {
  const existing = await getRawUserStorageSetting(userId);

  const clientId = input.clientId.trim();
  const clientSecret = (
    input.clientSecret ||
    decryptSecret(existing?.googleDriveClientSecret) ||
    ''
  ).trim();
  const refreshToken = (
    input.refreshToken ||
    decryptSecret(existing?.googleDriveRefreshToken) ||
    ''
  ).trim();
  const encryptedClientSecret = encryptSecret(clientSecret) || '';
  const encryptedRefreshToken = encryptSecret(refreshToken) || '';
  const encryptedAccessToken = input.accessToken ? encryptSecret(input.accessToken) : null;
  const folderName = normalizeDriveFolderName(input.folderName ?? existing?.googleDriveFolderName);
  const folderId = input.folderId !== undefined ? input.folderId : existing?.googleDriveFolderId || null;
  const email = input.email !== undefined ? input.email : existing?.googleDriveEmail || null;

  if (!clientId || !clientSecret || !refreshToken) {
    throw new Error('Google Drive Client ID, Client Secret, and Refresh Token are required.');
  }

  // If Cloudinary is NOT connected yet, automatically promote Google Drive to primary activeProvider
  const nextActiveProvider =
    input.setAsActive || !existing?.connected
      ? 'google_drive'
      : existing?.activeProvider || 'cloudinary';

  if (hasUserStorageDelegate()) {
    await prisma.userStorageSetting.upsert({
      where: { userId },
      create: {
        userId,
        provider: nextActiveProvider,
        activeProvider: nextActiveProvider,
        fallbackEnabled: true,
        googleDriveConnected: true,
        googleDriveEmail: email,
        googleDriveClientId: clientId,
        googleDriveClientSecret: encryptedClientSecret,
        googleDriveRefreshToken: encryptedRefreshToken,
        googleDriveAccessToken: encryptedAccessToken,
        googleDriveTokenExpiry: input.tokenExpiry || null,
        googleDriveFolderId: folderId,
        googleDriveFolderName: folderName,
        googleDriveVerifiedAt: new Date(),
      },
      update: {
        activeProvider: nextActiveProvider,
        googleDriveConnected: true,
        googleDriveEmail: email,
        googleDriveClientId: clientId,
        googleDriveClientSecret: encryptedClientSecret,
        googleDriveRefreshToken: encryptedRefreshToken,
        ...(input.accessToken !== undefined
          ? { googleDriveAccessToken: encryptedAccessToken }
          : {}),
        ...(input.tokenExpiry !== undefined
          ? { googleDriveTokenExpiry: input.tokenExpiry }
          : {}),
        googleDriveFolderId: folderId,
        googleDriveFolderName: folderName,
        googleDriveVerifiedAt: new Date(),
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
        "googleDriveConnected",
        "googleDriveEmail",
        "googleDriveClientId",
        "googleDriveClientSecret",
        "googleDriveRefreshToken",
        "googleDriveAccessToken",
        "googleDriveTokenExpiry",
        "googleDriveFolderId",
        "googleDriveFolderName",
        "googleDriveVerifiedAt",
        "createdAt",
        "updatedAt"
      ) VALUES (
        ${id},
        ${userId},
        ${nextActiveProvider},
        ${nextActiveProvider},
        true,
        true,
        ${email},
        ${clientId},
        ${encryptedClientSecret},
        ${encryptedRefreshToken},
        ${encryptedAccessToken},
        ${input.tokenExpiry || null},
        ${folderId},
        ${folderName},
        NOW(),
        NOW(),
        NOW()
      )
      ON CONFLICT ("userId") DO UPDATE SET
        "activeProvider" = ${nextActiveProvider},
        "googleDriveConnected" = true,
        "googleDriveEmail" = EXCLUDED."googleDriveEmail",
        "googleDriveClientId" = EXCLUDED."googleDriveClientId",
        "googleDriveClientSecret" = EXCLUDED."googleDriveClientSecret",
        "googleDriveRefreshToken" = EXCLUDED."googleDriveRefreshToken",
        "googleDriveAccessToken" = COALESCE(EXCLUDED."googleDriveAccessToken", "UserStorageSetting"."googleDriveAccessToken"),
        "googleDriveTokenExpiry" = COALESCE(EXCLUDED."googleDriveTokenExpiry", "UserStorageSetting"."googleDriveTokenExpiry"),
        "googleDriveFolderId" = EXCLUDED."googleDriveFolderId",
        "googleDriveFolderName" = EXCLUDED."googleDriveFolderName",
        "googleDriveVerifiedAt" = NOW(),
        "updatedAt" = NOW()
    `;
  }

  return getMaskedGoogleDriveStatus(userId);
}

/**
 * Disconnects and clears a user's stored Google Drive credentials.
 */
export async function disconnectUserGoogleDrive(
  userId: string
): Promise<MaskedGoogleDriveStatus> {
  const existing = await getRawUserStorageSetting(userId);
  const fallbackActive = existing?.connected ? 'cloudinary' : existing?.activeProvider || 'cloudinary';

  if (hasUserStorageUpdateDelegate()) {
    await prisma.userStorageSetting
      .update({
        where: { userId },
        data: {
          activeProvider: fallbackActive,
          googleDriveConnected: false,
          googleDriveEmail: null,
          googleDriveClientId: null,
          googleDriveClientSecret: null,
          googleDriveRefreshToken: null,
          googleDriveAccessToken: null,
          googleDriveTokenExpiry: null,
          googleDriveFolderId: null,
          googleDriveVerifiedAt: null,
        },
      })
      .catch(() => null);
  } else {
    await prisma.$executeRaw`
      UPDATE "UserStorageSetting"
      SET
        "activeProvider" = ${fallbackActive},
        "googleDriveConnected" = false,
        "googleDriveEmail" = NULL,
        "googleDriveClientId" = NULL,
        "googleDriveClientSecret" = NULL,
        "googleDriveRefreshToken" = NULL,
        "googleDriveAccessToken" = NULL,
        "googleDriveTokenExpiry" = NULL,
        "googleDriveFolderId" = NULL,
        "googleDriveVerifiedAt" = NULL,
        "updatedAt" = NOW()
      WHERE "userId" = ${userId}
    `.catch(() => null);
  }

  return getMaskedGoogleDriveStatus(userId);
}

function getOAuthStateSecret(): string {
  const secret =
    process.env.APP_ENCRYPTION_KEY?.trim() ||
    process.env.NEXTAUTH_SECRET?.trim() ||
    process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (secret && !secret.startsWith('your-secret-key')) {
    return secret;
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error(
      'OAuth state signing secret is missing. Configure APP_ENCRYPTION_KEY, NEXTAUTH_SECRET, or GOOGLE_CLIENT_SECRET.'
    );
  }
  return 'regardless-google-drive-oauth-state-dev';
}

/**
 * Creates a short-lived HMAC-signed OAuth state token encoding the authenticated user ID.
 */
export function createGoogleOAuthState(userId: string): string {
  const payload = Buffer.from(
    JSON.stringify({ userId, ts: Date.now(), nonce: crypto.randomBytes(8).toString('hex') })
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getOAuthStateSecret())
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

/**
 * Verifies an HMAC-signed OAuth state token and returns the embedded user ID when valid.
 */
export function verifyGoogleOAuthState(state: string): { userId: string } | null {
  try {
    const [payload, sig] = state.split('.');
    if (!payload || !sig) return null;
    const expectedSig = crypto
      .createHmac('sha256', getOAuthStateSecret())
      .update(payload)
      .digest('base64url');
    if (sig.length !== expectedSig.length) return null;
    if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig))) {
      return null;
    }
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!decoded?.userId || typeof decoded.userId !== 'string') return null;
    // State valid for 15 minutes
    if (typeof decoded.ts === 'number' && Date.now() - decoded.ts > 15 * 60 * 1000) {
      return null;
    }
    return { userId: decoded.userId };
  } catch {
    return null;
  }
}
