import { NextRequest, NextResponse } from 'next/server';
import { getAuthUser } from '@/lib/auth';
import { syncSinglePostAnalytics, syncUserAnalytics } from '@/lib/analytics';
import type { Platform } from '@/types';

export const dynamic = 'force-dynamic';

const VALID_PLATFORMS: Platform[] = ['INSTAGRAM', 'LINKEDIN', 'PINTEREST'];

function parsePlatformParam(raw?: string | null): Platform | undefined {
  if (!raw || raw.toLowerCase() === 'all') return undefined;
  const upper = raw.toUpperCase() as Platform;
  return VALID_PLATFORMS.includes(upper) ? upper : undefined;
}

/**
 * GET /api/analytics
 * Returns cached or live-refreshed post analytics for a single post or across all published posts.
 */
export async function GET(request: NextRequest) {
  try {
    const user = await getAuthUser();
    if (!user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const postId = searchParams.get('postId')?.trim();
    const refreshRaw = searchParams.get('refresh');
    const shouldRefresh = refreshRaw === '1' || refreshRaw === 'true';
    const platform = parsePlatformParam(searchParams.get('platform'));
    const limit = parseInt(searchParams.get('limit') || '50', 10) || 50;

    if (postId) {
      const result = await syncSinglePostAnalytics(user.id, postId, {
        forceRefresh: shouldRefresh,
      });
      if (!result) {
        return NextResponse.json({ error: 'Post not found' }, { status: 404 });
      }
      return NextResponse.json(result);
    }

    const result = await syncUserAnalytics(user.id, {
      platform,
      refresh: shouldRefresh,
      limit,
    });
    return NextResponse.json(result);
  } catch (error) {
    console.error('[/api/analytics GET]', error);
    return NextResponse.json({ error: 'Failed to load analytics' }, { status: 500 });
  }
}

/**
 * POST /api/analytics
 * Forces a live analytics refresh from Composio for one post or recent published posts.
 */
export async function POST(request: NextRequest) {
  try {
    const user = await getAuthUser();
    if (!user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = (await request.json().catch(() => ({}))) as {
      postId?: string;
      postIds?: unknown;
      platform?: string;
      limit?: number;
      forceRefresh?: unknown;
    };

    const postId = typeof body.postId === 'string' ? body.postId.trim() : '';
    if (postId) {
      const result = await syncSinglePostAnalytics(user.id, postId, {
        forceRefresh: true,
      });
      if (!result) {
        return NextResponse.json({ error: 'Post not found' }, { status: 404 });
      }
      return NextResponse.json(result);
    }

    const platform = parsePlatformParam(body.platform);
    const limit = typeof body.limit === 'number' ? body.limit : 50;
    const postIds = Array.isArray(body.postIds)
      ? Array.from(
          new Set(
            body.postIds
              .filter((id): id is string => typeof id === 'string')
              .map((id) => id.trim())
              .filter(Boolean)
          )
        ).slice(0, 50)
      : undefined;
    const forceRefresh = typeof body.forceRefresh === 'boolean' ? body.forceRefresh : true;
    const result = await syncUserAnalytics(user.id, {
      platform,
      refresh: true,
      forceRefresh,
      postIds,
      limit,
    });
    return NextResponse.json(result);
  } catch (error) {
    console.error('[/api/analytics POST]', error);
    return NextResponse.json({ error: 'Failed to refresh analytics' }, { status: 500 });
  }
}
