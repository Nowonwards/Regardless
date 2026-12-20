import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getAuthUser } from '@/lib/auth';
import { getResolvedAiCredentials } from '@/lib/ai-config';
import { getTextProviderOrder } from '@/lib/ai-text';
import { generateDirectGeminiText } from '@/lib/gemini';
import { executeTavilySearch } from '@/lib/agents/tools/tavily-search';
import {
  selectCuratedSuggestions,
  shuffleArray,
  SuggestionItem,
} from '@/lib/chat/suggestion-pool';
import {
  SUGGESTIONS_CACHE_TTL_MS,
  CachedSuggestion,
  buildSuggestionsCacheKey,
  getCachedSuggestions,
  setCachedSuggestions,
} from '@/lib/chat/suggestions-cache';

export const dynamic = 'force-dynamic';

const SuggestionItemSchema = z.object({
  id: z.string(),
  title: z.string().min(1).max(70),
  description: z.string().min(1).max(110),
  prompt: z.string().min(1).max(400),
});

const SuggestionsResponseSchema = z.object({
  suggestions: z.array(SuggestionItemSchema).length(4),
});

// Per-user rate limiting (20 requests per minute)
const userRateLimits = new Map<string, number[]>();
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const MAX_REQUESTS_PER_WINDOW = 20;

function isRateLimited(userId: string): boolean {
  const now = Date.now();
  const timestamps = userRateLimits.get(userId) || [];
  const valid = timestamps.filter((t) => now - t < RATE_LIMIT_WINDOW_MS);
  if (valid.length >= MAX_REQUESTS_PER_WINDOW) {
    userRateLimits.set(userId, valid);
    return true;
  }
  valid.push(now);
  userRateLimits.set(userId, valid);
  return false;
}

// In-memory 30-minute cache for Tavily headlines
let headlinesCache: { headlines: string[]; timestamp: number } | null = null;
const HEADLINES_CACHE_TTL_MS = SUGGESTIONS_CACHE_TTL_MS;

async function fetchTopHeadlines(): Promise<string[]> {
  const now = Date.now();
  if (headlinesCache && now - headlinesCache.timestamp < HEADLINES_CACHE_TTL_MS) {
    return headlinesCache.headlines;
  }

  if (!process.env.TAVILY_API_KEY) {
    return [];
  }

  try {
    const searchRes = await executeTavilySearch(
      'breaking tech news AI model releases developer software announcements this week',
      {
        topic: 'news',
        maxResults: 10,
      }
    );

    const titles = (searchRes.results || [])
      .map((r) => r.title?.trim())
      .filter((t): t is string => Boolean(t && t.length > 5));

    if (titles.length > 0) {
      headlinesCache = {
        headlines: titles,
        timestamp: now,
      };
      return titles;
    }
  } catch (err) {
    console.warn('[Suggestions] Tavily headline fetch failed:', err);
  }

  return [];
}

/**
 * Trims and sanitizes strings to hard character limits.
 */
function sanitizeItem(item: any, idx: number): SuggestionItem | null {
  if (!item || typeof item !== 'object') return null;
  const rawTitle = typeof item.title === 'string' ? item.title.trim() : '';
  const rawDesc = typeof item.description === 'string' ? item.description.trim() : '';
  const rawPrompt = typeof item.prompt === 'string' ? item.prompt.trim() : '';

  if (!rawTitle || !rawDesc || !rawPrompt) return null;

  // Clean markdown wrappers and enforce length
  const cleanTitle = rawTitle.replace(/^["'`#*]+|["'`#*]+$/g, '').slice(0, 70).trim();
  const cleanDesc = rawDesc.replace(/^["'`#*]+|["'`#*]+$/g, '').slice(0, 110).trim();
  const cleanPrompt = rawPrompt.replace(/^["'`#*]+|["'`#*]+$/g, '').slice(0, 400).trim();

  if (!cleanTitle || !cleanDesc || !cleanPrompt) return null;

  return {
    id: item.id || `gen-${Date.now()}-${idx}`,
    category: 'ai-ml',
    title: cleanTitle,
    description: cleanDesc,
    prompt: cleanPrompt,
  };
}

export async function GET(request: NextRequest) {
  try {
    const user = await getAuthUser();
    if (!user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const excludeParam = searchParams.get('exclude') || '';
    const newsParam = searchParams.get('news');
    const channelsParam = searchParams.get('channels') || 'Instagram, LinkedIn';

    // Parse and sanitize query params
    const excludeTitles = excludeParam
      .split(',')
      .map((t) => t.trim().slice(0, 100))
      .filter(Boolean)
      .slice(0, 8);

    const isNewsEnabled = newsParam === '1' || newsParam === 'true';
    const channels = channelsParam.slice(0, 80);
    const cacheKey = buildSuggestionsCacheKey(user.id, isNewsEnabled, channels);

    const shapeSuggestions = (
      items: Array<Pick<CachedSuggestion, 'id' | 'title' | 'description' | 'prompt'>>
    ): CachedSuggestion[] =>
      items.map(({ id, title, description, prompt }) => ({
        id,
        title,
        description,
        prompt,
      }));

    // Return cached suggestions immediately for non-shuffle requests within the 30m TTL
    if (excludeTitles.length === 0) {
      const cached = getCachedSuggestions(cacheKey);
      if (cached && cached.length === 4) {
        return NextResponse.json(
          { suggestions: cached },
          {
            headers: {
              'Cache-Control': 'no-store, max-age=0',
              'X-Suggestions-Cache': 'HIT',
            },
          }
        );
      }
    }

    // If rate-limited, serve curated pool immediately without LLM call (do not overwrite cache)
    if (isRateLimited(user.id)) {
      const fallback = shapeSuggestions(selectCuratedSuggestions(excludeTitles));
      return NextResponse.json(
        { suggestions: fallback },
        {
          headers: {
            'Cache-Control': 'no-store, max-age=0',
            'X-Suggestions-Cache': 'MISS',
          },
        }
      );
    }

    // Check user AI credentials
    const creds = await getResolvedAiCredentials(user.id);
    const hasTextEngine = Boolean(
      creds.geminiApiKey || creds.ollamaApiKey || creds.composioApiKey
    );

    // If live news is OFF or no AI engine is connected, cache and return curated pool directly
    if (!isNewsEnabled || !hasTextEngine) {
      const curated = shapeSuggestions(selectCuratedSuggestions(excludeTitles));
      setCachedSuggestions(cacheKey, curated);
      return NextResponse.json(
        { suggestions: curated },
        {
          headers: {
            'Cache-Control': 'no-store, max-age=0',
            'X-Suggestions-Cache': 'MISS',
          },
        }
      );
    }

    // Live news is ON: fetch Tavily headlines
    const headlines = await fetchTopHeadlines();
    if (headlines.length === 0) {
      // Tavily failed or returned no results -> cache and return curated pool
      const curated = shapeSuggestions(selectCuratedSuggestions(excludeTitles));
      setCachedSuggestions(cacheKey, curated);
      return NextResponse.json(
        { suggestions: curated },
        {
          headers: {
            'Cache-Control': 'no-store, max-age=0',
            'X-Suggestions-Cache': 'MISS',
          },
        }
      );
    }

    // Pick 6 random headlines with fresh shuffle
    const selectedHeadlines = shuffleArray(headlines).slice(0, 6);

    const systemPrompt = `You are an elite, sarcastic social media editor for a high-intensity tech, coding, and finance course.
Your brand voice is brutally honest, witty, opinionated, and allergic to corporate buzzwords.
Channels: ${channels}
Generate EXACTLY 4 distinct post suggestion cards as strict JSON.

Required Mix (all 4 must be distinct):
1. ONE news-based angle tied directly to one of the current headlines provided below.
2. ONE opinionated hot-take / debate topic (e.g. developer salaries, framework wars, senior dev leverage).
3. ONE practical how-to or evergreen coding/architecture/finance tip (e.g. Docker, Postgres, index investing, cloud bills).
4. ONE utility card for turning an external link/URL into a carousel (e.g. "Turn a news URL into a carousel" or "Turn a GitHub repo into an architecture breakdown").

Constraints:
- Do NOT repeat or paraphrase any of these recently shown titles: ${JSON.stringify(excludeTitles)}
- "title": punchy, bold title (max 65 chars).
- "description": exactly one sentence summarizing the value (max 100 chars).
- "prompt": the full prompt text sent to the chat when clicked (max 350 chars).

Output STRICTLY valid JSON with this exact structure, with no markdown code fences and no preamble:
{"suggestions":[{"id":"1","title":"...","description":"...","prompt":"..."},{"id":"2","title":"...","description":"...","prompt":"..."},{"id":"3","title":"...","description":"...","prompt":"..."},{"id":"4","title":"...","description":"...","prompt":"..."}]}`;

    const userPrompt = `Current Tech Headlines:\n${selectedHeadlines.map((h, i) => `${i + 1}. ${h}`).join('\n')}\n\nGenerate the 4 suggestions now.`;

    let rawOutput = '';
    const abortTimeout = AbortSignal.timeout(12000);
    const providerOrder = getTextProviderOrder(creds);

    try {
      for (const engine of providerOrder) {
        try {
          if (engine === 'gemini' && creds.geminiApiKey) {
            rawOutput =
              (await generateDirectGeminiText(
                [
                  { role: 'system', content: systemPrompt },
                  { role: 'user', content: userPrompt },
                ],
                {
                  apiKey: creds.geminiApiKey,
                  model: creds.geminiTextModel,
                  temperature: 0.9,
                  maxOutputTokens: 1200,
                  responseMimeType: 'application/json',
                  disableThinking: true,
                  signal: abortTimeout,
                }
              )) || '';
          } else if (engine === 'ollama' && creds.ollamaApiKey) {
            const { createOllamaClient } = await import('@/lib/ollama');
            const client = createOllamaClient(creds.ollamaBaseUrl, creds.ollamaApiKey || undefined);
            const res = (await (client as any).chat({
              model: creds.ollamaModel,
              messages: [
                { role: 'system', content: systemPrompt },
                { role: 'user', content: userPrompt },
              ],
              options: {
                temperature: 0.9,
                num_predict: 900,
              },
              think: false,
            })) as { message?: { content?: string } };
            rawOutput = res.message?.content || '';
          } else if (engine === 'composio_gemini' && creds.composioApiKey) {
            const { generateGeminiText } = await import('@/lib/composio');
            rawOutput =
              (await generateGeminiText(
                userPrompt,
                systemPrompt,
                user.id,
                creds.composioApiKey || undefined
              )) || '';
          }

          if (rawOutput) break;
        } catch (engineErr) {
          console.warn(`[Suggestions] ${engine} generation attempt failed:`, engineErr);
        }
      }
    } catch (llmErr) {
      console.warn('[Suggestions] Model generation timed out or failed:', llmErr);
    }

    // Parse model output
    let parsedSuggestions: SuggestionItem[] = [];
    if (rawOutput) {
      try {
        const jsonMatch = rawOutput.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          const parsed = JSON.parse(jsonMatch[0]);
          const rawList = Array.isArray(parsed.suggestions)
            ? parsed.suggestions
            : Array.isArray(parsed)
            ? parsed
            : [];

          const seen = new Set<string>(
            excludeTitles.map((t) => t.trim().toLowerCase())
          );

          for (let i = 0; i < rawList.length; i++) {
            const item = sanitizeItem(rawList[i], i);
            if (item) {
              const lower = item.title.toLowerCase();
              if (!seen.has(lower)) {
                seen.add(lower);
                parsedSuggestions.push(item);
              }
            }
          }
        }
      } catch (parseErr) {
        console.warn('[Suggestions] JSON parsing failed:', parseErr);
      }
    }

    // Top up from curated pool if fewer than 4 valid items were generated
    if (parsedSuggestions.length < 4) {
      const existingTitles = [
        ...excludeTitles,
        ...parsedSuggestions.map((s) => s.title),
      ];
      const needed = 4 - parsedSuggestions.length;
      const topUps = selectCuratedSuggestions(existingTitles).slice(0, needed);
      parsedSuggestions = [...parsedSuggestions, ...topUps];
    }

    // Guarantee EXACTLY 4 items
    const final4 = parsedSuggestions.slice(0, 4).map((s, idx) => ({
      id: s.id || `sug-${idx + 1}`,
      title: s.title.slice(0, 70),
      description: s.description.slice(0, 110),
      prompt: s.prompt.slice(0, 400),
    }));

    const validated = SuggestionsResponseSchema.safeParse({ suggestions: final4 });
    if (!validated.success) {
      // Fallback if schema check somehow fails
      const fallback = shapeSuggestions(selectCuratedSuggestions(excludeTitles));
      setCachedSuggestions(cacheKey, fallback);
      return NextResponse.json(
        { suggestions: fallback },
        {
          headers: {
            'Cache-Control': 'no-store, max-age=0',
            'X-Suggestions-Cache': 'MISS',
          },
        }
      );
    }

    setCachedSuggestions(cacheKey, validated.data.suggestions);
    return NextResponse.json(validated.data, {
      headers: {
        'Cache-Control': 'no-store, max-age=0',
        'X-Suggestions-Cache': 'MISS',
      },
    });
  } catch (error) {
    console.error('Suggestions route error:', error);
    // Graceful fallback to pool (uncached)
    const curated = selectCuratedSuggestions();
    return NextResponse.json(
      {
        suggestions: curated.map(({ id, title, description, prompt }) => ({
          id,
          title,
          description,
          prompt,
        })),
      },
      {
        headers: {
          'Cache-Control': 'no-store, max-age=0',
          'X-Suggestions-Cache': 'MISS',
        },
      }
    );
  }
}
