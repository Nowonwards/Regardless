/**
 * Shared client-safe constants and helpers for analytics caching.
 * Keep this module free of server-only imports so client components can reuse it.
 */

/** Default analytics cache duration: 24 hours (1 day). */
export const ANALYTICS_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

/** Maximum number of posts refreshed in a single batch sync request. */
export const MAX_REFRESH_BATCH = 25;

/**
 * Returns true when a post's cached analytics timestamp is present and newer than the TTL.
 */
export function isAnalyticsCacheFresh(
  analytics?: { fetchedAt?: string | null } | null,
  nowMs: number = Date.now(),
  ttlMs: number = ANALYTICS_CACHE_TTL_MS
): boolean {
  if (!analytics?.fetchedAt) return false;
  const fetchedMs = Date.parse(analytics.fetchedAt);
  if (isNaN(fetchedMs)) return false;
  return nowMs - fetchedMs < ttlMs;
}
