import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { fetchPlatformPostAnalytics, SupportedPlatform } from '@/lib/composio';
import {
  ANALYTICS_CACHE_TTL_MS,
  MAX_REFRESH_BATCH,
  isAnalyticsCacheFresh,
} from '@/lib/analytics-cache';
import type {
  AnalyticsSummary,
  Platform,
  PlatformAnalyticsBreakdown,
  PostAnalytics,
  PostContent,
  PostStatus,
} from '@/types';

export { ANALYTICS_CACHE_TTL_MS, MAX_REFRESH_BATCH, isAnalyticsCacheFresh };

interface PublishAttemptLike {
  status?: string;
  response?: unknown;
}

interface PostRecordLike {
  id: string;
  title: string;
  platform: Platform | string;
  status: PostStatus | string;
  publishedAt: Date | string | null;
  content: unknown;
  publishAttempts?: PublishAttemptLike[];
}

export interface PostAnalyticsRecord {
  postId: string;
  title: string;
  platform: Platform;
  status: PostStatus;
  format: string | null;
  publishedAt: Date | string | null;
  platformPostId: string | null;
  platformUrl: string | null;
  analytics: PostAnalytics | null;
  refreshed?: boolean;
  note?: string;
}

/**
 * Resolves the latest successful platform post ID and live URL from publish attempts
 * (falling back to cached values in Post.content.analytics).
 */
export function extractPublishReference(post: {
  content?: unknown;
  publishAttempts?: PublishAttemptLike[];
}): { platformPostId: string | null; platformUrl: string | null } {
  const content = (post.content || {}) as Partial<PostContent>;
  const attempts = Array.isArray(post.publishAttempts) ? post.publishAttempts : [];
  const successAttempt = attempts.find((a) => a && a.status === 'success' && a.response);

  let platformPostId: string | null = null;
  let platformUrl: string | null = null;

  if (successAttempt?.response && typeof successAttempt.response === 'object') {
    const resp = successAttempt.response as Record<string, unknown>;
    const rawId = resp.postId ?? resp.id ?? resp.pin_id;
    const rawUrl = resp.url ?? resp.permalink ?? resp.post_url ?? resp.pin_url;
    if (rawId !== undefined && rawId !== null && String(rawId).trim().length > 0) {
      platformPostId = String(rawId).trim();
    }
    if (typeof rawUrl === 'string' && rawUrl.trim().length > 0) {
      platformUrl = rawUrl.trim();
    }
  }

  if (!platformPostId && content.analytics?.platformPostId) {
    platformPostId = content.analytics.platformPostId;
  }
  if (!platformUrl && content.analytics?.platformUrl) {
    platformUrl = content.analytics.platformUrl;
  }

  return { platformPostId, platformUrl };
}

function createEmptyBreakdown(platform: Platform): PlatformAnalyticsBreakdown {
  return {
    platform,
    publishedCount: 0,
    trackedCount: 0,
    views: 0,
    likes: 0,
    comments: 0,
    shares: 0,
    saves: 0,
    clicks: 0,
    outboundClicks: 0,
  };
}

/**
 * Aggregates per-post analytics into a cross-platform summary with platform breakdowns.
 */
export function computeAnalyticsSummary(posts: PostRecordLike[]): AnalyticsSummary {
  const byPlatform: Record<Platform, PlatformAnalyticsBreakdown> = {
    INSTAGRAM: createEmptyBreakdown('INSTAGRAM'),
    LINKEDIN: createEmptyBreakdown('LINKEDIN'),
    PINTEREST: createEmptyBreakdown('PINTEREST'),
  };

  const totals = {
    views: 0,
    impressions: 0,
    reach: 0,
    likes: 0,
    comments: 0,
    shares: 0,
    saves: 0,
    clicks: 0,
    outboundClicks: 0,
  };

  let trackedPosts = 0;
  let lastSyncedAt: string | null = null;
  let lastSyncedMs = 0;

  for (const post of posts) {
    const platform = String(post.platform) as Platform;
    if (!byPlatform[platform]) continue;

    byPlatform[platform].publishedCount += 1;
    const content = (post.content || {}) as Partial<PostContent>;
    const analytics = content.analytics;
    if (!analytics) continue;

    if (analytics.fetchedAt) {
      const ms = Date.parse(analytics.fetchedAt);
      if (!isNaN(ms) && ms > lastSyncedMs) {
        lastSyncedMs = ms;
        lastSyncedAt = analytics.fetchedAt;
      }
    }

    const hasMetric =
      typeof analytics.views === 'number' ||
      typeof analytics.impressions === 'number' ||
      typeof analytics.reach === 'number' ||
      typeof analytics.likes === 'number' ||
      typeof analytics.comments === 'number' ||
      typeof analytics.shares === 'number' ||
      typeof analytics.saves === 'number' ||
      typeof analytics.clicks === 'number' ||
      typeof analytics.outboundClicks === 'number';

    if (hasMetric || analytics.source === 'live' || analytics.source === 'partial') {
      trackedPosts += 1;
      byPlatform[platform].trackedCount += 1;
    }

    const views = analytics.views ?? 0;
    const impressions = analytics.impressions ?? 0;
    const reach = analytics.reach ?? 0;
    const likes = analytics.likes ?? 0;
    const comments = analytics.comments ?? 0;
    const shares = analytics.shares ?? 0;
    const saves = analytics.saves ?? 0;
    const clicks = analytics.clicks ?? 0;
    const outboundClicks = analytics.outboundClicks ?? 0;

    totals.views += views;
    totals.impressions += impressions;
    totals.reach += reach;
    totals.likes += likes;
    totals.comments += comments;
    totals.shares += shares;
    totals.saves += saves;
    totals.clicks += clicks;
    totals.outboundClicks += outboundClicks;

    byPlatform[platform].views += views;
    byPlatform[platform].likes += likes;
    byPlatform[platform].comments += comments;
    byPlatform[platform].shares += shares;
    byPlatform[platform].saves += saves;
    byPlatform[platform].clicks += clicks;
    byPlatform[platform].outboundClicks += outboundClicks;
  }

  return {
    totalPublished: posts.length,
    trackedPosts,
    totals,
    byPlatform,
    lastSyncedAt,
  };
}

/**
 * Fetches (or returns cached) analytics for a single post and persists updates
 * into Post.content.analytics without requiring a Prisma schema migration.
 */
export async function syncSinglePostAnalytics(
  userId: string,
  postId: string,
  options?: { forceRefresh?: boolean }
): Promise<PostAnalyticsRecord | null> {
  const post = await prisma.post.findFirst({
    where: { id: postId, userId },
    include: {
      publishAttempts: { orderBy: { attemptedAt: 'desc' } },
    },
  });

  if (!post) {
    return null;
  }

  const content = (post.content || {}) as unknown as PostContent;
  const { platformPostId, platformUrl } = extractPublishReference({
    content,
    publishAttempts: post.publishAttempts,
  });

  if (post.status !== 'POSTED') {
    return {
      postId: post.id,
      title: post.title,
      platform: post.platform as Platform,
      status: post.status as PostStatus,
      format: content.format ?? null,
      publishedAt: post.publishedAt,
      platformPostId,
      platformUrl,
      analytics: content.analytics ?? null,
      refreshed: false,
      note: 'Analytics are only available for published posts.',
    };
  }

  if (!options?.forceRefresh && isAnalyticsCacheFresh(content.analytics)) {
    return {
      postId: post.id,
      title: post.title,
      platform: post.platform as Platform,
      status: post.status as PostStatus,
      format: content.format ?? null,
      publishedAt: post.publishedAt,
      platformPostId,
      platformUrl,
      analytics: content.analytics ?? null,
      refreshed: false,
    };
  }

  let analytics: PostAnalytics;
  if (!platformPostId) {
    analytics = {
      views: null,
      impressions: null,
      reach: null,
      likes: null,
      comments: null,
      shares: null,
      saves: null,
      clicks: null,
      outboundClicks: null,
      engagementRate: null,
      platformPostId: null,
      platformUrl,
      fetchedAt: new Date().toISOString(),
      source: 'unavailable',
      note: 'No platform post ID recorded for this publish attempt.',
    };
  } else {
    analytics = await fetchPlatformPostAnalytics(
      userId,
      post.platform as SupportedPlatform,
      platformPostId,
      { publishedAt: post.publishedAt, platformUrl }
    );
  }

  const updatedContent: PostContent = {
    ...content,
    analytics,
  };

  await prisma.post.update({
    where: { id: post.id },
    data: {
      content: updatedContent as unknown as Prisma.InputJsonValue,
    },
  });

  return {
    postId: post.id,
    title: post.title,
    platform: post.platform as Platform,
    status: post.status as PostStatus,
    format: content.format ?? null,
    publishedAt: post.publishedAt,
    platformPostId: analytics.platformPostId ?? platformPostId,
    platformUrl: analytics.platformUrl ?? platformUrl,
    analytics,
    refreshed: true,
  };
}

/**
 * Returns aggregate cross-platform analytics across a user's published posts,
 * optionally refreshing live metrics from Composio (capped per call to avoid rate limits).
 * When `postIds` is supplied, refresh and returned records are scoped to those posts while
 * `summary` remains untruncated across all matching published posts.
 */
export async function syncUserAnalytics(
  userId: string,
  options?: {
    platform?: Platform;
    refresh?: boolean;
    forceRefresh?: boolean;
    postIds?: string[];
    limit?: number;
  }
): Promise<{ summary: AnalyticsSummary; posts: PostAnalyticsRecord[]; refreshedCount: number }> {
  const limit = Math.min(100, Math.max(1, Number(options?.limit) || 50));
  const hasExplicitPostIds = Array.isArray(options?.postIds);
  const requestedIds = hasExplicitPostIds
    ? Array.from(new Set(options!.postIds!.map((id) => String(id).trim()).filter(Boolean)))
    : [];
  const requestedIdSet = new Set(requestedIds);
  const requestedOrder = new Map(requestedIds.map((id, order) => [id, order]));

  const where: Record<string, unknown> = {
    userId,
    status: 'POSTED' as PostStatus,
  };
  if (options?.platform) {
    where.platform = options.platform;
  }

  const posts = await prisma.post.findMany({
    where,
    orderBy: [{ publishedAt: 'desc' }, { createdAt: 'desc' }],
    include: {
      publishAttempts: { orderBy: { attemptedAt: 'desc' } },
    },
  });

  const mutablePosts = [...posts];
  let refreshedCount = 0;

  if (options?.refresh) {
    const forceRefresh = typeof options.forceRefresh === 'boolean' ? options.forceRefresh : true;
    const candidates = mutablePosts
      .map((post, idx) => {
        if (hasExplicitPostIds && !requestedIdSet.has(post.id)) {
          return null;
        }
        const content = (post.content || {}) as Partial<PostContent>;
        const stale = !isAnalyticsCacheFresh(content.analytics);
        const parsedMs = content.analytics?.fetchedAt
          ? Date.parse(content.analytics.fetchedAt)
          : NaN;
        const fetchedMs = Number.isFinite(parsedMs) ? parsedMs : 0;
        const order = hasExplicitPostIds ? (requestedOrder.get(post.id) ?? idx) : idx;
        return { idx, stale, fetchedMs, order };
      })
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null)
      .filter((entry) => forceRefresh || entry.stale)
      .sort(
        (a, b) =>
          Number(b.stale) - Number(a.stale) ||
          a.fetchedMs - b.fetchedMs ||
          a.order - b.order
      )
      .slice(0, MAX_REFRESH_BATCH);

    for (const { idx } of candidates) {
      const target = mutablePosts[idx];
      const synced = await syncSinglePostAnalytics(userId, target.id, { forceRefresh });
      if (synced?.refreshed) {
        refreshedCount += 1;
      }
      if (synced?.analytics) {
        const currentContent = (target.content || {}) as Record<string, unknown>;
        mutablePosts[idx] = {
          ...target,
          content: {
            ...currentContent,
            analytics: synced.analytics,
          } as unknown as Prisma.JsonValue,
        };
      }
    }
  }

  const postsForRecords = hasExplicitPostIds
    ? mutablePosts
        .filter((post) => requestedIdSet.has(post.id))
        .sort((a, b) => (requestedOrder.get(a.id) ?? 0) - (requestedOrder.get(b.id) ?? 0))
    : mutablePosts.slice(0, limit);

  const records: PostAnalyticsRecord[] = postsForRecords.map((post) => {
    const content = (post.content || {}) as Partial<PostContent>;
    const { platformPostId, platformUrl } = extractPublishReference({
      content,
      publishAttempts: post.publishAttempts,
    });
    return {
      postId: post.id,
      title: post.title,
      platform: post.platform as Platform,
      status: post.status as PostStatus,
      format: content.format ?? null,
      publishedAt: post.publishedAt,
      platformPostId,
      platformUrl,
      analytics: content.analytics ?? null,
    };
  });

  return {
    summary: computeAnalyticsSummary(mutablePosts),
    posts: records,
    refreshedCount,
  };
}
