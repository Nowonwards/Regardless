import { NextRequest, NextResponse } from 'next/server';
import {
  isGoogleOAuthConfigured,
  saveUserGoogleDriveConfig,
  verifyGoogleOAuthState,
} from '@/lib/storage/google-drive';

export const dynamic = 'force-dynamic';

/**
 * Handles Google OAuth callback, exchanges the authorization code for tokens,
 * verifies Drive API access, and stores credentials on UserStorageSetting.
 */
export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const origin = url.origin;
  const errorParam = url.searchParams.get('error');
  const code = url.searchParams.get('code');
  const stateParam = url.searchParams.get('state') || '';

  const redirectWithError = (reason: string) =>
    NextResponse.redirect(
      `${origin}/storage?setup=1&drive=error&reason=${encodeURIComponent(reason)}`
    );

  if (errorParam) {
    return redirectWithError(errorParam);
  }

  if (!code || !stateParam) {
    return redirectWithError('missing_oauth_parameters');
  }

  const verifiedState = verifyGoogleOAuthState(stateParam);
  if (!verifiedState?.userId) {
    return redirectWithError('invalid_or_expired_oauth_state');
  }

  if (!isGoogleOAuthConfigured()) {
    return redirectWithError('google_oauth_not_configured');
  }

  const clientId = process.env.GOOGLE_CLIENT_ID!.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET!.trim();
  const redirectUri = `${origin}/api/settings/storage/google-drive/callback`;

  try {
    const tokenBody = new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    });

    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: tokenBody.toString(),
      signal: AbortSignal.timeout(15000),
    });

    const tokenData = await tokenRes.json().catch(() => ({}));
    if (!tokenRes.ok || !tokenData?.access_token) {
      return redirectWithError(tokenData?.error || 'token_exchange_failed');
    }

    if (!tokenData.refresh_token) {
      return redirectWithError('missing_refresh_token');
    }

    const accessToken = String(tokenData.access_token);
    const expiresInSec =
      typeof tokenData.expires_in === 'number' ? tokenData.expires_in : 3600;
    const tokenExpiry = new Date(Date.now() + expiresInSec * 1000);

    let email: string | null = null;
    try {
      const aboutRes = await fetch(
        'https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)',
        {
          headers: { Authorization: `Bearer ${accessToken}` },
          signal: AbortSignal.timeout(10000),
        }
      );
      if (aboutRes.ok) {
        const aboutData = await aboutRes.json();
        if (typeof aboutData?.user?.emailAddress === 'string') {
          email = aboutData.user.emailAddress;
        }
      }
    } catch {
      // Non-fatal if user email lookup fails
    }

    await saveUserGoogleDriveConfig(verifiedState.userId, {
      clientId,
      clientSecret,
      refreshToken: String(tokenData.refresh_token),
      accessToken,
      tokenExpiry,
      email,
    });

    return NextResponse.redirect(`${origin}/storage?setup=1&drive=connected`);
  } catch (err) {
    console.error('[GoogleDrive OAuth callback] Error:', err);
    return redirectWithError('callback_failed');
  }
}
