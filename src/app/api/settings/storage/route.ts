import { NextRequest, NextResponse } from 'next/server';
import { getAuthUser } from '@/lib/auth';
import {
  disconnectUserCloudinary,
  getRawUserStorageSetting,
  saveUserCloudinaryConfig,
  testCloudinaryConnection,
} from '@/lib/storage/cloudinary';
import {
  disconnectUserGoogleDrive,
  saveUserGoogleDriveConfig,
  testGoogleDriveConnection,
} from '@/lib/storage/google-drive';
import {
  getUnifiedStorageStatus,
  StorageProviderId,
  updateStorageRouting,
} from '@/lib/storage/provider';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const user = await getAuthUser();
    if (!user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const storage = await getUnifiedStorageStatus(user.id);
    return NextResponse.json({ storage });
  } catch (error) {
    console.error('[GET /api/settings/storage] Error:', error);
    return NextResponse.json(
      { error: 'Failed to load storage settings' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await getAuthUser();
    if (!user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const provider: StorageProviderId =
      body.provider === 'google_drive' ? 'google_drive' : 'cloudinary';
    const existing = await getRawUserStorageSetting(user.id);

    if (provider === 'google_drive') {
      const clientId =
        (typeof body.clientId === 'string' && body.clientId.trim()) ||
        existing?.googleDriveClientId ||
        process.env.GOOGLE_CLIENT_ID?.trim() ||
        '';
      const clientSecret =
        (typeof body.clientSecret === 'string' && body.clientSecret.trim()) ||
        existing?.googleDriveClientSecret ||
        process.env.GOOGLE_CLIENT_SECRET?.trim() ||
        '';
      const refreshToken =
        (typeof body.refreshToken === 'string' && body.refreshToken.trim()) ||
        existing?.googleDriveRefreshToken ||
        '';
      const folderName =
        typeof body.folderName === 'string' && body.folderName.trim()
          ? body.folderName.trim()
          : 'Regardless';
      const folderId =
        typeof body.folderId === 'string' && body.folderId.trim()
          ? body.folderId.trim()
          : null;

      if (!clientId || !clientSecret || !refreshToken) {
        return NextResponse.json(
          {
            error:
              'Google Drive Client ID, Client Secret, and Refresh Token are required to connect manually.',
          },
          { status: 400 }
        );
      }

      const check = await testGoogleDriveConnection({
        clientId,
        clientSecret,
        refreshToken,
        folderId,
      });
      if (!check.success) {
        return NextResponse.json({ error: check.message }, { status: 400 });
      }

      await saveUserGoogleDriveConfig(user.id, {
        clientId,
        clientSecret,
        refreshToken,
        email: check.email ?? null,
        folderId,
        folderName,
        setAsActive: Boolean(body.setAsActive),
      });

      const storage = await getUnifiedStorageStatus(user.id);
      return NextResponse.json({
        success: true,
        message: check.message,
        storage,
      });
    }

    const cloudName = typeof body.cloudName === 'string' ? body.cloudName.trim() : '';
    const apiKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';
    const rawSecret = typeof body.apiSecret === 'string' ? body.apiSecret.trim() : '';
    const folder = typeof body.folder === 'string' ? body.folder.trim() : 'regardless';

    const effectiveCloud = cloudName || existing?.cloudinaryCloudName || '';
    const effectiveKey = apiKey || existing?.cloudinaryApiKey || '';
    const effectiveSecret = rawSecret || existing?.cloudinaryApiSecret || '';

    if (!effectiveCloud || !effectiveKey || !effectiveSecret) {
      return NextResponse.json(
        { error: 'Cloud Name, API Key, and API Secret are required to connect Cloudinary.' },
        { status: 400 }
      );
    }

    const check = await testCloudinaryConnection({
      cloudName: effectiveCloud,
      apiKey: effectiveKey,
      apiSecret: effectiveSecret,
    });
    if (!check.success) {
      return NextResponse.json({ error: check.message }, { status: 400 });
    }

    await saveUserCloudinaryConfig(user.id, {
      cloudName: effectiveCloud,
      apiKey: effectiveKey,
      apiSecret: effectiveSecret,
      folder,
    });

    const storage = await getUnifiedStorageStatus(user.id);
    return NextResponse.json({
      success: true,
      message: check.message,
      storage,
    });
  } catch (error) {
    console.error('[POST /api/settings/storage] Error:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to save storage settings' },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const user = await getAuthUser();
    if (!user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const activeProvider: StorageProviderId | undefined =
      body.activeProvider === 'google_drive' || body.activeProvider === 'cloudinary'
        ? body.activeProvider
        : undefined;
    const fallbackEnabled =
      typeof body.fallbackEnabled === 'boolean' ? body.fallbackEnabled : undefined;

    const storage = await updateStorageRouting(user.id, {
      activeProvider,
      fallbackEnabled,
    });

    return NextResponse.json({ success: true, storage });
  } catch (error) {
    console.error('[PATCH /api/settings/storage] Error:', error);
    return NextResponse.json(
      { error: 'Failed to update storage routing settings' },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const user = await getAuthUser();
    if (!user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const body = await request.json().catch(() => ({}));
    const rawProvider =
      searchParams.get('provider') ||
      (typeof body?.provider === 'string' ? body.provider : 'cloudinary');
    const provider: StorageProviderId =
      rawProvider === 'google_drive' ? 'google_drive' : 'cloudinary';

    if (provider === 'google_drive') {
      await disconnectUserGoogleDrive(user.id);
    } else {
      await disconnectUserCloudinary(user.id);
    }

    const storage = await getUnifiedStorageStatus(user.id);
    return NextResponse.json({ success: true, storage });
  } catch (error) {
    console.error('[DELETE /api/settings/storage] Error:', error);
    return NextResponse.json(
      { error: 'Failed to disconnect storage provider' },
      { status: 500 }
    );
  }
}
