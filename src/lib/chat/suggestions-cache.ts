export const SUGGESTIONS_CACHE_TTL_MS = 30 * 60 * 1000;

export interface CachedSuggestion {
  id: string;
  title: string;
  description: string;
  prompt: string;
}

interface SuggestionsCacheEntry {
  suggestions: CachedSuggestion[];
  timestamp: number;
}

type GlobalWithSuggestionsCache = typeof globalThis & {
  __regardlessSuggestionsCache?: Map<string, SuggestionsCacheEntry>;
};

function getCacheStore(): Map<string, SuggestionsCacheEntry> {
  const g = globalThis as GlobalWithSuggestionsCache;
  if (!g.__regardlessSuggestionsCache) {
    g.__regardlessSuggestionsCache = new Map<string, SuggestionsCacheEntry>();
  }
  return g.__regardlessSuggestionsCache;
}

/**
 * Builds a normalized cache key scoped by user/client, news toggle, and channels.
 */
export function buildSuggestionsCacheKey(
  scope: string,
  isNewsEnabled: boolean,
  channels: string
): string {
  const normalizedChannels = channels
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
    .sort()
    .join(',');

  return `${scope}:${isNewsEnabled ? '1' : '0'}:${normalizedChannels}`;
}

/**
 * Returns cached suggestions if present and within the 30-minute TTL window.
 */
export function getCachedSuggestions(
  key: string,
  now: number = Date.now()
): CachedSuggestion[] | null {
  const store = getCacheStore();
  const entry = store.get(key);
  if (!entry) {
    return null;
  }

  if (now - entry.timestamp >= SUGGESTIONS_CACHE_TTL_MS) {
    store.delete(key);
    return null;
  }

  return entry.suggestions.map((item) => ({ ...item }));
}

/**
 * Stores a 4-item suggestion set in the in-memory cache with the current timestamp.
 */
export function setCachedSuggestions(
  key: string,
  suggestions: CachedSuggestion[],
  now: number = Date.now()
): void {
  const store = getCacheStore();
  store.set(key, {
    suggestions: suggestions.map((item) => ({ ...item })),
    timestamp: now,
  });
}

/**
 * Clears all cached suggestion entries (intended for unit tests).
 */
export function clearSuggestionsCache(): void {
  getCacheStore().clear();
}
