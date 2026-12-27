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

const RawCritiqueResponseSchema = z.object({
  overallScore: z.number().min(0).max(100).optional(),
  factualAccuracy: z.number().min(0).max(100).default(70),
  promptRelevance: z.number().min(0).max(100).default(75),
  sourceGrounding: z.number().min(0).max(100).default(70),
  platformFit: z.number().min(0).max(100).default(80),
  summary: z.string().default('Critique completed.'),
  claims: z.array(CritiqueClaimSchema).default([]),
  issues: z.array(CritiqueIssueSchema).default([]),
});

function clampScore(value: unknown, fallback = 70): number {
  const num = typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  return Math.max(0, Math.min(100, Math.round(num)));
}

function extractJsonObject(raw: string): string | null {
  if (!raw) return null;
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  const candidate = (fenced ? fenced[1] : raw).trim();
  const match = candidate.match(/\{[\s\S]*\}/);
  return match ? match[0] : null;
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
  // Ensure any version/number token in the query actually appears in the draft (no hallucinated downgrades like "1.5")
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
    const sourceContext =
      baseSources.length > 0
        ? formatGroundingSourcesForPrompt(baseSources)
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
        maxOutputTokens: 200,
      }
    );

    const jsonStr = extractJsonObject(raw);
    if (jsonStr) {
      const parsed = JSON.parse(jsonStr);
      if (Array.isArray(parsed?.queries)) {
        queries = parsed.queries
          .filter((q: unknown): q is string => typeof q === 'string' && q.trim().length >= 3)
          .map((q: string) => q.trim())
          .filter((q: string) => isSafeVerificationQuery(draftSummary, q))
          .slice(0, 2);
      }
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

  const mergedSources = deduplicateSources([
    ...baseSources,
    ...fetchedResults.flat(),
  ]);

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

  const sourcesBlock =
    verifiedSources.length > 0
      ? formatGroundingSourcesForPrompt(verifiedSources)
      : 'No external web sources available. Mark specific unverified stats/dates/benchmarks as UNSUPPORTED rather than guessing.';

  const systemPrompt = `You are a rigorous editorial fact-checker and social media quality critic for Regardless.
Audit the draft post against:
1. factualAccuracy (0-100): Are stated facts, version numbers, benchmarks, dates, prices, and technical claims true and free of contradictions against the sources?
2. promptRelevance (0-100): Does the draft directly address the user's original prompt / title without drifting off-topic?
3. sourceGrounding (0-100): How well are concrete factual claims backed by the Verified Grounding Sources? (If no sources exist and the post is general advice/opinion without invented numbers, score ~75; if it invents specific stats with no source, score lower.)
4. platformFit (0-100): Does the post follow native ${spec.name} format rules?
   - Allowed formats: ${spec.allowedFormats.join(', ')} (current: ${content.format})
   - Max copy length: ${spec.maxCaptionChars} chars (current: ${(content.caption || '').length})
   - Max hashtags: ${spec.maxHashtags} (current: ${(content.hashtags || []).length})
   - ${spec.promptGuidance}

Extract concrete factual claims (up to 8) and label each:
- "VERIFIED": Directly supported by a provided source (include matching sourceUrl).
- "UNSUPPORTED": Not contradicted, but not explicitly confirmed by the provided sources.
- "CONTRADICTED": Directly conflicts with a provided source or contains an impossible/hallucinated detail.

Respond ONLY with valid JSON:
{
  "overallScore": 84,
  "factualAccuracy": 86,
  "promptRelevance": 92,
  "sourceGrounding": 78,
  "platformFit": 85,
  "summary": "1-2 sentence overall assessment.",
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
      }
    );

    const jsonStr = extractJsonObject(rawResponse);
    if (!jsonStr) {
      throw new Error('Critic response did not contain JSON');
    }

    const parsedRaw = JSON.parse(jsonStr);
    const validated = RawCritiqueResponseSchema.safeParse(parsedRaw);
    if (!validated.success) {
      throw new Error('Critic JSON failed schema validation');
    }

    const d = validated.data;
    const factualAccuracy = clampScore(d.factualAccuracy, 75);
    const promptRelevance = clampScore(d.promptRelevance, 75);
    const sourceGrounding = clampScore(d.sourceGrounding, verifiedSources.length > 0 ? 70 : 65);
    const platformFit = clampScore(d.platformFit, 80);
    const computedOverall = Math.round(
      factualAccuracy * 0.35 +
        promptRelevance * 0.25 +
        sourceGrounding * 0.25 +
        platformFit * 0.15
    );
    const overallScore = clampScore(
      typeof d.overallScore === 'number' ? Math.round((d.overallScore + computedOverall) / 2) : computedOverall,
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
      claims,
      issues,
      verifiedSources,
      ...(extraVerificationQueries.length > 0 ? { extraVerificationQueries } : {}),
      checkedAt: new Date().toISOString(),
    };
  } catch (err) {
    console.warn('[Critic] Critique LLM evaluation fell back to heuristic result:', err);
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
    const overallScore = Math.round((75 * 0.35) + (80 * 0.25) + (sourceGrounding * 0.25) + (platformFit * 0.15));

    return {
      overallScore,
      factualAccuracy: 75,
      promptRelevance: 80,
      sourceGrounding,
      platformFit,
      verdict: 'NEEDS_REVISION',
      summary: 'Automated fact-check could not finish full claim analysis; platform checks completed.',
      claims: [],
      issues: platformIssues,
      verifiedSources,
      ...(extraVerificationQueries.length > 0 ? { extraVerificationQueries } : {}),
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
  const { title, content, critique, platform, userPrompt, aiCreds, userId } = params;
  const flaggedClaims = critique.claims.filter(
    (c) => c.status === 'CONTRADICTED' || c.status === 'UNSUPPORTED'
  );
  const flaggedIssues = critique.issues.filter(
    (i) => i.severity === 'high' || i.severity === 'medium'
  );

  const sources = deduplicateSources(
    critique.verifiedSources.length > 0 ? critique.verifiedSources : content.sources || []
  );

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
          .map((i) => `- [${i.severity.toUpperCase()}/${i.category}] (${i.location}) ${i.message} -> Fix: ${i.suggestion}`)
          .join('\n')
    );
  }

  const systemPrompt = `${DRAFT_GENERATION_SYSTEM_PROMPT(platform, content.format, content.creativeDirection)}

CRITICAL FACT-CHECK REVISION TASK:
You are correcting an existing draft based on an automated fact-check critique.
- Fix EVERY contradicted or unsupported claim using ONLY verified facts from the provided sources.
- Remove or clearly soften any statistic, date, benchmark, or pricing figure that is NOT backed by the sources.
- Keep the exact same post format ("${content.format}"), creativeDirection, and number of slides/beats (where valid).
- Output strictly valid JSON matching the exact PostContent schema.`;

  const userMessage = `${userPrompt ? `Original User Prompt: "${userPrompt}"\n\n` : ''}Current Post Draft JSON:
${JSON.stringify(
  {
    format: content.format,
    slides: content.slides.map((s) => ({
      ...s,
      // Keep URLs intact only if present; LLM focuses on text accuracy
    })),
    caption: content.caption,
    hashtags: content.hashtags,
    altTexts: content.altTexts,
    ...(content.reel ? { reel: content.reel } : {}),
  },
  null,
  2
)}

${revisionInstructions.join('\n\n') || 'Tighten factual accuracy and platform fit.'}

${sources.length > 0 ? formatGroundingSourcesForPrompt(sources) : 'No external sources provided — avoid specific unverified numbers.'}`;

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
    }
  );

  const jsonStr = extractJsonObject(rawResponse);
  if (!jsonStr) {
    throw new Error('Revision response did not contain valid JSON');
  }

  const parsed = JSON.parse(jsonStr) as Partial<PostContent>;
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
    caption: typeof parsed.caption === 'string' && parsed.caption.trim() ? parsed.caption : content.caption,
    hashtags: Array.isArray(parsed.hashtags) && parsed.hashtags.length > 0 ? parsed.hashtags : content.hashtags,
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
    ...(userPrompt || content.sourcePrompt ? { sourcePrompt: userPrompt || content.sourcePrompt } : {}),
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
    initialCritique.verdict === 'HIGH_RISK' ||
    initialCritique.factualAccuracy < 75 ||
    initialCritique.claims.some((c) => c.status === 'CONTRADICTED');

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
