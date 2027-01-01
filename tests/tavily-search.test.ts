/** @jest-environment node */
const mockGetResolvedAiCredentials = jest.fn();
const mockGenerateTextWithRouting = jest.fn();

jest.mock('@/lib/ai-config', () => ({
  getResolvedAiCredentials: (...args: unknown[]) => mockGetResolvedAiCredentials(...args),
}));

jest.mock('@/lib/ai-text', () => ({
  generateTextWithRouting: (...args: unknown[]) => mockGenerateTextWithRouting(...args),
}));

import {
  buildTechNewsSearchQuery,
  decodeBasicHtmlEntities,
  determineSearchQueryWithLLM,
  isValidRewrittenSearchQuery,
} from '@/lib/agents/tools/tavily-search';

describe('Tavily search query formulation and sanitization', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetResolvedAiCredentials.mockResolvedValue({
      geminiApiKey: 'AIzaTestKey12345',
      geminiTextModel: 'gemini-3.5-flash-lite',
      geminiDraftModel: 'gemini-3.5-flash-lite',
      geminiImageModel: 'gemini-nano-banana-2.1',
      ollamaApiKey: null,
      ollamaBaseUrl: 'https://api.ollama.com',
      ollamaModel: 'gemma4:31b',
      higgsfieldKey: null,
      composioApiKey: null,
      routing: {
        reelProvider: 'local_motion',
        slideProvider: 'gemini',
        textProvider: 'gemini',
      },
    });
  });

  it('rejects LLM-drifted model version numbers and preserves valid queries', () => {
    expect(
      isValidRewrittenSearchQuery('post on new gemini 4 models', 'Google Gemini 1.5 Pro update')
    ).toBe(false);
    expect(
      isValidRewrittenSearchQuery('post on new gemini models', 'Google Gemini 1.5 Pro update')
    ).toBe(false);
    expect(
      isValidRewrittenSearchQuery('post on new gemini 4 models', 'Google Gemini 4 models release')
    ).toBe(true);
    expect(
      isValidRewrittenSearchQuery('cover claude 4.5', 'Anthropic Claude 4.5 2026')
    ).toBe(true);
  });

  it('falls back to heuristic query preserving gemini 4 when LLM hallucinates Gemini 1.5 Pro', async () => {
    mockGenerateTextWithRouting.mockResolvedValueOnce(
      '{"needed": true, "query": "Google Gemini 1.5 Pro update"}'
    );

    const heuristic = buildTechNewsSearchQuery('post on new gemini 4 models');
    expect(heuristic.toLowerCase()).toContain('gemini 4');

    const result = await determineSearchQueryWithLLM('post on new gemini 4 models', 'user-1');
    expect(result.needed).toBe(true);
    expect(result.query.toLowerCase()).toContain('gemini 4');
    expect(result.query).not.toContain('1.5');
  });

  it('decodes HTML character entities in search result titles', () => {
    expect(
      decodeBasicHtmlEntities("Gemini Apps&#39; release updates &amp; improvements")
    ).toBe("Gemini Apps' release updates & improvements");
  });
});
