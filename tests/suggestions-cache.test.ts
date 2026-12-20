/** @jest-environment node */
import { NextRequest } from 'next/server';
import {
  SUGGESTIONS_CACHE_TTL_MS,
  buildSuggestionsCacheKey,
  getCachedSuggestions,
  setCachedSuggestions,
  clearSuggestionsCache,
} from '@/lib/chat/suggestions-cache';

const mockGetAuthUser = jest.fn();
const mockGetResolvedAiCredentials = jest.fn();
const mockExecuteTavilySearch = jest.fn();
const mockOllamaChat = jest.fn();

jest.mock('@/lib/auth', () => ({
  getAuthUser: (...args: unknown[]) => mockGetAuthUser(...args),
}));

jest.mock('@/lib/ai-config', () => ({
  getResolvedAiCredentials: (...args: unknown[]) => mockGetResolvedAiCredentials(...args),
}));

jest.mock('@/lib/agents/tools/tavily-search', () => ({
  executeTavilySearch: (...args: unknown[]) => mockExecuteTavilySearch(...args),
}));

jest.mock('@/lib/ollama', () => ({
  createOllamaClient: jest.fn(() => ({
    chat: (...args: unknown[]) => mockOllamaChat(...args),
  })),
}));

jest.mock('@/lib/composio', () => ({
  generateGeminiText: jest.fn().mockResolvedValue(null),
}));

import { GET } from '@/app/api/chat/suggestions/route';

function makeBatch(prefix: string) {
  return [1, 2, 3, 4].map((idx) => ({
    id: `${prefix}-${idx}`,
    title: `${prefix} Title ${idx}`,
    description: `${prefix} description number ${idx}.`,
    prompt: `Write a detailed post about ${prefix} topic ${idx}.`,
  }));
}

describe('Suggestions 30-minute in-memory cache', () => {
  const originalTavilyKey = process.env.TAVILY_API_KEY;

  beforeEach(() => {
    jest.clearAllMocks();
    clearSuggestionsCache();
    process.env.TAVILY_API_KEY = 'tvly-test-key';
    mockGetAuthUser.mockResolvedValue({ id: 'user-cache-1', email: 'test@example.com' });
    mockGetResolvedAiCredentials.mockResolvedValue({
      ollamaApiKey: 'ollama-key',
      ollamaBaseUrl: 'https://api.ollama.com',
      ollamaModel: 'gemma4:31b',
      composioApiKey: null,
      routing: {
        textProvider: 'ollama',
        slideProvider: 'og_typography',
        reelProvider: 'local_motion',
      },
    });
    mockExecuteTavilySearch.mockResolvedValue({
      results: [
        { title: 'Headline One Alpha Beta Gamma' },
        { title: 'Headline Two Delta Epsilon' },
        { title: 'Headline Three Zeta Eta Theta' },
        { title: 'Headline Four Iota Kappa' },
      ],
    });
  });

  afterEach(() => {
    clearSuggestionsCache();
    if (originalTavilyKey === undefined) {
      delete process.env.TAVILY_API_KEY;
    } else {
      process.env.TAVILY_API_KEY = originalTavilyKey;
    }
  });

  it('hits within 30 minutes, expires at 30 minutes, and normalizes channel order', () => {
    const keyA = buildSuggestionsCacheKey('u1', true, 'LINKEDIN,INSTAGRAM');
    const keyB = buildSuggestionsCacheKey('u1', true, 'instagram, linkedin');
    expect(keyA).toBe(keyB);

    const t0 = 1_000_000;
    const sample = makeBatch('unit');
    setCachedSuggestions(keyA, sample, t0);

    expect(getCachedSuggestions(keyA, t0 + SUGGESTIONS_CACHE_TTL_MS - 1)).toEqual(sample);
    expect(getCachedSuggestions(keyA, t0 + SUGGESTIONS_CACHE_TTL_MS)).toBeNull();
  });

  it('serves cached suggestions on repeat GET and refreshes cache on Shuffle (exclude)', async () => {
    const initialBatch = makeBatch('Initial');
    const shuffledBatch = makeBatch('Shuffled');

    mockOllamaChat
      .mockResolvedValueOnce({
        message: { content: JSON.stringify({ suggestions: initialBatch }) },
      })
      .mockResolvedValueOnce({
        message: { content: JSON.stringify({ suggestions: shuffledBatch }) },
      });

    // 1. First request -> MISS, invokes Ollama once
    const req1 = new NextRequest(
      'http://localhost:3000/api/chat/suggestions?news=1&channels=INSTAGRAM'
    );
    const res1 = await GET(req1);
    const data1 = await res1.json();

    expect(res1.status).toBe(200);
    expect(res1.headers.get('X-Suggestions-Cache')).toBe('MISS');
    expect(data1.suggestions.map((s: any) => s.title)).toEqual(initialBatch.map((s) => s.title));
    expect(mockOllamaChat).toHaveBeenCalledTimes(1);
    expect(mockGetResolvedAiCredentials).toHaveBeenCalledTimes(1);

    // 2. Repeat request -> HIT, skips credentials/Tavily/Ollama
    const req2 = new NextRequest(
      'http://localhost:3000/api/chat/suggestions?news=1&channels=INSTAGRAM'
    );
    const res2 = await GET(req2);
    const data2 = await res2.json();

    expect(res2.status).toBe(200);
    expect(res2.headers.get('X-Suggestions-Cache')).toBe('HIT');
    expect(data2.suggestions).toEqual(data1.suggestions);
    expect(mockOllamaChat).toHaveBeenCalledTimes(1);
    expect(mockGetResolvedAiCredentials).toHaveBeenCalledTimes(1);

    // 3. Shuffle request (with exclude) -> MISS, invokes Ollama again and updates cache
    const req3 = new NextRequest(
      `http://localhost:3000/api/chat/suggestions?news=1&channels=INSTAGRAM&exclude=${encodeURIComponent(initialBatch[0].title)}`
    );
    const res3 = await GET(req3);
    const data3 = await res3.json();

    expect(res3.status).toBe(200);
    expect(res3.headers.get('X-Suggestions-Cache')).toBe('MISS');
    expect(data3.suggestions.map((s: any) => s.title)).toEqual(shuffledBatch.map((s) => s.title));
    expect(mockOllamaChat).toHaveBeenCalledTimes(2);

    // 4. Subsequent regular request -> HIT returning the newly shuffled suggestions
    const req4 = new NextRequest(
      'http://localhost:3000/api/chat/suggestions?news=1&channels=INSTAGRAM'
    );
    const res4 = await GET(req4);
    const data4 = await res4.json();

    expect(res4.headers.get('X-Suggestions-Cache')).toBe('HIT');
    expect(data4.suggestions).toEqual(data3.suggestions);
    expect(mockOllamaChat).toHaveBeenCalledTimes(2);
  });
});
