import { NextRequest, NextResponse } from 'next/server';
import { getAuthUser } from '@/lib/auth';
import {
  createGoogleOAuthState,
  isGoogleOAuthConfigured,
} from '@/lib/storage/google-drive';

export const dynamic = 'force-dynamic';

/**
 * Starts 1-click Google OAuth consent flow to authorize Google Drive media storage.
 */
export async function GET(request: NextRequest) {
  const user = await getAuthUser();
  if (!user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  if (!isGoogleOAuthConfigured()) {
    return NextResponse.json(
      {
        error:
          'Google OAuth is not configured on this server (missing GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET). Enter your OAuth Client ID, Client Secret, and Refresh Token in the Google Drive form instead.',
      },
      { status: 400 }
    );
  }

  const clientId = process.env.GOOGLE_CLIENT_ID!.trim();
  const origin = new URL(request.url).origin;
  const redirectUri = `${origin}/api/settings/storage/google-drive/callback`;
  const state = createGoogleOAuthState(user.id);

  const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  authUrl.searchParams.set('client_id', clientId);
  authUrl.searchParams.set('redirect_uri', redirectUri);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set(
    'scope',
    'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/userinfo.email'
  );
  authUrl.searchParams.set('access_type', 'offline');
  authUrl.searchParams.set('prompt', 'consent');
  authUrl.searchParams.set('state', state);

  return NextResponse.redirect(authUrl.toString());
}
