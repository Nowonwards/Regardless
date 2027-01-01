/**
 * Runs an async worker over an array with a bounded concurrency limit while
 * preserving the exact input order of results.
 */
export async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  if (items.length === 0) return [];
  const limit = Math.max(1, Math.min(Math.floor(concurrency) || 1, items.length));
  const results = new Array<R>(items.length);
  let nextIndex = 0;

  async function runWorker(): Promise<void> {
    while (nextIndex < items.length) {
      const current = nextIndex;
      nextIndex += 1;
      results[current] = await worker(items[current], current);
    }
  }

  const workers = Array.from({ length: limit }, () => runWorker());
  await Promise.all(workers);
  return results;
}

/**
 * Returns true when an error looks like a transient upstream failure
 * (rate limit excluding free-tier limit: 0, 502/503/504, or network timeout/reset).
 */
export function isTransientProviderError(err: unknown): boolean {
  if (!err) return false;
  const errObj = err as { name?: string; message?: string; status?: number; code?: string };
  const name = String(errObj.name || '');
  const message = String(errObj.message || err || '').toLowerCase();
  const status = typeof errObj.status === 'number' ? errObj.status : undefined;
  const code = String(errObj.code || '').toUpperCase();

  // Never retry hard quota denials (free tier limit: 0) or explicit user aborts
  if (message.includes('limit: 0') || message.includes('free tier') || message.includes('free_tier')) {
    return false;
  }
  if (name === 'AbortError' && !message.includes('timed out') && !message.includes('timeout')) {
    return false;
  }

  if (status === 429 || status === 502 || status === 503 || status === 504) {
    return true;
  }
  if (code === 'ECONNRESET' || code === 'ETIMEDOUT' || code === 'EAI_AGAIN') {
    return true;
  }
  if (name === 'TimeoutError') {
    return true;
  }

  return (
    /\b(429|502|503|504)\b/.test(message) ||
    message.includes('rate limit') ||
    message.includes('high demand') ||
    message.includes('temporarily unavailable') ||
    message.includes('econnreset') ||
    message.includes('etimedout') ||
    message.includes('timed out')
  );
}

/**
 * Retries an async operation with jittered exponential backoff for transient provider errors.
 */
export async function withTransientRetry<T>(
  fn: () => Promise<T>,
  options: { retries?: number; baseDelayMs?: number } = {}
): Promise<T> {
  const maxRetries = Math.max(0, options.retries ?? 2);
  const baseDelayMs = Math.max(10, options.baseDelayMs ?? 350);
  let attempt = 0;

  while (true) {
    try {
      return await fn();
    } catch (err) {
      if (attempt >= maxRetries || !isTransientProviderError(err)) {
        throw err;
      }
      const jitter = Math.floor(Math.random() * 120);
      const delayMs = baseDelayMs * Math.pow(2, attempt) + jitter;
      attempt += 1;
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
}
