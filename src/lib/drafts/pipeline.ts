import { prisma } from '@/lib/prisma';
import { generateTextWithRouting } from '@/lib/ai-text';
import {
  DEFAULT_GEMINI_VIDEO_MODEL,
  generateDirectGeminiImage,
  generateReelWithDirectGemini,
} from '@/lib/gemini';
import { createDraftGenerationPrompt } from '@/lib/agents/prompts';
import { generateSlideImage, generateReelWithGemini } from '@/lib/composio';
import { generateHiggsfieldSlideImage, generateReelWithHiggsfield } from '@/lib/video/higgsfield';
import { ResolvedAiCredentials } from '@/lib/ai-config';
import { buildSlideOgImageUrl, renderSlideImageBuffer } from '@/lib/og/slide-generator';
import { generateLocalReelVideo } from '@/lib/video/reel-generator';
import {
  beatsToReelScenes,
  buildBeatFallbackFromScenesOrPoints,
  parseReelScriptBeats,
} from '@/lib/video/reel-timeline';
import {
  CreativeDirection,
  SLIDE_LAYOUTS,
  SlideLayoutArchetype,
  getPlatformSlideAspectRatio,
  parseCreativeDirection,
} from '@/lib/creative-direction';
import { inferBrandAndMoodDirection } from '@/lib/brand-dna';
import { mapWithConcurrency } from '@/lib/async-utils';
import { assetExists, mirrorRemoteAssetToStorage, saveAssetFile } from '@/lib/storage/local-storage';
import { hasConnectedCloudStorage } from '@/lib/storage/provider';
import { enqueueReelRenderJob } from '@/lib/video/reel-queue';
import { enforcePlatformFormat } from '@/lib/platform-specs';
import { critiqueAndAutoReviseDraft } from '@/lib/agents/critic';
import { Platform, PostContent, PostFormat, AssetState, GroundingSource } from '@/types';
import { Prisma } from '@prisma/client';

export interface IdeaInput {
  id: string;
  title: string;
  description: string;
  platform: Platform;
  content: Record<string, unknown>;
}

export function normalizeFormat(formatStr?: string, platform?: Platform): PostFormat {
  return enforcePlatformFormat(formatStr, platform);
}

export function parseGeneratedDraft(
  response: string,
  idea: {
    title: string;
    description: string;
    hook?: string;
    angle?: string;
    keyPoints?: string[];
    hashtags?: string[];
    content?: Record<string, unknown>;
  },
  platform: Platform,
  targetFormat: PostFormat
): PostContent {
  const isSingle = targetFormat === 'single-image';
  const isReel = targetFormat === 'video';
  const isTextOnly = targetFormat === 'text';
  const isPin = targetFormat === 'pin';
  const ideaDirection = (idea.content?.creativeDirection as Partial<CreativeDirection> | undefined) || undefined;
  const ideaSources = Array.isArray(idea.content?.sources)
    ? (idea.content.sources as GroundingSource[])
    : undefined;
  const ideaSourcePrompt =
    typeof idea.content?.sourcePrompt === 'string' && idea.content.sourcePrompt.trim()
      ? idea.content.sourcePrompt.trim()
      : undefined;

  try {
    const jsonMatch = response.match(/```(?:json)?\s*([\s\S]*?)\s*```/) || [null, response];
    const raw = (jsonMatch[1] || response).trim();
    const parsed = JSON.parse(raw);
    const hasCaptionOnlyText = isTextOnly && typeof parsed.caption === 'string' && parsed.caption.trim().length > 0;
    if (hasCaptionOnlyText || (parsed.slides && Array.isArray(parsed.slides) && parsed.slides.length > 0)) {
      let rawSlides = Array.isArray(parsed.slides) ? parsed.slides : [];
      if (isTextOnly) {
        rawSlides = [];
      } else if (isSingle || isReel || isPin) {
        rawSlides = rawSlides.length > 0 ? [rawSlides[0]] : [];
      }

      const validLayouts = new Set<SlideLayoutArchetype>(SLIDE_LAYOUTS);
      const slides = rawSlides.map((s: any, idx: number) => ({
        id: s.id || `slide-${idx + 1}`,
        type: s.type || 'mixed',
        imagePrompt: s.imagePrompt || `Visual composition illustrating ${s.headline || idea.title}`,
        text: s.text || s.body || '',
        headline: s.headline || (idx === 0 ? idea.title : `Takeaway ${idx + 1}`),
        body: s.body || s.text || idea.description || '',
        order: idx + 1,
        ...(s.layout && validLayouts.has(s.layout) ? { layout: s.layout as SlideLayoutArchetype } : {}),
        ...(typeof s.kicker === 'string' && s.kicker.trim() ? { kicker: s.kicker.trim().slice(0, 48) } : {}),
        ...(typeof s.metricValue === 'string' && s.metricValue.trim()
          ? { metricValue: s.metricValue.trim().slice(0, 20) }
          : {}),
        ...(typeof s.metricLabel === 'string' && s.metricLabel.trim()
          ? { metricLabel: s.metricLabel.trim().slice(0, 64) }
          : {}),
        ...(Array.isArray(s.bentoItems) && s.bentoItems.length > 0
          ? {
              bentoItems: s.bentoItems
                .filter((b: any) => b && typeof b.label === 'string' && typeof b.value === 'string')
                .slice(0, 4)
                .map((b: any) => ({
                  label: b.label.trim().slice(0, 32),
                  value: b.value.trim().slice(0, 48),
                  ...(typeof b.detail === 'string' && b.detail.trim()
                    ? { detail: b.detail.trim().slice(0, 72) }
                    : {}),
                })),
            }
          : {}),
      }));

      const parsedDirection = inferBrandAndMoodDirection(
        `${idea.title} ${idea.description || ''}`,
        parsed.creativeDirection || ideaDirection,
        ideaDirection?.userOverrides
      );

      let reelPayload = parsed.reel;
      if (isReel && parsed.reel) {
        const validatedBeats = parseReelScriptBeats(parsed.reel.beats);
        if (validatedBeats.length > 0) {
          const existingScenes = Array.isArray(parsed.reel.scenes) ? parsed.reel.scenes : [];
          const syncedScenes =
            existingScenes.length >= validatedBeats.length
              ? existingScenes
              : beatsToReelScenes(validatedBeats, idea.title);
          reelPayload = {
            ...parsed.reel,
            beats: validatedBeats,
            scenes: syncedScenes,
          };
        }
      }

      return {
        slides,
        caption: parsed.caption || `${idea.title}\n\n${idea.description || idea.hook || ''}`,
        hashtags:
          Array.isArray(parsed.hashtags) && parsed.hashtags.length > 0
            ? parsed.hashtags
            : idea.hashtags || ['#insights', '#guide'],
        altTexts: isTextOnly
          ? []
          : Array.isArray(parsed.altTexts)
            ? parsed.altTexts
            : [slides[0]?.headline || idea.title],
        format: targetFormat,
        reel: isReel ? reelPayload : undefined,
        creativeDirection: parsedDirection,
        ...(ideaSources && ideaSources.length > 0 ? { sources: ideaSources } : {}),
        ...(ideaSourcePrompt ? { sourcePrompt: ideaSourcePrompt } : {}),
      };
    }
  } catch {
    console.warn('Fallback draft generation parsing for idea:', idea.title);
  }

  const keyPoints = Array.isArray(idea.content?.keyPoints)
    ? (idea.content.keyPoints as string[])
    : Array.isArray(idea.keyPoints)
      ? idea.keyPoints
      : [];

  const fallbackDirection = inferBrandAndMoodDirection(
    `${idea.title} ${idea.description || ''}`,
    ideaDirection,
    ideaDirection?.userOverrides
  );

  if (isTextOnly) {
    return {
      slides: [],
      caption: `${idea.title}\n\n${idea.description || idea.hook || ''}${
        keyPoints.length > 0 ? `\n\n${keyPoints.map((k) => `• ${k}`).join('\n')}` : ''
      }\n\n${(idea.hashtags || ['#tech', '#insights', '#engineering']).slice(0, 5).join(' ')}`,
      hashtags: (idea.hashtags || ['#tech', '#insights', '#engineering']).slice(0, 5),
      altTexts: [],
      format: 'text',
      creativeDirection: fallbackDirection,
      ...(ideaSources && ideaSources.length > 0 ? { sources: ideaSources } : {}),
      ...(ideaSourcePrompt ? { sourcePrompt: ideaSourcePrompt } : {}),
    };
  }

  if (isPin) {
    const pinTitle = idea.title.slice(0, 100);
    const slides = [
      {
        id: 'slide-1',
        type: 'mixed' as const,
        imagePrompt: `Vertical 2:3 Pinterest infographic visual illustrating "${pinTitle}"`,
        headline: pinTitle,
        body: idea.description || idea.hook || keyPoints.join(' • '),
        text: pinTitle,
        order: 1,
      },
    ];
    return {
      slides,
      caption: `${pinTitle}\n\n${idea.description || ''}\n\n${keyPoints
        .map((k) => `• ${k}`)
        .join('\n')}`.slice(0, 800),
      hashtags: (idea.hashtags || ['#guide', '#tips']).slice(0, 5),
      altTexts: [pinTitle],
      format: 'pin',
      creativeDirection: fallbackDirection,
      ...(ideaSources && ideaSources.length > 0 ? { sources: ideaSources } : {}),
      ...(ideaSourcePrompt ? { sourcePrompt: ideaSourcePrompt } : {}),
    };
  }

  if (isSingle) {
    const slides = [
      {
        id: 'slide-1',
        type: 'mixed' as const,
        imagePrompt: `Editorial visual graphic illustrating "${idea.title}"`,
        headline: idea.title,
        body: idea.description || idea.hook || keyPoints.join(' • '),
        text: idea.title,
        order: 1,
      },
    ];
    return {
      slides,
      caption: `${idea.title}\n\n${idea.description || ''}\n\nKey Highlights:\n${keyPoints
        .map((k) => `• ${k}`)
        .join('\n')}\n\n${(idea.hashtags || ['#insights']).join(' ')}`,
      hashtags: idea.hashtags || ['#insights'],
      altTexts: [idea.title],
      format: 'single-image',
      creativeDirection: fallbackDirection,
    };
  }

  if (isReel) {
    const fallbackBeats = buildBeatFallbackFromScenesOrPoints(idea.title, keyPoints);
    const slides = [
      {
        id: 'slide-1',
        type: 'mixed' as const,
        imagePrompt: `Vertical 9:16 video cover for "${idea.title}"`,
        headline: idea.title,
        body: idea.description || 'Short Video Breakdown',
        text: idea.title,
        order: 1,
      },
    ];
    return {
      slides,
      caption: `${idea.title}\n\n${idea.description || ''}\n\nKey Takeaways:\n${keyPoints
        .map((k) => `• ${k}`)
        .join('\n')}\n\n${(idea.hashtags || ['#reels']).join(' ')}`,
      hashtags: idea.hashtags || ['#reels'],
      altTexts: [idea.title],
      format: 'video',
      creativeDirection: fallbackDirection,
      reel: {
        durationSeconds: 30,
        scriptOverview: `Direct breakdown of ${idea.title}`,
        beats: fallbackBeats,
        scenes: beatsToReelScenes(fallbackBeats, idea.title),
      },
    };
  }

  const slides = [
    {
      id: 'slide-1',
      type: 'mixed' as const,
      imagePrompt: `Cover graphic illustrating "${idea.title}"`,
      headline: idea.title,
      body: idea.hook || idea.description || '',
      text: idea.title,
      order: 1,
    },
    ...keyPoints.map((pt: string, idx: number) => ({
      id: `slide-${idx + 2}`,
      type: 'text' as const,
      imagePrompt: `Slide visual illustrating: ${pt}`,
      headline: `Takeaway ${idx + 1}`,
      body: pt,
      text: pt,
      order: idx + 2,
    })),
  ];

  return {
    slides,
    caption: `${idea.title}\n\n${idea.hook || ''}\n\n${idea.angle || ''}\n\n${(
      idea.hashtags || ['#insights']
    ).join(' ')}`,
    hashtags: idea.hashtags || ['#insights'],
    altTexts: slides.map((s) => s.headline),
    format: platform === 'PINTEREST' ? 'pin' : 'carousel',
    creativeDirection: fallbackDirection,
  };
}

/**
 * Stage (a): Generates the structured text draft (slides copy + optional reel scenes) from the LLM.
 */
export async function generateDraftTextStage(
  ideaObj: IdeaInput,
  platform: Platform,
  targetFormat: PostFormat,
  aiCreds: ResolvedAiCredentials,
  userId: string
): Promise<PostContent> {
  const ideaContent = ideaObj.content || {};
  const ideaDirection = (ideaContent.creativeDirection as Partial<CreativeDirection> | undefined) || undefined;
  const sources = Array.isArray(ideaContent.sources)
    ? (ideaContent.sources as GroundingSource[])
    : [];
  const sourcePrompt =
    typeof ideaContent.sourcePrompt === 'string' ? ideaContent.sourcePrompt : undefined;
  const prompt = createDraftGenerationPrompt(
    {
      title: ideaObj.title,
      description: ideaObj.description,
      content: ideaContent,
      platform,
    },
    platform,
    targetFormat,
    ideaDirection,
    sources,
    sourcePrompt
  );

  try {
    const rawText = await generateTextWithRouting(prompt, aiCreds, {
      userId,
      purpose: 'draft',
      temperature: 0.7,
    });

    const parsed = parseGeneratedDraft(rawText || '', ideaObj, platform, targetFormat);
    if (sources.length > 0 && !parsed.sources) {
      parsed.sources = sources;
    }
    if (sourcePrompt && !parsed.sourcePrompt) {
      parsed.sourcePrompt = sourcePrompt;
    }
    return parsed;
  } catch (genError) {
    console.warn('Draft generation LLM call failed, using structured fallback:', genError);
    const fallback = parseGeneratedDraft('', ideaObj, platform, targetFormat);
    if (sources.length > 0 && !fallback.sources) {
      fallback.sources = sources;
    }
    if (sourcePrompt && !fallback.sourcePrompt) {
      fallback.sourcePrompt = sourcePrompt;
    }
    return fallback;
  }
}

/**
 * Stage (b2): Fact-checks & critiques the text draft against the original prompt and
 * verified Tavily sources (plus optional targeted verification searches), auto-revising
 * once if high-risk/contradicted claims are caught BEFORE rendering images or reels.
 */
export async function runDraftCritiqueStage(
  draftContent: PostContent,
  ideaObj: { title: string; content?: Record<string, unknown> },
  platform: Platform,
  aiCreds: ResolvedAiCredentials,
  userId: string
): Promise<PostContent> {
  try {
    const existingSources = Array.isArray(draftContent.sources) && draftContent.sources.length > 0
      ? draftContent.sources
      : Array.isArray(ideaObj.content?.sources)
        ? (ideaObj.content.sources as GroundingSource[])
        : [];
    const userPrompt =
      draftContent.sourcePrompt ||
      (typeof ideaObj.content?.sourcePrompt === 'string'
        ? ideaObj.content.sourcePrompt
        : undefined);

    const { content } = await critiqueAndAutoReviseDraft({
      title: ideaObj.title,
      content: draftContent,
      platform,
      userPrompt,
      existingSources,
      aiCreds,
      userId,
    });
    return content;
  } catch (err) {
    console.warn('[Drafts] Critique stage skipped due to error:', err);
    return draftContent;
  }
}

/**
 * Stage (b): Resolves, validates, and enforces user overrides on CreativeDirection.
 */
export function resolveCreativeDirectionStage(
  ideaContent: Record<string, unknown>,
  draftContent: PostContent,
  explicitUserOverrides?: string,
  topicContext?: string
): CreativeDirection {
  const ideaDir = (ideaContent.creativeDirection as Partial<CreativeDirection> | undefined) || {};
  const draftDir: Partial<CreativeDirection> = draftContent.creativeDirection || {};

  const mergedRaw: Partial<CreativeDirection> = {
    ...ideaDir,
    ...draftDir,
    palette: {
      ...(ideaDir.palette || {}),
      ...(draftDir.palette || {}),
    } as CreativeDirection['palette'],
    typography: {
      ...(ideaDir.typography || {}),
      ...(draftDir.typography || {}),
    } as CreativeDirection['typography'],
  };

  const userOverrideString =
    explicitUserOverrides?.trim() ||
    ideaDir.userOverrides?.trim() ||
    draftDir.userOverrides?.trim() ||
    undefined;

  const inferredTopic =
    topicContext?.trim() ||
    [
      typeof ideaContent.title === 'string' ? ideaContent.title : '',
      typeof ideaContent.description === 'string' ? ideaContent.description : '',
      draftContent.slides?.[0]?.headline || '',
    ]
      .filter(Boolean)
      .join(' ');

  const resolved = inferBrandAndMoodDirection(inferredTopic, mergedRaw, userOverrideString);
  draftContent.creativeDirection = resolved;
  return resolved;
}

/**
 * Stage (c): Generates slide images for each slide using slideProvider + CreativeDirection
 * + platform-aware aspect ratio with bounded concurrency.
 */
export async function generateSlideAssetsStage(
  draftContent: PostContent,
  ideaObj: { title: string },
  aiCreds: ResolvedAiCredentials,
  userId: string,
  platform: Platform = 'INSTAGRAM'
): Promise<PostContent> {
  if (!draftContent.slides || draftContent.slides.length === 0 || draftContent.format === 'text') {
    return draftContent;
  }

  const hasCloudStorage = await hasConnectedCloudStorage(userId);
  const direction = parseCreativeDirection(draftContent.creativeDirection);
  const aspectRatio = getPlatformSlideAspectRatio(platform, draftContent.format);
  const nowIso = new Date().toISOString();
  const slideStatuses: Record<string, AssetState> = {
    ...(draftContent.assetStatus?.slides || {}),
  };

  draftContent.slides = await mapWithConcurrency(
    draftContent.slides,
    3,
    async (slide, idx) => {
      const headline = slide.headline || (idx === 0 ? ideaObj.title : `Takeaway ${idx + 1}`);
      const take = slide.body || slide.text || '';
      let aiImageUrl: string | null = null;
      let providerFailure: string | undefined;

      if (aiCreds.routing.slideProvider === 'gemini' && aiCreds.geminiApiKey) {
        try {
          aiImageUrl = await generateDirectGeminiImage(
            {
              factLine: headline,
              takeLine: take,
              slideNumber: idx + 1,
              totalSlides: draftContent.slides.length,
              imagePrompt: slide.imagePrompt,
              creativeDirection: direction,
              handle: direction.handle,
            },
            {
              apiKey: aiCreds.geminiApiKey,
              model: aiCreds.geminiImageModel,
              aspectRatio,
              userId,
              slideNumber: idx + 1,
              label: headline,
            }
          );
          if (!aiImageUrl) {
            providerFailure = 'Google Gemini returned no image; using styled typography card.';
          }
        } catch (gemErr) {
          console.warn(`[Drafts] Direct Gemini slide image error for slide ${idx + 1}:`, gemErr);
          providerFailure = gemErr instanceof Error ? gemErr.message : 'Google Gemini slide generation failed';
        }
      } else if (aiCreds.routing.slideProvider === 'higgsfield') {
        try {
          aiImageUrl = await generateHiggsfieldSlideImage(
            {
              factLine: headline,
              takeLine: take,
              slideNumber: idx + 1,
              totalSlides: draftContent.slides.length,
              imagePrompt: slide.imagePrompt,
              creativeDirection: direction,
            },
            aiCreds.higgsfieldKey || undefined,
            aspectRatio
          );
          if (aiImageUrl && hasCloudStorage) {
            aiImageUrl = await mirrorRemoteAssetToStorage(aiImageUrl, {
              userId,
              slideNumber: idx + 1,
              label: headline,
            });
          }
          if (!aiImageUrl) {
            providerFailure = 'Higgsfield image generation returned no image; using styled typography card.';
          }
        } catch (hfErr) {
          console.warn(`[Drafts] Higgsfield slide image error for slide ${idx + 1}:`, hfErr);
          providerFailure = hfErr instanceof Error ? hfErr.message : 'Higgsfield slide generation failed';
        }
      } else if (aiCreds.routing.slideProvider === 'composio_gemini') {
        try {
          aiImageUrl = await generateSlideImage(
            {
              factLine: headline,
              takeLine: take,
              slideNumber: idx + 1,
              totalSlides: draftContent.slides.length,
              imagePrompt: slide.imagePrompt,
              creativeDirection: direction,
              handle: direction.handle,
            },
            userId,
            aspectRatio,
            aiCreds.composioApiKey || undefined
          );
          if (aiImageUrl && hasCloudStorage) {
            aiImageUrl = await mirrorRemoteAssetToStorage(aiImageUrl, {
              userId,
              slideNumber: idx + 1,
              label: headline,
            });
          }
          if (!aiImageUrl) {
            providerFailure = 'Composio Gemini returned no image; using styled typography card.';
          }
        } catch (imgErr) {
          console.warn(`[Drafts] Composio Gemini slide image error for slide ${idx + 1}:`, imgErr);
          providerFailure = imgErr instanceof Error ? imgErr.message : 'Composio slide generation failed';
        }
      }

      slideStatuses[slide.id] = providerFailure
        ? { status: 'failed', error: providerFailure, updatedAt: nowIso }
        : { status: 'ready', updatedAt: nowIso };

      let resolvedImageUrl = aiImageUrl;
      if (!resolvedImageUrl && hasCloudStorage) {
        try {
          const pngBuffer = await renderSlideImageBuffer({
            headline,
            take,
            slideNumber: idx + 1,
            totalSlides: draftContent.slides.length,
            handle: direction.handle || '@regardless.ai',
            direction,
            aspectRatio,
            layout: slide.layout,
            kicker: slide.kicker,
            metricValue: slide.metricValue,
            metricLabel: slide.metricLabel,
            bentoItems: slide.bentoItems,
          });
          const stored = await saveAssetFile(
            'uploads',
            `og-slide-${Date.now()}-${idx + 1}.png`,
            pngBuffer,
            {
              userId,
              kind: 'slide',
              slideNumber: idx + 1,
              label: headline,
              mimeType: 'image/png',
            }
          );
          resolvedImageUrl = stored.publicUrl;
        } catch (ogErr) {
          console.warn(`[Drafts] OG slide PNG buffer render failed for slide ${idx + 1}:`, ogErr);
        }
      }

      return {
        ...slide,
        imageUrl:
          resolvedImageUrl ||
          buildSlideOgImageUrl({
            headline,
            take,
            slideNumber: idx + 1,
            totalSlides: draftContent.slides.length,
            handle: direction.handle || '@regardless.ai',
            direction,
            aspectRatio,
            layout: slide.layout,
            kicker: slide.kicker,
            metricValue: slide.metricValue,
            metricLabel: slide.metricLabel,
            bentoItems: slide.bentoItems,
          }),
      };
    }
  );

  draftContent.assetStatus = {
    ...(draftContent.assetStatus || {}),
    slides: slideStatuses,
  };

  return draftContent;
}

/**
 * Stage (d): Enqueues reel video generation through the bounded job queue, updating per-asset status
 * (queued -> rendering -> ready | failed) safely without overwriting concurrent edits.
 */
export function startBackgroundReelRenderStage(
  postId: string,
  ideaObj: { title: string; content?: Record<string, unknown> },
  initialDraftContent: PostContent,
  aiCreds: ResolvedAiCredentials,
  userId: string
): void {
  enqueueReelRenderJob(postId, async () => {
    try {
      const existingRendering = await prisma.post.findUnique({ where: { id: postId } });
      if (existingRendering) {
        const currentContent = (existingRendering.content || initialDraftContent) as unknown as PostContent;
        const renderingContent: PostContent = {
          ...currentContent,
          assetStatus: {
            ...(currentContent.assetStatus || {}),
            reel: { status: 'rendering', updatedAt: new Date().toISOString() },
          },
        };
        await prisma.post.update({
          where: { id: postId },
          data: { content: renderingContent as unknown as Prisma.InputJsonValue },
        });
      }

      const keyPoints = Array.isArray(ideaObj.content?.keyPoints)
        ? (ideaObj.content?.keyPoints as string[])
        : [];
      const direction = parseCreativeDirection(initialDraftContent.creativeDirection);

      let reelResult: {
        videoUrl: string;
        localFilePath: string;
        posterUrl?: string;
        durationSeconds: number;
        scenes?: any[];
        beats?: any[];
        timeline?: any;
        timelineUrl?: string;
        qaReport?: any;
        fallbackWarning?: string;
      };

      if (aiCreds.routing.reelProvider === 'gemini' && aiCreds.geminiApiKey) {
        reelResult = await generateReelWithDirectGemini(
          postId,
          ideaObj.title,
          keyPoints,
          initialDraftContent.reel,
          direction,
          userId,
          { geminiApiKey: aiCreds.geminiApiKey, model: DEFAULT_GEMINI_VIDEO_MODEL }
        );
      } else if (aiCreds.routing.reelProvider === 'higgsfield') {
        reelResult = await generateReelWithHiggsfield(
          postId,
          ideaObj.title,
          keyPoints,
          aiCreds.higgsfieldKey || undefined,
          initialDraftContent.reel,
          direction,
          userId,
          { geminiApiKey: aiCreds.geminiApiKey || undefined }
        );
      } else if (aiCreds.routing.reelProvider === 'local_motion') {
        reelResult = await generateLocalReelVideo(
          postId,
          initialDraftContent.reel,
          ideaObj.title,
          keyPoints,
          direction,
          userId,
          { geminiApiKey: aiCreds.geminiApiKey || undefined }
        );
      } else {
        reelResult = await generateReelWithGemini(
          postId,
          ideaObj.title,
          keyPoints,
          userId,
          initialDraftContent.reel,
          aiCreds.composioApiKey || undefined,
          direction,
          { geminiApiKey: aiCreds.geminiApiKey || undefined }
        );
      }

      // Re-fetch latest DB content so concurrent caption/direction edits are preserved
      const latestPost = await prisma.post.findUnique({ where: { id: postId } });
      if (!latestPost) return;
      const latestContent = (latestPost.content || initialDraftContent) as unknown as PostContent;

      const updatedSlides = Array.isArray(latestContent.slides) ? [...latestContent.slides] : [];
      if (updatedSlides[0] && reelResult.posterUrl && assetExists(reelResult.posterUrl)) {
        updatedSlides[0] = {
          ...updatedSlides[0],
          imageUrl: reelResult.posterUrl,
        };
      }

      const qaFailed = reelResult.qaReport && reelResult.qaReport.passed === false;
      const warnings: string[] = [];
      if (reelResult.fallbackWarning) {
        warnings.push(reelResult.fallbackWarning);
      }
      if (qaFailed) {
        warnings.push(`QA check warning: ${reelResult.qaReport.failures.join('; ')}`);
      }
      const readyContent: PostContent = {
        ...latestContent,
        slides: updatedSlides,
        reel: {
          durationSeconds: reelResult.durationSeconds,
          videoUrl: reelResult.videoUrl,
          localFilePath: reelResult.localFilePath,
          scenes: reelResult.scenes || latestContent.reel?.scenes || [],
          beats: reelResult.beats || latestContent.reel?.beats,
          timeline: reelResult.timeline || latestContent.reel?.timeline,
          timelineUrl: reelResult.timelineUrl || latestContent.reel?.timelineUrl,
          qaReport: reelResult.qaReport || latestContent.reel?.qaReport,
          scriptOverview:
            latestContent.reel?.scriptOverview || `Direct breakdown of ${ideaObj.title}`,
        },
        assetStatus: {
          ...(latestContent.assetStatus || {}),
          reel: {
            status: 'ready',
            ...(warnings.length > 0 ? { error: warnings.join(' | ') } : {}),
            updatedAt: new Date().toISOString(),
          },
        },
      };

      await prisma.post.update({
        where: { id: postId },
        data: { content: readyContent as unknown as Prisma.InputJsonValue },
      });
      await prisma.postVersion.updateMany({
        where: { postId, version: latestPost.currentVersion },
        data: { content: readyContent as unknown as Prisma.InputJsonValue },
      });
    } catch (reelErr) {
      console.error('[Reel] Background generation error for post:', postId, reelErr);
      try {
        const latestPost = await prisma.post.findUnique({ where: { id: postId } });
        if (!latestPost) return;
        const latestContent = (latestPost.content || initialDraftContent) as unknown as PostContent;
        const failedContent: PostContent = {
          ...latestContent,
          assetStatus: {
            ...(latestContent.assetStatus || {}),
            reel: {
              status: 'failed',
              error: reelErr instanceof Error ? reelErr.message : 'Reel generation failed',
              updatedAt: new Date().toISOString(),
            },
          },
        };
        await prisma.post.update({
          where: { id: postId },
          data: { content: failedContent as unknown as Prisma.InputJsonValue },
        });
      } catch (dbErr) {
        console.error('[Reel] Failed to persist reel failure status:', dbErr);
      }
    }
  });
}
