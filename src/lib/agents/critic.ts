import { z } from 'zod';
import { generateTextWithRouting } from '@/lib/ai-text';
import { ResolvedAiCredentials } from '@/lib/ai-config';
import {
  executeTavilySearch,
  formatGroundingSourcesForPrompt,
} from '@/lib/agents/tools/tavily-search';
import { DRAFT_GENERATION_SYSTEM_PROMPT } from '@/lib/agents/prompts';
import { getPlatformSpec } from '@/lib/platform-specs';
import { parseCreativeDirection } from '@/lib/creative-direction';
import type {
  ClaimStatus,
  CritiqueClaim,
  CritiqueIssue,
  CritiqueVerdict,
  GroundingSource,
  Platform,
  PostContent,
  PostCritique,
} from '@/types';

const CritiqueClaimSchema = z.object({
  claim: z.string().min(1),
  location: z.string().default('post'),
  status: z.enum(['VERIFIED', 'UNSUPPORTED', 'CONTRADICTED']).default('UNSUPPORTED'),
  sourceUrl: z.string().nullable().optional(),
  note: z.string().default(''),
});

const CritiqueIssueSchema = z.object({
  severity: z.enum(['high', 'medium', 'low']).default('medium'),
  category: z.enum(['accuracy', 'relevance', 'grounding', 'platform_fit']).default('accuracy'),
  location: z.string().default('post'),
  message: z.string().min(1),
  suggestion: z.string().default(''),
});

const DimensionReasonsSchema = z
  .object({
    factualAccuracy: z.string().optional(),
    promptRelevance: z.string().optional(),
    sourceGrounding: z.string().optional(),
    platformFit: z.string().optional(),
  })
  .optional();

const RawCritiqueResponseSchema = z.object({
  overallScore: z.number().min(0).max(100).optional(),
  factualAccuracy: z.number().min(0).max(100).default(85),
  promptRelevance: z.number().min(0).max(100).default(85),
  sourceGrounding: z.number().min(0).max(100).default(80),
  platformFit: z.number().min(0).max(100).default(85),
  summary: z.string().default('Critique completed.'),
  dimensionReasons: DimensionReasonsSchema,
  claims: z.array(CritiqueClaimSchema).default([]),
  issues: z.array(CritiqueIssueSchema).default([]),
});

function clampScore(value: unknown, fallback = 85): number {
  const num = typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  return Math.max(0, Math.min(100, Math.round(num)));
}

function coerceNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const parsed = parseFloat(value.replace(/[^0-9.\-]/g, ''));
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
}

function coerceOptionalString(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function normalizeClaimStatus(value: unknown): ClaimStatus {
  const upper = String(value || '').trim().toUpperCase();
  if (upper === 'VERIFIED' || upper === 'SUPPORTED' || upper === 'TRUE') return 'VERIFIED';
  if (upper === 'CONTRADICTED' || upper === 'FALSE' || upper === 'INCORRECT') return 'CONTRADICTED';
  return 'UNSUPPORTED';
}

function normalizeIssueSeverity(value: unknown): 'high' | 'medium' | 'low' {
  const lower = String(value || '').trim().toLowerCase();
  if (lower === 'high' || lower === 'critical' || lower === 'error') return 'high';
  if (lower === 'low' || lower === 'minor' || lower === 'info') return 'low';
  return 'medium';
}

function normalizeIssueCategory(
  value: unknown
): 'accuracy' | 'relevance' | 'grounding' | 'platform_fit' {
  const normalized = String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
  if (normalized.includes('relev')) return 'relevance';
  if (normalized.includes('ground') || normalized.includes('source')) return 'grounding';
  if (normalized.includes('platform') || normalized.includes('format') || normalized.includes('fit')) {
    return 'platform_fit';
  }
  return 'accuracy';
}

function extractJsonObject(raw: string): string | null {
  if (!raw) return null;
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  const candidate = (fenced ? fenced[1] : raw).trim();
  const match = candidate.match(/\{[\s\S]*\}/);
  return match ? match[0] : null;
}

/**
 * Extracts and parses a JSON object tolerantly, stripping trailing commas if needed.
 */
export function parseJsonLenient(raw: string): Record<string, unknown> | null {
  const jsonStr = extractJsonObject(raw);
  if (!jsonStr) return null;

  try {
    const parsed = JSON.parse(jsonStr);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    // Retry after removing common trailing commas before } or ]
    const cleaned = jsonStr.replace(/,\s*([}\]])/g, '$1');
    try {
      const parsed = JSON.parse(cleaned);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : null;
    } catch {
      return null;
    }
  }
}

function normalizeRawCritiquePayload(raw: Record<string, unknown>): Record<string, unknown> {
  const rawClaims = Array.isArray(raw.claims) ? raw.claims : [];
  const claims = rawClaims
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((c) => ({
      claim: typeof c.claim === 'string' && c.claim.trim() ? c.claim.trim() : '',
      location: coerceOptionalString(c.location) || 'post',
      status: normalizeClaimStatus(c.status),
      sourceUrl: coerceOptionalString(c.sourceUrl) ?? null,
      note: coerceOptionalString(c.note) || '',
    }))
    .filter((c) => c.claim.length > 0);

  const rawIssues = Array.isArray(raw.issues) ? raw.issues : [];
  const issues = rawIssues
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((issue) => ({
      severity: normalizeIssueSeverity(issue.severity),
      category: normalizeIssueCategory(issue.category),
      location: coerceOptionalString(issue.location) || 'post',
      message:
        coerceOptionalString(issue.message) ||
        coerceOptionalString(issue.issue) ||
        coerceOptionalString(issue.description) ||
        '',
      suggestion: coerceOptionalString(issue.suggestion) || coerceOptionalString(issue.fix) || '',
    }))
    .filter((issue) => issue.message.length > 0);

  const rawReasons =
    raw.dimensionReasons && typeof raw.dimensionReasons === 'object'
      ? (raw.dimensionReasons as Record<string, unknown>)
      : undefined;

  const dimensionReasons = rawReasons
    ? {
        ...(coerceOptionalString(rawReasons.factualAccuracy)
          ? { factualAccuracy: coerceOptionalString(rawReasons.factualAccuracy) }
          : {}),
        ...(coerceOptionalString(rawReasons.promptRelevance)
          ? { promptRelevance: coerceOptionalString(rawReasons.promptRelevance) }
          : {}),
        ...(coerceOptionalString(rawReasons.sourceGrounding)
          ? { sourceGrounding: coerceOptionalString(rawReasons.sourceGrounding) }
          : {}),
        ...(coerceOptionalString(rawReasons.platformFit)
          ? { platformFit: coerceOptionalString(rawReasons.platformFit) }
          : {}),
      }
    : undefined;

  return {
    overallScore: coerceNumber(raw.overallScore),
    factualAccuracy: coerceNumber(raw.factualAccuracy) ?? 85,
    promptRelevance: coerceNumber(raw.promptRelevance) ?? 85,
    sourceGrounding: coerceNumber(raw.sourceGrounding) ?? 80,
    platformFit: coerceNumber(raw.platformFit) ?? 85,
    summary: coerceOptionalString(raw.summary) || 'Critique completed.',
    ...(dimensionReasons && Object.keys(dimensionReasons).length > 0 ? { dimensionReasons } : {}),
    claims,
    issues,
  };
}

/**
 * Limits source count and snippet length so critic prompts stay concise and never truncate JSON output.
 */
export function condenseSourcesForPrompt(
  sources: GroundingSource[],
  maxCount = 8,
  maxSnippetChars = 360
): GroundingSource[] {
  return deduplicateSources(sources)
    .slice(0, maxCount)
    .map((src) => ({
      ...src,
      content:
        src.content.length > maxSnippetChars
          ? `${src.content.slice(0, maxSnippetChars - 1).trimEnd()}…`
          : src.content,
    }));
}

/**
 * Deduplicates GroundingSource arrays by normalized URL, preserving first occurrence order.
 */
export function deduplicateSources(sources: GroundingSource[]): GroundingSource[] {
  const seen = new Set<string>();
  const result: GroundingSource[] = [];
  for (const src of sources) {
    if (!src || !src.url) continue;
    const key = src.url.trim().toLowerCase().replace(/\/+$/, '');
    if (seen.has(key)) continue;
    seen.add(key);
    result.push({
      title: String(src.title || src.url).trim(),
      url: String(src.url).trim(),
      content: String(src.content || '').trim(),
      ...(typeof src.score === 'number' ? { score: src.score } : {}),
      ...(src.publishedDate ? { publishedDate: src.publishedDate } : {}),
    });
  }
  return result;
}

function summarizeDraftForCritic(title: string, content: PostContent): string {
  const parts: string[] = [`Title: ${title}`, `Format: ${content.format}`];

  if (Array.isArray(content.slides) && content.slides.length > 0) {
    parts.push('Slides:');
    content.slides.forEach((slide, idx) => {
      const headline = slide.headline || '';
      const body = slide.body || slide.text || '';
      const extra = [
        slide.kicker ? `[Kicker: ${slide.kicker}]` : '',
        slide.metricValue ? `[Metric: ${slide.metricValue} ${slide.metricLabel || ''}]` : '',
      ]
        .filter(Boolean)
        .join(' ');
      parts.push(`- Slide ${idx + 1}: ${headline} ${extra} — ${body}`.trim());
    });
  } else {
    parts.push('Slides: (none — text-only post)');
  }

  parts.push(`Caption / Copy:\n${content.caption || '(empty)'}`);

  if (Array.isArray(content.hashtags) && content.hashtags.length > 0) {
    parts.push(`Hashtags (${content.hashtags.length}): ${content.hashtags.join(' ')}`);
  }

  if (content.reel?.beats && content.reel.beats.length > 0) {
    parts.push('Reel Beats:');
    content.reel.beats.forEach((beat, idx) => {
      parts.push(
        `- Beat ${idx + 1}: Narration="${beat.narration}" | OnScreen="${beat.onscreen_text.replace(/\n/g, ' / ')}" | Source="${beat.source_url || 'none'}"`
      );
    });
  } else if (content.reel?.scenes && content.reel.scenes.length > 0) {
    parts.push('Reel Scenes:');
    content.reel.scenes.forEach((scene, idx) => {
      parts.push(
        `- Scene ${scene.sceneNumber || idx + 1}: Headline="${scene.headline}" | Narration="${scene.spokenNarration}" | OnScreen="${scene.onScreenText}"`
      );
    });
  }

  return parts.join('\n');
}

/**
 * Computes deterministic verdict guardrails from scores and claim statuses.
 */
export function computeCritiqueVerdict(params: {
  overallScore: number;
  factualAccuracy: number;
  promptRelevance: number;
  claims: CritiqueClaim[];
}): CritiqueVerdict {
  const hasContradicted = params.claims.some((c) => c.status === 'CONTRADICTED');
  if (hasContradicted || params.factualAccuracy < 65 || params.promptRelevance < 60) {
    return 'HIGH_RISK';
  }
  if (
    params.overallScore >= 80 &&
    params.factualAccuracy >= 80 &&
    params.promptRelevance >= 75
  ) {
    return 'PASS';
  }
  return 'NEEDS_REVISION';
}

function isSafeVerificationQuery(draftText: string, query: string): boolean {
  const clean = query.trim();
  if (clean.length < 3 || clean.length > 100) return false;
  const queryNums = (clean.toLowerCase().match(/\b\d+(?:\.\d+)*\b/g) || []).filter(
    (t) => !/^20\d{2}$/.test(t)
  );
  if (queryNums.length === 0) return true;
  const draftLower = draftText.toLowerCase();
  return queryNums.every((n) => draftLower.includes(n));
}

/**
 * Checks whether a draft introduces concrete factual claims not covered by existing sources,
 * and if so runs up to 2 targeted Tavily verification searches to gather corroborating evidence.
 */
export async function extractVerificationQueries(
  draftSummary: string,
  existingSources: GroundingSource[],
  aiCreds: ResolvedAiCredentials,
  userId: string
): Promise<{ mergedSources: GroundingSource[]; executedQueries: string[] }> {
  const baseSources = deduplicateSources(existingSources);
  if (!process.env.TAVILY_API_KEY) {
    return { mergedSources: baseSources, executedQueries: [] };
  }

  let queries: string[] = [];
  try {
    const condensed = condenseSourcesForPrompt(baseSources, 6, 260);
    const sourceContext =
      condensed.length > 0
        ? formatGroundingSourcesForPrompt(condensed)
        : 'No existing grounding sources.';

    const raw = await generateTextWithRouting(
      [
        {
          role: 'system',
          content: `You are a fact-checking research assistant.
Inspect the social media draft and the existing grounding sources.
Identify up to 2 concrete factual claims (numbers, benchmarks, release dates, pricing, specs, quotes, company announcements) in the draft that are NOT already explicitly verified in the existing sources.
- If all factual claims are already covered OR the draft contains only general evergreen advice/opinions, return {"queries": []}.
- Return concise 3-6 word search queries preserving exact product/model version numbers verbatim.
Respond ONLY with valid JSON: {"queries": ["query 1", "query 2"]}`,
        },
        {
          role: 'user',
          content: `${draftSummary}\n\n${sourceContext}`,
        },
      ],
      aiCreds,
      {
        userId,
        purpose: 'fast',
        temperature: 0.1,
        maxOutputTokens: 256,
        responseMimeType: 'application/json',
      }
    );

    const parsed = parseJsonLenient(raw);
    if (parsed && Array.isArray(parsed.queries)) {
      queries = parsed.queries
        .filter((q: unknown): q is string => typeof q === 'string' && q.trim().length >= 3)
        .map((q: string) => q.trim())
        .filter((q: string) => isSafeVerificationQuery(draftSummary, q))
        .slice(0, 2);
    }
  } catch (err) {
    console.warn('[Critic] Verification query extraction skipped:', err);
    return { mergedSources: baseSources, executedQueries: [] };
  }

  if (queries.length === 0) {
    return { mergedSources: baseSources, executedQueries: [] };
  }

  const fetchedResults = await Promise.all(
    queries.map(async (q) => {
      try {
        const res = await executeTavilySearch(q, {
          topic: 'general',
          maxResults: 3,
          searchDepth: 'advanced',
        });
        return res.results || [];
      } catch (err) {
        console.warn(`[Critic] Extra Tavily verification search failed for "${q}":`, err);
        return [];
      }
    })
  );

  const mergedSources = deduplicateSources([...baseSources, ...fetchedResults.flat()]);

  return { mergedSources, executedQueries: queries };
}

/**
 * Evaluates a generated post draft for factual accuracy, prompt relevance, source grounding,
 * and platform-native quality using a low-temperature structured LLM critic.
 */
export async function critiquePostDraft(params: {
  title: string;
  content: PostContent;
  platform: Platform;
  userPrompt?: string;
  existingSources?: GroundingSource[];
  aiCreds: ResolvedAiCredentials;
  userId: string;
  enableExtraSearch?: boolean;
}): Promise<PostCritique> {
  const {
    title,
    content,
    platform,
    userPrompt,
    existingSources = [],
    aiCreds,
    userId,
    enableExtraSearch = false,
  } = params;

  const spec = getPlatformSpec(platform);
  const draftSummary = summarizeDraftForCritic(title, content);
  const initialSources = deduplicateSources(
    existingSources.length > 0 ? existingSources : content.sources || []
  );

  let verifiedSources = initialSources;
  let extraVerificationQueries: string[] = [];

  if (enableExtraSearch) {
    try {
      const verification = await extractVerificationQueries(
        draftSummary,
        initialSources,
        aiCreds,
        userId
      );
      verifiedSources = verification.mergedSources;
      extraVerificationQueries = verification.executedQueries;
    } catch (err) {
      console.warn('[Critic] Extra verification step failed, continuing with saved sources:', err);
    }
  }

  const condensedSources = condenseSourcesForPrompt(verifiedSources, 8, 360);
  const sourcesBlock =
    condensedSources.length > 0
      ? formatGroundingSourcesForPrompt(condensedSources)
      : 'No external web sources available. Score general educational/workflow advice fairly if it contains no fabricated numbers, dates, or prices; mark specific unverified stats as UNSUPPORTED.';

  const systemPrompt = `You are a fair, rigorous editorial fact-checker and social media quality critic for Regardless.
Audit the draft post across 4 dimensions:
1. factualAccuracy (0-100): Are stated facts, product names, benchmarks, dates, prices, and technical claims truthful and free of contradictions?
2. promptRelevance (0-100): Does the draft directly fulfill the user's original prompt / title without drifting off-topic?
3. sourceGrounding (0-100): How well are concrete factual claims backed by the Verified Grounding Sources?
4. platformFit (0-100): Does the post follow native ${spec.name} format rules?
   - Allowed formats: ${spec.allowedFormats.join(', ')} (current: ${content.format})
   - Max copy length: ${spec.maxCaptionChars} chars (current: ${(content.caption || '').length})
   - Max hashtags: ${spec.maxHashtags} (current: ${(content.hashtags || []).length})
   - ${spec.promptGuidance}

CALIBRATED SCORING RUBRIC (IMPORTANT):
- 90-100 (Target band): Accurate, directly relevant, well-aligned with ${spec.name}, and grounded in sources (OR honest educational/workflow advice with no fabricated stats/dates/prices). Do NOT dock points below 90 merely for natural creative phrasing or editorial framing.
- 80-89 (Pass): Truthful and relevant with minor polish opportunities.
- 65-79 (Needs Review): Contains specific unsupported stats/claims, mild topic drift, or minor platform rule issues.
- Below 65 or any CONTRADICTED claim (High Risk): Contradicts a verified source or fabricates numbers/dates/pricing.

Extract up to 8 concrete factual claims (if any exist) and label each:
- "VERIFIED": Directly supported by a provided source (include matching sourceUrl).
- "UNSUPPORTED": Specific claim not explicitly confirmed by sources, but not contradicted.
- "CONTRADICTED": Directly conflicts with a provided source or contains an invented/false detail.

Provide a crisp 1-sentence reason for EACH of the 4 dimension scores inside "dimensionReasons".

Respond ONLY with valid JSON:
{
  "overallScore": 92,
  "factualAccuracy": 94,
  "promptRelevance": 95,
  "sourceGrounding": 88,
  "platformFit": 92,
  "summary": "1-2 sentence overall assessment.",
  "dimensionReasons": {
    "factualAccuracy": "1 concise sentence explaining why this post earned this accuracy score.",
    "promptRelevance": "1 concise sentence explaining how closely the post matches the prompt.",
    "sourceGrounding": "1 concise sentence explaining how claims map to attached sources.",
    "platformFit": "1 concise sentence explaining how well it fits ${spec.name} limits and format."
  },
  "claims": [
    {
      "claim": "Exact claim from the draft",
      "location": "Slide 2 | Caption | Reel Beat 3",
      "status": "VERIFIED | UNSUPPORTED | CONTRADICTED",
      "sourceUrl": "https://... or null",
      "note": "Brief reason or discrepancy"
    }
  ],
  "issues": [
    {
      "severity": "high | medium | low",
      "category": "accuracy | relevance | grounding | platform_fit",
      "location": "Slide 2 | Caption | Hashtags",
      "message": "Clear description of the issue",
      "suggestion": "Concrete fix"
    }
  ]
}`;

  const userContent = `${userPrompt ? `Original User Prompt: "${userPrompt}"\n\n` : ''}${draftSummary}\n\n${sourcesBlock}`;

  try {
    const rawResponse = await generateTextWithRouting(
      [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userContent },
      ],
      aiCreds,
      {
        userId,
        purpose: 'draft',
        temperature: 0.1,
        maxOutputTokens: 2048,
        responseMimeType: 'application/json',
      }
    );

    const rawParsed = parseJsonLenient(rawResponse);
    if (!rawParsed) {
      throw new Error('Critic response did not contain valid JSON');
    }

    const normalized = normalizeRawCritiquePayload(rawParsed);
    const validated = RawCritiqueResponseSchema.safeParse(normalized);
    if (!validated.success) {
      throw new Error('Critic JSON failed schema validation');
    }

    const d = validated.data;
    const factualAccuracy = clampScore(d.factualAccuracy, 85);
    const promptRelevance = clampScore(d.promptRelevance, 85);
    const sourceGrounding = clampScore(d.sourceGrounding, verifiedSources.length > 0 ? 80 : 75);
    const platformFit = clampScore(d.platformFit, 85);
    const computedOverall = Math.round(
      factualAccuracy * 0.35 +
        promptRelevance * 0.25 +
        sourceGrounding * 0.25 +
        platformFit * 0.15
    );
    const overallScore = clampScore(
      typeof d.overallScore === 'number'
        ? Math.round((d.overallScore + computedOverall) / 2)
        : computedOverall,
      computedOverall
    );

    const claims: CritiqueClaim[] = d.claims.slice(0, 10).map((c) => ({
      claim: c.claim,
      location: c.location,
      status: c.status as ClaimStatus,
      sourceUrl: c.sourceUrl || null,
      note: c.note,
    }));

    const issues: CritiqueIssue[] = d.issues.slice(0, 10).map((issue) => ({
      severity: issue.severity,
      category: issue.category,
      location: issue.location,
      message: issue.message,
      suggestion: issue.suggestion,
    }));

    const verdict = computeCritiqueVerdict({
      overallScore,
      factualAccuracy,
      promptRelevance,
      claims,
    });

    return {
      overallScore,
      factualAccuracy,
      promptRelevance,
      sourceGrounding,
      platformFit,
      verdict,
      summary: d.summary,
      ...(d.dimensionReasons ? { dimensionReasons: d.dimensionReasons } : {}),
      claims,
      issues,
      verifiedSources,
      ...(extraVerificationQueries.length > 0 ? { extraVerificationQueries } : {}),
      incomplete: false,
      checkedAt: new Date().toISOString(),
    };
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'Unable to parse AI critique response';
    console.warn('[Critic] Critique LLM evaluation fell back to heuristic result:', reason);
    const captionLen = (content.caption || '').length;
    const hashtagCount = (content.hashtags || []).length;
    const platformIssues: CritiqueIssue[] = [];
    if (captionLen > spec.maxCaptionChars) {
      platformIssues.push({
        severity: 'medium',
        category: 'platform_fit',
        location: 'Caption',
        message: `Copy exceeds ${spec.name} limit (${captionLen}/${spec.maxCaptionChars} chars).`,
        suggestion: `Trim copy to under ${spec.maxCaptionChars} characters.`,
      });
    }
    if (hashtagCount > spec.maxHashtags) {
      platformIssues.push({
        severity: 'low',
        category: 'platform_fit',
        location: 'Hashtags',
        message: `Too many hashtags for ${spec.name} (${hashtagCount}/${spec.maxHashtags}).`,
        suggestion: `Keep ${spec.recommendedHashtags} focused hashtags.`,
      });
    }
    const platformFit = Math.max(40, 90 - platformIssues.length * 15);
    const sourceGrounding = verifiedSources.length > 0 ? 75 : 60;
    const overallScore = Math.round(
      75 * 0.35 + 80 * 0.25 + sourceGrounding * 0.25 + platformFit * 0.15
    );

    return {
      overallScore,
      factualAccuracy: 75,
      promptRelevance: 80,
      sourceGrounding,
      platformFit,
      verdict: 'NEEDS_REVISION',
      summary:
        'Full AI claim analysis could not finish on this run — only basic platform limit checks ran. Click Re-check Facts to retry.',
      dimensionReasons: {
        factualAccuracy: 'Placeholder score because full AI claim analysis did not finish.',
        promptRelevance: 'Placeholder score because full AI claim analysis did not finish.',
        sourceGrounding:
          verifiedSources.length > 0
            ? `${verifiedSources.length} source(s) attached, awaiting full AI claim matching.`
            : 'No external sources attached.',
        platformFit:
          platformIssues.length === 0
            ? `Passes ${spec.name} copy length (${captionLen}/${spec.maxCaptionChars}) and hashtag (${hashtagCount}/${spec.maxHashtags}) checks.`
            : `${platformIssues.length} ${spec.name} limit issue(s) found.`,
      },
      claims: [],
      issues: platformIssues,
      verifiedSources,
      ...(extraVerificationQueries.length > 0 ? { extraVerificationQueries } : {}),
      incomplete: true,
      incompleteReason: reason,
      checkedAt: new Date().toISOString(),
    };
  }
}

/**
 * Revises a post draft to resolve contradicted/unsupported claims and high/medium critique issues
 * while preserving the post's format, creative direction, and verified grounding sources.
 */
export async function reviseDraftFromCritique(params: {
  title: string;
  content: PostContent;
  critique: PostCritique;
  platform: Platform;
  userPrompt?: string;
  aiCreds: ResolvedAiCredentials;
  userId: string;
}): Promise<PostContent> {
  const { content, critique, platform, userPrompt, aiCreds, userId } = params;
  const flaggedClaims = critique.claims.filter(
    (c) => c.status === 'CONTRADICTED' || c.status === 'UNSUPPORTED'
  );
  const flaggedIssues = critique.issues.filter(
    (i) => i.severity === 'high' || i.severity === 'medium'
  );

  const sources = deduplicateSources(
    critique.verifiedSources.length > 0 ? critique.verifiedSources : content.sources || []
  );
  const condensedSources = condenseSourcesForPrompt(sources, 8, 360);

  const revisionInstructions: string[] = [];
  if (flaggedClaims.length > 0) {
    revisionInstructions.push(
      'Flagged Claims to Fix:\n' +
        flaggedClaims
          .map((c) => `- [${c.status}] (${c.location}) "${c.claim}" — ${c.note}`)
          .join('\n')
    );
  }
  if (flaggedIssues.length > 0) {
    revisionInstructions.push(
      'Critique Issues to Resolve:\n' +
        flaggedIssues
          .map(
            (i) =>
              `- [${i.severity.toUpperCase()}/${i.category}] (${i.location}) ${i.message} -> Fix: ${i.suggestion}`
          )
          .join('\n')
    );
  }

  const systemPrompt = `${DRAFT_GENERATION_SYSTEM_PROMPT(platform, content.format, content.creativeDirection)}

CRITICAL FACT-CHECK REVISION TASK:
You are polishing and correcting an existing draft based on a fact-check critique.
- Fix EVERY contradicted or unsupported claim using ONLY verified facts from the provided sources.
- Remove or clearly soften any statistic, date, benchmark, or pricing figure that is NOT backed by the sources.
- Keep the exact same post format ("${content.format}"), creativeDirection, and number of slides/beats (where valid).
- Output strictly valid JSON matching the exact PostContent schema.`;

  const userMessage = `${userPrompt ? `Original User Prompt: "${userPrompt}"\n\n` : ''}Current Post Draft JSON:
${JSON.stringify(
  {
    format: content.format,
    slides: content.slides.map((s) => ({
      id: s.id,
      type: s.type,
      headline: s.headline,
      body: s.body,
      text: s.text,
      order: s.order,
      ...(s.kicker ? { kicker: s.kicker } : {}),
      ...(s.layout ? { layout: s.layout } : {}),
      ...(s.metricValue ? { metricValue: s.metricValue } : {}),
      ...(s.metricLabel ? { metricLabel: s.metricLabel } : {}),
      ...(s.bentoItems ? { bentoItems: s.bentoItems } : {}),
    })),
    caption: content.caption,
    hashtags: content.hashtags,
    altTexts: content.altTexts,
    ...(content.reel ? { reel: content.reel } : {}),
  },
  null,
  2
)}

${revisionInstructions.join('\n\n') || 'Tighten factual accuracy, clarity, and platform fit.'}

${
  condensedSources.length > 0
    ? formatGroundingSourcesForPrompt(condensedSources)
    : 'No external sources provided — avoid specific unverified numbers.'
}`;

  const rawResponse = await generateTextWithRouting(
    [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userMessage },
    ],
    aiCreds,
    {
      userId,
      purpose: 'draft',
      temperature: 0.3,
      maxOutputTokens: 4096,
      responseMimeType: 'application/json',
    }
  );

  const parsed = parseJsonLenient(rawResponse) as Partial<PostContent> | null;
  if (!parsed) {
    throw new Error('Revision response did not contain valid JSON');
  }

  const existingSlides = Array.isArray(content.slides) ? content.slides : [];
  const nextSlides =
    content.format === 'text'
      ? []
      : Array.isArray(parsed.slides) && parsed.slides.length > 0
        ? parsed.slides.map((s, idx) => ({
            ...existingSlides[idx],
            ...s,
            id: s.id || existingSlides[idx]?.id || `slide-${idx + 1}`,
            order: idx + 1,
            imageUrl: existingSlides[idx]?.imageUrl || s.imageUrl,
          }))
        : existingSlides;

  return {
    ...content,
    slides: nextSlides,
    caption:
      typeof parsed.caption === 'string' && parsed.caption.trim()
        ? parsed.caption
        : content.caption,
    hashtags:
      Array.isArray(parsed.hashtags) && parsed.hashtags.length > 0
        ? parsed.hashtags
        : content.hashtags,
    altTexts: Array.isArray(parsed.altTexts) ? parsed.altTexts : content.altTexts,
    format: content.format,
    ...(content.reel && parsed.reel
      ? {
          reel: {
            ...content.reel,
            ...parsed.reel,
            videoUrl: content.reel.videoUrl,
            localFilePath: content.reel.localFilePath,
          },
        }
      : {}),
    creativeDirection: parseCreativeDirection(content.creativeDirection),
    sources,
    ...(userPrompt || content.sourcePrompt
      ? { sourcePrompt: userPrompt || content.sourcePrompt }
      : {}),
  };
}

/**
 * Runs critique with optional extra Tavily verification, auto-revising ONCE if the draft
 * is HIGH_RISK, has any CONTRADICTED claim, or scores below 75 factualAccuracy, then re-scores.
 */
export async function critiqueAndAutoReviseDraft(params: {
  title: string;
  content: PostContent;
  platform: Platform;
  userPrompt?: string;
  existingSources?: GroundingSource[];
  aiCreds: ResolvedAiCredentials;
  userId: string;
}): Promise<{ content: PostContent; critique: PostCritique; autoRevised: boolean }> {
  const initialCritique = await critiquePostDraft({
    ...params,
    enableExtraSearch: true,
  });

  const shouldAutoRevise =
    !initialCritique.incomplete &&
    (initialCritique.verdict === 'HIGH_RISK' ||
      initialCritique.factualAccuracy < 75 ||
      initialCritique.claims.some((c) => c.status === 'CONTRADICTED'));

  if (!shouldAutoRevise) {
    const contentWithCritique: PostContent = {
      ...params.content,
      sources: initialCritique.verifiedSources,
      ...(params.userPrompt ? { sourcePrompt: params.userPrompt } : {}),
      critique: {
        ...initialCritique,
        autoRevised: false,
      },
    };
    return {
      content: contentWithCritique,
      critique: contentWithCritique.critique!,
      autoRevised: false,
    };
  }

  try {
    const revisedContent = await reviseDraftFromCritique({
      title: params.title,
      content: params.content,
      critique: initialCritique,
      platform: params.platform,
      userPrompt: params.userPrompt,
      aiCreds: params.aiCreds,
      userId: params.userId,
    });

    const reScored = await critiquePostDraft({
      title: params.title,
      content: revisedContent,
      platform: params.platform,
      userPrompt: params.userPrompt,
      existingSources: initialCritique.verifiedSources,
      aiCreds: params.aiCreds,
      userId: params.userId,
      enableExtraSearch: false,
    });

    const finalCritique: PostCritique = {
      ...reScored,
      extraVerificationQueries: initialCritique.extraVerificationQueries,
      autoRevised: true,
    };

    const finalContent: PostContent = {
      ...revisedContent,
      sources: finalCritique.verifiedSources,
      ...(params.userPrompt ? { sourcePrompt: params.userPrompt } : {}),
      critique: finalCritique,
    };

    return {
      content: finalContent,
      critique: finalCritique,
      autoRevised: true,
    };
  } catch (err) {
    console.warn('[Critic] Auto-revision failed, keeping original draft with critique flags:', err);
    const contentWithCritique: PostContent = {
      ...params.content,
      sources: initialCritique.verifiedSources,
      ...(params.userPrompt ? { sourcePrompt: params.userPrompt } : {}),
      critique: {
        ...initialCritique,
        autoRevised: false,
      },
    };
    return {
      content: contentWithCritique,
      critique: contentWithCritique.critique!,
      autoRevised: false,
    };
  }
}
