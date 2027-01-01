import { PostContent } from '@/types';

export const MAX_CONCURRENT_REELS = 2;
export const REEL_STALE_TIMEOUT_MS = 5 * 60 * 1000;

interface QueuedReelJob {
  postId: string;
  run: () => Promise<void>;
}

const activePostIds = new Set<string>();
const queuedPostIds = new Set<string>();
const pendingQueue: QueuedReelJob[] = [];

function drainQueue(): void {
  while (activePostIds.size < MAX_CONCURRENT_REELS && pendingQueue.length > 0) {
    const next = pendingQueue.shift();
    if (!next) break;
    queuedPostIds.delete(next.postId);
    activePostIds.add(next.postId);

    void next
      .run()
      .catch((err) => {
        console.error('[ReelQueue] Unhandled job error for post:', next.postId, err);
      })
      .finally(() => {
        activePostIds.delete(next.postId);
        drainQueue();
      });
  }
}

/**
 * Enqueues a reel render job with bounded concurrency and per-post deduplication
 * so parallel requests cannot OOM or CPU-starve the server.
 */
export function enqueueReelRenderJob(postId: string, run: () => Promise<void>): boolean {
  if (activePostIds.has(postId) || queuedPostIds.has(postId)) {
    return false;
  }
  queuedPostIds.add(postId);
  pendingQueue.push({ postId, run });
  drainQueue();
  return true;
}

/**
 * Returns true if a reel render job for the given post is currently active or queued
 * in this process.
 */
export function isReelJobActive(postId: string): boolean {
  return activePostIds.has(postId) || queuedPostIds.has(postId);
}

/**
 * Reconciles stale `queued` / `rendering` reel statuses (e.g., after a server restart
 * or serverless runtime freeze) into an actionable `failed` state.
 */
export function reconcileStaleReelStatus(
  content: PostContent,
  postId: string,
  nowMs = Date.now(),
  staleTimeoutMs = REEL_STALE_TIMEOUT_MS
): { updated: boolean; content: PostContent } {
  const reelState = content?.assetStatus?.reel;
  if (!reelState) {
    return { updated: false, content };
  }
  if (reelState.status !== 'queued' && reelState.status !== 'rendering') {
    return { updated: false, content };
  }
  if (isReelJobActive(postId)) {
    return { updated: false, content };
  }

  const updatedAtMs = reelState.updatedAt ? Date.parse(reelState.updatedAt) : NaN;
  if (!Number.isFinite(updatedAtMs) || nowMs - updatedAtMs < staleTimeoutMs) {
    return { updated: false, content };
  }

  return {
    updated: true,
    content: {
      ...content,
      assetStatus: {
        ...(content.assetStatus || {}),
        reel: {
          status: 'failed',
          error:
            'Reel render timed out or was interrupted before finishing. Click Regenerate Reel to try again.',
          updatedAt: new Date(nowMs).toISOString(),
        },
      },
    },
  };
}
