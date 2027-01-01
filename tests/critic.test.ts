/** @jest-environment node */
const mockGenerateTextWithRouting = jest.fn();
const mockExecuteTavilySearch = jest.fn();

jest.mock('@/lib/ai-text', () => ({
  generateTextWithRouting: (...args: unknown[]) => mockGenerateTextWithRouting(...args),
}));

jest.mock('@/lib/agents/tools/tavily-search', () => {
  const actual = jest.requireActual('@/lib/agents/tools/tavily-search');
  return {
    ...actual,
    executeTavilySearch: (...args: unknown[]) => mockExecuteTavilySearch(...args),
  };
});

import {
  computeCritiqueVerdict,
  critiqueAndAutoReviseDraft,
  critiquePostDraft,
  deduplicateSources,
} from '@/lib/agents/critic';
import { ResolvedAiCredentials } from '@/lib/ai-config';
import { GroundingSource, PostContent } from '@/types';

const FAKE_CREDS: ResolvedAiCredentials = {
  geminiApiKey: 'test-key',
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
};

const BASE_SOURCES: GroundingSource[] = [
  {
    title: 'Official Release Notes',
    url: 'https://example.com/release',
    content: 'The release improves latency by 2x and supports 1M context tokens.',
    publishedDate: '2026-12-01',
  },
];

const SAMPLE_DRAFT: PostContent = {
  format: 'carousel',
  slides: [
    {
      id: 'slide-1',
      type: 'mixed',
      headline: 'Release boosts latency by 10x',
      body: 'And adds 1M context window support.',
      order: 1,
    },
  ],
  caption: 'Big update: 10x faster latency and 1M context tokens.',
  hashtags: ['#ai', '#release'],
  altTexts: ['Release boosts latency'],
  sources: BASE_SOURCES,
};

describe('Post critique and fact-verification engine', () => {
  const originalTavilyKey = process.env.TAVILY_API_KEY;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.TAVILY_API_KEY = 'tvly-test-key';
  });

  afterAll(() => {
    process.env.TAVILY_API_KEY = originalTavilyKey;
  });

  it('enforces deterministic verdict guardrails when claims are contradicted', () => {
    expect(
      computeCritiqueVerdict({
        overallScore: 90,
        factualAccuracy: 92,
        promptRelevance: 90,
        claims: [
          {
            claim: '10x faster latency',
            location: 'Slide 1',
            status: 'CONTRADICTED',
            sourceUrl: 'https://example.com/release',
            note: 'Source states 2x, not 10x.',
          },
        ],
      })
    ).toBe('HIGH_RISK');

    expect(
      computeCritiqueVerdict({
        overallScore: 86,
        factualAccuracy: 88,
        promptRelevance: 90,
        claims: [
          {
            claim: '2x faster latency',
            location: 'Slide 1',
            status: 'VERIFIED',
            sourceUrl: 'https://example.com/release',
            note: 'Confirmed by release notes.',
          },
        ],
      })
    ).toBe('PASS');

    expect(
      computeCritiqueVerdict({
        overallScore: 76,
        factualAccuracy: 78,
        promptRelevance: 82,
        claims: [],
      })
    ).toBe('NEEDS_REVISION');
  });

  it('deduplicates grounding sources by normalized URL', () => {
    const deduped = deduplicateSources([
      BASE_SOURCES[0],
      {
        title: 'Duplicate',
        url: 'https://example.com/release/',
        content: 'Duplicate entry',
      },
      {
        title: 'Second',
        url: 'https://example.com/docs',
        content: 'Additional details',
      },
    ]);
    expect(deduped).toHaveLength(2);
    expect(deduped[1].url).toBe('https://example.com/docs');
  });

  it('runs extra Tavily verification search and merges deduplicated sources', async () => {
    mockGenerateTextWithRouting
      .mockResolvedValueOnce(JSON.stringify({ queries: ['official release latency benchmark'] }))
      .mockResolvedValueOnce(
        JSON.stringify({
          overallScore: 88,
          factualAccuracy: 90,
          promptRelevance: 88,
          sourceGrounding: 86,
          platformFit: 88,
          summary: 'Well grounded.',
          claims: [
            {
              claim: '1M context window support',
              location: 'Slide 1',
              status: 'VERIFIED',
              sourceUrl: 'https://example.com/release',
              note: 'Matches release notes.',
            },
          ],
          issues: [],
        })
      );

    mockExecuteTavilySearch.mockResolvedValueOnce({
      query: 'official release latency benchmark',
      results: [
        {
          title: 'Release Duplicate',
          url: 'https://example.com/release/',
          content: 'Already seen',
        },
        {
          title: 'Independent Benchmark',
          url: 'https://bench.example.com/report',
          content: 'Verified 2x latency reduction.',
        },
      ],
    });

    const critique = await critiquePostDraft({
      title: 'Release Breakdown',
      content: SAMPLE_DRAFT,
      platform: 'INSTAGRAM',
      userPrompt: 'Summarize the official release notes',
      existingSources: BASE_SOURCES,
      aiCreds: FAKE_CREDS,
      userId: 'user-1',
      enableExtraSearch: true,
    });

    expect(mockExecuteTavilySearch).toHaveBeenCalledTimes(1);
    expect(critique.verifiedSources).toHaveLength(2);
    expect(critique.extraVerificationQueries).toEqual(['official release latency benchmark']);
    expect(critique.verdict).toBe('PASS');
  });

  it('auto-revises once and re-scores when initial critique finds a contradicted claim', async () => {
    process.env.TAVILY_API_KEY = '';
    mockGenerateTextWithRouting
      // 1. Initial critique (HIGH_RISK due to contradicted 10x claim)
      .mockResolvedValueOnce(
        JSON.stringify({
          overallScore: 52,
          factualAccuracy: 45,
          promptRelevance: 85,
          sourceGrounding: 50,
          platformFit: 82,
          summary: 'Latency figure contradicts release notes.',
          claims: [
            {
              claim: '10x faster latency',
              location: 'Slide 1',
              status: 'CONTRADICTED',
              sourceUrl: 'https://example.com/release',
              note: 'Release notes report 2x, not 10x.',
            },
          ],
          issues: [
            {
              severity: 'high',
              category: 'accuracy',
              location: 'Slide 1',
              message: '10x latency claim is incorrect.',
              suggestion: 'Change 10x to 2x.',
            },
          ],
        })
      )
      // 2. Revision pass fixing 10x -> 2x
      .mockResolvedValueOnce(
        JSON.stringify({
          format: 'carousel',
          slides: [
            {
              id: 'slide-1',
              type: 'mixed',
              headline: 'Release boosts latency by 2x',
              body: 'And adds 1M context window support.',
              order: 1,
            },
          ],
          caption: 'Big update: 2x faster latency and 1M context tokens.',
          hashtags: ['#ai', '#release'],
          altTexts: ['Release boosts latency by 2x'],
        })
      )
      // 3. Re-score after auto-revision
      .mockResolvedValueOnce(
        JSON.stringify({
          overallScore: 91,
          factualAccuracy: 94,
          promptRelevance: 90,
          sourceGrounding: 92,
          platformFit: 88,
          summary: 'All claims now match verified sources.',
          claims: [
            {
              claim: '2x faster latency',
              location: 'Slide 1',
              status: 'VERIFIED',
              sourceUrl: 'https://example.com/release',
              note: 'Matches official release notes.',
            },
          ],
          issues: [],
        })
      );

    const result = await critiqueAndAutoReviseDraft({
      title: 'Release Breakdown',
      content: SAMPLE_DRAFT,
      platform: 'INSTAGRAM',
      userPrompt: 'Summarize the official release notes',
      existingSources: BASE_SOURCES,
      aiCreds: FAKE_CREDS,
      userId: 'user-1',
    });

    expect(result.autoRevised).toBe(true);
    expect(result.critique.autoRevised).toBe(true);
    expect(result.critique.verdict).toBe('PASS');
    expect(result.content.slides[0].headline).toBe('Release boosts latency by 2x');
    expect(result.content.caption).toContain('2x faster latency');
    expect(mockGenerateTextWithRouting).toHaveBeenCalledTimes(3);
  });

  it('does NOT auto-revise when initial critique passes', async () => {
    process.env.TAVILY_API_KEY = '';
    mockGenerateTextWithRouting.mockResolvedValueOnce(
      JSON.stringify({
        overallScore: 88,
        factualAccuracy: 90,
        promptRelevance: 90,
        sourceGrounding: 86,
        platformFit: 86,
        summary: 'Accurate and on-topic.',
        claims: [],
        issues: [],
      })
    );

    const result = await critiqueAndAutoReviseDraft({
      title: 'Release Breakdown',
      content: SAMPLE_DRAFT,
      platform: 'INSTAGRAM',
      existingSources: BASE_SOURCES,
      aiCreds: FAKE_CREDS,
      userId: 'user-1',
    });

    expect(result.autoRevised).toBe(false);
    expect(result.critique.verdict).toBe('PASS');
    expect(mockGenerateTextWithRouting).toHaveBeenCalledTimes(1);
  });

  it('marks genuine malformed JSON as incomplete with clear reason', async () => {
    process.env.TAVILY_API_KEY = '';
    mockGenerateTextWithRouting.mockResolvedValueOnce('Sorry, I cannot output JSON right now.');

    const critique = await critiquePostDraft({
      title: 'Release Breakdown',
      content: {
        ...SAMPLE_DRAFT,
        hashtags: ['#1', '#2', '#3', '#4', '#5', '#6'],
      },
      platform: 'LINKEDIN',
      existingSources: BASE_SOURCES,
      aiCreds: FAKE_CREDS,
      userId: 'user-1',
    });

    expect(critique.incomplete).toBe(true);
    expect(critique.incompleteReason).toBeTruthy();
    expect(critique.verdict).toBe('NEEDS_REVISION');
    expect(critique.issues.some((i) => i.category === 'platform_fit')).toBe(true);
    expect(critique.verifiedSources).toHaveLength(1);
    expect(mockGenerateTextWithRouting).toHaveBeenCalledWith(
      expect.any(Array),
      FAKE_CREDS,
      expect.objectContaining({ responseMimeType: 'application/json' })
    );
  });

  it('tolerantly parses trailing commas, null notes, string scores, lowercase enums, and dimensionReasons', async () => {
    process.env.TAVILY_API_KEY = '';
    mockGenerateTextWithRouting.mockResolvedValueOnce(`\`\`\`json
{
  "overallScore": "93",
  "factualAccuracy": "95",
  "promptRelevance": "94",
  "sourceGrounding": "90",
  "platformFit": "92",
  "summary": "Accurate workflow guide with no fabricated stats.",
  "dimensionReasons": {
    "factualAccuracy": "All product details match official docs.",
    "promptRelevance": "Directly answers the URL-to-carousel prompt.",
    "sourceGrounding": "Backed by attached release documentation.",
    "platformFit": "Fits Instagram carousel copy and hashtag limits.",
  },
  "claims": [
    {
      "claim": "Supports 1M context tokens",
      "location": "Slide 1",
      "status": "verified",
      "sourceUrl": "https://example.com/release",
      "note": null,
    },
  ],
  "issues": null,
}
\`\`\``);

    const critique = await critiquePostDraft({
      title: 'Release Breakdown',
      content: SAMPLE_DRAFT,
      platform: 'INSTAGRAM',
      existingSources: BASE_SOURCES,
      aiCreds: FAKE_CREDS,
      userId: 'user-1',
    });

    expect(critique.incomplete).toBe(false);
    expect(critique.verdict).toBe('PASS');
    expect(critique.overallScore).toBe(93);
    expect(critique.factualAccuracy).toBe(95);
    expect(critique.claims).toHaveLength(1);
    expect(critique.claims[0].status).toBe('VERIFIED');
    expect(critique.claims[0].note).toBe('');
    expect(critique.dimensionReasons?.factualAccuracy).toContain('official docs');
  });
});
