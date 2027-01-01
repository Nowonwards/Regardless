import { tool } from '@langchain/core/tools';
import { z } from 'zod';
import { tavily } from '@tavily/core';
import type { GroundingSource } from '@/types';

export interface TavilySearchItem extends GroundingSource {
  title: string;
  url: string;
  content: string;
  score?: number;
  publishedDate?: string;
}

export interface TavilySearchResult {
  query: string;
  answer?: string;
  results: TavilySearchItem[];
  cached?: boolean;
}

interface CacheEntry {
  data: TavilySearchResult;
  timestamp: number;
}

// Per-session search cache: sessionId -> normalized query -> CacheEntry
const sessionSearchCache = new Map<string, Map<string, CacheEntry>>();
const CACHE_TTL_MS = 1000 * 60 * 30; // 30 minutes TTL

/**
 * Normalizes query string for cache keying
 */
function normalizeQuery(query: string): string {
  return query.toLowerCase().trim().replace(/\s+/g, ' ');
}

/**
 * Retrieves cached search result if available for the given session and query
 */
export function getCachedSearchResult(sessionId: string, query: string): TavilySearchResult | null {
  if (!sessionId) return null;
  const sessionMap = sessionSearchCache.get(sessionId);
  if (!sessionMap) return null;

  const key = normalizeQuery(query);
  const entry = sessionMap.get(key);
  if (!entry) return null;

  if (Date.now() - entry.timestamp > CACHE_TTL_MS) {
    sessionMap.delete(key);
    return null;
  }

  return { ...entry.data, cached: true };
}

/**
 * Stores search results in the per-session cache
 */
export function setCachedSearchResult(sessionId: string, query: string, data: TavilySearchResult): void {
  if (!sessionId) return;
  if (!sessionSearchCache.has(sessionId)) {
    sessionSearchCache.set(sessionId, new Map());
  }

  const sessionMap = sessionSearchCache.get(sessionId)!;
  const key = normalizeQuery(query);
  sessionMap.set(key, {
    data,
    timestamp: Date.now(),
  });
}

/**
 * Clears search cache for a specific session
 */
export function clearSessionSearchCache(sessionId: string): void {
  sessionSearchCache.delete(sessionId);
}

/**
 * Core Tavily search execution function with session-level caching
 */
export async function executeTavilySearch(
  query: string,
  options?: {
    sessionId?: string;
    topic?: 'general' | 'news';
    maxResults?: number;
    searchDepth?: 'basic' | 'advanced';
    days?: number;
  }
): Promise<TavilySearchResult> {
  const apiKey = process.env.TAVILY_API_KEY;
  if (!apiKey) {
    throw new Error('TAVILY_API_KEY is not configured in environment variables');
  }

  const sessionId = options?.sessionId;
  if (sessionId) {
    const cached = getCachedSearchResult(sessionId, query);
    if (cached) {
      return cached;
    }
  }

  const client = tavily({ apiKey });

  const searchOptions: {
    topic: 'general' | 'news';
    searchDepth: 'basic' | 'advanced';
    maxResults: number;
    includeAnswer: boolean;
    days?: number;
  } = {
    topic: options?.topic || 'news',
    searchDepth: options?.searchDepth || 'basic',
    maxResults: options?.maxResults || 5,
    includeAnswer: true,
  };
  if (typeof options?.days === 'number' && Number.isFinite(options.days) && options.days >= 1) {
    searchOptions.days = Math.min(365, Math.max(1, Math.round(options.days)));
  }

  const searchResponse = await client.search(query, searchOptions);

  const formattedResult: TavilySearchResult = {
    query,
    answer: searchResponse.answer || undefined,
    results: (searchResponse.results || []).map((item) => ({
      title: decodeBasicHtmlEntities(item.title || ''),
      url: item.url,
      content: item.content,
      score: item.score,
      publishedDate: item.publishedDate,
    })),
    cached: false,
  };

  if (sessionId) {
    setCachedSearchResult(sessionId, query, formattedResult);
  }

  return formattedResult;
}

/**
 * Formats an array of GroundingSource items into a numbered markdown block
 * for injection into draft generation and fact-checking prompts.
 */
export function formatGroundingSourcesForPrompt(
  sources: GroundingSource[],
  query?: string
): string {
  if (!Array.isArray(sources) || sources.length === 0) {
    return 'No verified search results provided.';
  }

  const header = query
    ? `### Verified Grounding Sources (Query: "${query}")`
    : '### Verified Grounding Sources';

  const lines = sources.map((item, index) => {
    const parts = [`${index + 1}. **[${item.title || item.url}](${item.url})**`];
    if (item.publishedDate) {
      parts.push(`   *Published:* ${item.publishedDate}`);
    }
    if (item.content) {
      parts.push(`   *Snippet:* ${item.content}`);
    }
    return parts.join('\n');
  });

  return `${header}\n\n${lines.join('\n\n')}`.trim();
}

/**
 * Formats search results into a clean markdown block with citations for LLM prompt injection
 */
export function formatSearchResultsForPrompt(searchResult: TavilySearchResult): string {
  if (!searchResult.results || searchResult.results.length === 0) {
    return 'No verified search results found.';
  }

  let formatted = `### Verified Tech News / Live Search Results (Query: "${searchResult.query}")\n`;
  if (searchResult.cached) {
    formatted += `*(Retrieved from conversation session cache)*\n`;
  }
  if (searchResult.answer) {
    formatted += `\n**Summary:** ${searchResult.answer}\n\n`;
  }

  formatted += `**Sources & Facts:**\n`;
  searchResult.results.forEach((item, index) => {
    formatted += `${index + 1}. **[${item.title}](${item.url})**\n`;
    if (item.publishedDate) {
      formatted += `   *Published:* ${item.publishedDate}\n`;
    }
    formatted += `   *Snippet:* ${item.content}\n\n`;
  });

  return formatted.trim();
}

/**
 * LangChain Tool definition for Tavily Search (available to chat-space agent only)
 */
export const tavilySearchTool = tool(
  async ({ query, topic = 'news', maxResults = 5, sessionId }) => {
    try {
      const result = await executeTavilySearch(query, {
        topic,
        maxResults,
        sessionId,
      });
      return formatSearchResultsForPrompt(result);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Search failed';
      return `Search error for query "${query}": ${errorMessage}`;
    }
  },
  {
    name: 'tavily_search',
    description:
      'Search for latest tech news, AI developments, software releases, and verify current-event facts for ideation. Available ONLY during ideation/chat stage.',
    schema: z.object({
      query: z.string().describe('The search query focusing on tech news, AI developments, or fact verification'),
      topic: z.enum(['general', 'news']).default('news').describe('Search domain, defaults to news for current events'),
      maxResults: z.number().default(5).describe('Maximum number of search results to return'),
      sessionId: z.string().optional().describe('Chat session ID for caching results per conversation'),
    }),
  }
);

/**
 * Decodes common HTML character entities returned in third-party search titles.
 */
export function decodeBasicHtmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

function stripConversationalPrefix(message: string): string {
  let clean = message.trim();
  clean = clean.replace(/^[^a-zA-Z0-9"'`]+/, '').trim();
  clean = clean
    .replace(
      /^(let'?s|can you|please|could you|i want to|help me)\s+(create|make|write|generate|give me|propose|brainstorm|draft|post|scan)?\s+/i,
      ''
    )
    .replace(
      /^(a|an|the)?\s*(instagram|linkedin|pinterest|social media)?\s*(post|carousel|pin|ideas?|thread|content)?\s*(about|on|regarding|for|covering|focusing on)\s+/i,
      ''
    )
    .replace(
      /^(can you |please |could you )?(generate|give me|propose|brainstorm|create|suggest|come up with|find|scan)\s+(\d+\s+)?(post\s+)?(ideas?\s+)?(on|for|about)?/i,
      ''
    )
    .replace(/^(covering|focusing on|about|regarding|on)\s+/i, '')
    .trim();
  return clean;
}

function extractVersionTokens(text: string): string[] {
  const matches = text.toLowerCase().match(/\b\d+(?:\.\d+)*\b/g) || [];
  // Ignore 4-digit calendar years (e.g. 2025, 2026)
  return matches.filter((token) => !/^20\d{2}$/.test(token));
}

/**
 * Validates that an LLM-rewritten search query preserves user version numbers
 * and does not hallucinate unrequested version numbers (e.g. "Gemini 4" -> "Gemini 1.5 Pro").
 */
export function isValidRewrittenSearchQuery(
  userMessage: string,
  candidateQuery: string
): boolean {
  const cleanCandidate = candidateQuery.trim();
  if (cleanCandidate.length < 2) return false;

  const subject = stripConversationalPrefix(userMessage) || userMessage;
  const userVersions = extractVersionTokens(subject);
  const candidateVersions = extractVersionTokens(cleanCandidate);

  for (const v of userVersions) {
    const preserved = candidateVersions.some(
      (cv) => cv === v || cv.startsWith(`${v}.`)
    );
    if (!preserved) return false;
  }

  for (const cv of candidateVersions) {
    const allowed = userVersions.some(
      (v) => cv === v || cv.startsWith(`${v}.`)
    );
    if (!allowed) return false;
  }

  return true;
}

/**
 * Uses the LLM to intelligently decide whether internet search is needed and generate the single optimal search query
 */
export async function determineSearchQueryWithLLM(
  message: string,
  userId?: string
): Promise<{ needed: boolean; query: string }> {
  try {
    const systemPrompt = `You are an expert search query formulation specialist for tech news and social media ideation.
Analyze the user request and determine:
1. Is an internet search needed to gather current tech news, product launches, AI model releases, controversies, or technical facts? (Answer false ONLY if the user is merely saying greetings/thanks or asking to edit an existing idea without new facts).
2. If yes, generate the single best web search query (2 to 5 words) to find factual news, announcements, and details.
- Strip conversational words (e.g. "let's create a post about", "give me ideas for", "write a carousel on").
- Extract the core subject and entities cleanly.
- CRITICAL: NEVER change, downgrade, or "correct" product names, AI model names, or version numbers from the user's prompt. Even if a model or version number seems newer than your training data (e.g. "gemini 4", "claude 5", "gpt-6"), treat it as 100% real and preserve exact version numbers verbatim ("gemini 4" -> "Google Gemini 4 models", NEVER "Gemini 1.5 Pro").
- If the user specifies an AI model or tech product, include the creator company or product name if unambiguous.

Respond ONLY with valid JSON in this exact structure:
{"needed": true, "query": "exact search query"}`;

    const { getResolvedAiCredentials } = await import('@/lib/ai-config');
    const creds = userId ? await getResolvedAiCredentials(userId) : null;
    let raw = '';

    if (
      creds &&
      (creds.geminiApiKey || creds.ollamaApiKey || creds.composioApiKey)
    ) {
      try {
        const { generateTextWithRouting } = await import('@/lib/ai-text');
        raw = await generateTextWithRouting(
          [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: message },
          ],
          creds,
          {
            userId,
            purpose: 'fast',
            temperature: 0.1,
            maxOutputTokens: 100,
          }
        );
      } catch (llmErr) {
        console.warn('[Tavily] LLM query formulation failed:', llmErr);
      }
    } else {
      try {
        const { generateCompletion } = await import('@/lib/ollama');
        raw = await generateCompletion(
          [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: message },
          ],
          {
            apiKey: creds?.ollamaApiKey || undefined,
            host: creds?.ollamaBaseUrl,
            model: creds?.ollamaModel,
            temperature: 0.1,
            num_predict: 80,
          }
        );
      } catch (ollamaErr) {
        console.warn('[Tavily] Ollama query formulation failed:', ollamaErr);
      }
    }

    const jsonMatch = raw.match(/\{[\s\S]*?\}/);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]);
      if (typeof parsed.needed === 'boolean' && typeof parsed.query === 'string') {
        const cleanQuery = parsed.query.trim().replace(/^["']|["']$/g, '');
        if (!cleanQuery || !isValidRewrittenSearchQuery(message, cleanQuery)) {
          if (cleanQuery) {
            console.warn(
              `[Tavily] Rejected drifted LLM search query "${cleanQuery}" for prompt "${message}"; using heuristic fallback.`
            );
          }
          return {
            needed: parsed.needed,
            query: buildTechNewsSearchQuery(message),
          };
        }
        return {
          needed: parsed.needed,
          query: cleanQuery,
        };
      }
    }
  } catch (err) {
    console.warn('[Tavily] LLM query formulation failed, falling back to heuristic query:', err);
  }

  // Fallback to heuristic query
  return {
    needed: isSearchQueryNeeded(message),
    query: buildTechNewsSearchQuery(message),
  };
}

/**
 * Builds an optimal tech news query based on the user's message (Heuristic fallback)
 */
export function buildTechNewsSearchQuery(message: string): string {
  const clean = stripConversationalPrefix(message);

  if (!clean || clean.length < 5) {
    return 'latest breaking tech news AI models developer tools this week';
  }

  const lower = clean.toLowerCase();
  if (!lower.includes('news') && !lower.includes('latest') && !lower.includes('update') && !lower.includes('today')) {
    return `${clean} latest tech news`;
  }

  return clean;
}

/**
 * Heuristic to detect if a user prompt in ideation requires current events or live fact-verification
 */
export function isSearchQueryNeeded(message: string): boolean {
  // False only for short acknowledgments or pure edits
  const clean = message.trim().toLowerCase();
  if (['thanks', 'thank you', 'ok', 'okay', 'yes', 'no', 'cool', 'sounds good', 'sure'].includes(clean)) {
    return false;
  }
  return true;
}
