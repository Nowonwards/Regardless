import { NextRequest, NextResponse } from 'next/server';
import { getAuthUser } from '@/lib/auth';
import {
  getRawUserStorageSetting,
  testCloudinaryConnection,
} from '@/lib/storage/cloudinary';
import { testGoogleDriveConnection } from '@/lib/storage/google-drive';

export async function POST(request: NextRequest) {
  try {
    const user = await getAuthUser();
    if (!user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const existing = await getRawUserStorageSetting(user.id);

    if (body?.provider === 'google_drive') {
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
      const folderId =
        (typeof body.folderId === 'string' && body.folderId.trim()) ||
        existing?.googleDriveFolderId ||
        null;

      const result = await testGoogleDriveConnection({
        clientId,
        clientSecret,
        refreshToken,
        folderId,
      });

      return NextResponse.json(result, { status: result.success ? 200 : 400 });
    }

    const cloudName =
      (typeof body.cloudName === 'string' && body.cloudName.trim()) ||
      existing?.cloudinaryCloudName ||
      '';
    const apiKey =
      (typeof body.apiKey === 'string' && body.apiKey.trim()) ||
      existing?.cloudinaryApiKey ||
      '';
    const apiSecret =
      (typeof body.apiSecret === 'string' && body.apiSecret.trim()) ||
      existing?.cloudinaryApiSecret ||
      '';

    const result = await testCloudinaryConnection({
      cloudName,
      apiKey,
      apiSecret,
    });

    return NextResponse.json(result, { status: result.success ? 200 : 400 });
  } catch (error) {
    console.error('[POST /api/settings/storage/test] Error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to verify storage connection' },
      { status: 500 }
    );
  }
}
