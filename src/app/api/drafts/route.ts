import { NextRequest, NextResponse } from 'next/server';
import { getAuthUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { createDraftGenerationPrompt, createRevisionPrompt } from '@/lib/agents/prompts';
import { getResolvedAiCredentials } from '@/lib/ai-config';
import { generateTextWithRouting } from '@/lib/ai-text';
import {
  extractStyleOverridesFromPrompt,
  getPlatformSlideAspectRatio,
  parseCreativeDirection,
  SLIDE_LAYOUTS,
  SlideLayoutArchetype,
} from '@/lib/creative-direction';
import { buildSlideOgImageUrl, renderSlideImageBuffer } from '@/lib/og/slide-generator';
import { saveAssetFile } from '@/lib/storage/local-storage';
import { inferBrandAndMoodDirection } from '@/lib/brand-dna';
import { mapWithConcurrency } from '@/lib/async-utils';
import { reconcileStaleReelStatus } from '@/lib/video/reel-queue';
import {
  normalizeFormat,
  parseGeneratedDraft,
  generateDraftTextStage,
  resolveCreativeDirectionStage,
  runDraftCritiqueStage,
  generateSlideAssetsStage,
  startBackgroundReelRenderStage,
} from '@/lib/drafts/pipeline';
import {
  critiquePostDraft,
  parseJsonLenient,
  reviseDraftFromCritique,
} from '@/lib/agents/critic';
import {
  appendAffiliateDisclosure,
  validateAffiliateDestinationUrl,
} from '@/lib/pinterest-affiliate';
import { Platform, PostStatus, PostContent, GroundingSource } from '@/types';
import { Prisma } from '@prisma/client';
import { createNotification } from '@/lib/notifications';
import {
  buildCloudinaryRequiredPayload,
  isVisualPostFormat,
  linkStorageAssetsToPost,
} from '@/lib/storage/cloudinary';
import { hasConnectedCloudStorage } from '@/lib/storage/provider';

async function rerenderChangedSlides(params: {
  previousSlides: PostContent['slides'];
  nextSlides: PostContent['slides'];
  content: PostContent;
  previousDirection?: PostContent['creativeDirection'];
  forceAll?: boolean;
  postTitle: string;
  platform: Platform;
  userId: string;
  postId: string;
}): Promise<{ slides: PostContent['slides']; changedSlideNumbers: number[] }> {
  const {
    previousSlides,
    nextSlides,
    content,
    previousDirection,
    forceAll = false,
    postTitle,
    platform,
    userId,
    postId,
  } = params;
  if (content.format === 'text' || !Array.isArray(nextSlides) || nextSlides.length === 0) {
    return { slides: nextSlides, changedSlideNumbers: [] };
  }

  const changedSlideNumbers: number[] = [];
  const hasCloudStorage = await hasConnectedCloudStorage(userId);
  const prevDirection = previousDirection ? parseCreativeDirection(previousDirection) : null;
  const nextDirection = parseCreativeDirection(content.creativeDirection);
  const directionChanged = Boolean(
    prevDirection && JSON.stringify(prevDirection) !== JSON.stringify(nextDirection)
  );
  const countChanged = previousSlides.length !== nextSlides.length;
  const shouldRerenderAll = Boolean(forceAll || directionChanged || countChanged);
  const aspectRatio = getPlatformSlideAspectRatio(platform, content.format);
  const updatedSlides = [...nextSlides];

  for (let idx = 0; idx < updatedSlides.length; idx++) {
    const prev = previousSlides[idx];
    const next = updatedSlides[idx];
    const prevHeadline = (prev?.headline || '').trim();
    const nextHeadline = (next?.headline || '').trim();
    const prevBody = (prev?.body || prev?.text || '').trim();
    const nextBody = (next?.body || next?.text || '').trim();
    const copyChanged = !prev || prevHeadline !== nextHeadline || prevBody !== nextBody;
    const visualMetaChanged =
      !prev ||
      (prev.layout || '') !== (next.layout || '') ||
      (prev.kicker || '') !== (next.kicker || '') ||
      (prev.metricValue || '') !== (next.metricValue || '') ||
      (prev.metricLabel || '') !== (next.metricLabel || '') ||
      JSON.stringify(prev.bentoItems || []) !== JSON.stringify(next.bentoItems || []);
    const missingImage = !next.imageUrl;

    if (!shouldRerenderAll && !copyChanged && !visualMetaChanged && !missingImage) continue;
    changedSlideNumbers.push(idx + 1);

    const headline = nextHeadline || (idx === 0 ? postTitle : `Takeaway ${idx + 1}`);
    const take = nextBody;

    let renderedUrl: string | null = null;
    if (hasCloudStorage) {
      try {
        const pngBuffer = await renderSlideImageBuffer({
          headline,
          take,
          slideNumber: idx + 1,
          totalSlides: updatedSlides.length,
          handle: nextDirection.handle || '@regardless.ai',
          direction: nextDirection,
          aspectRatio,
          layout: next.layout,
          kicker: next.kicker,
          metricValue: next.metricValue,
          metricLabel: next.metricLabel,
          bentoItems: next.bentoItems,
        });
        const stored = await saveAssetFile(
          'uploads',
          `og-slide-${Date.now()}-${idx + 1}.png`,
          pngBuffer,
          {
            userId,
            postId,
            kind: 'slide',
            slideNumber: idx + 1,
            label: headline,
            mimeType: 'image/png',
          }
        );
        renderedUrl = stored.publicUrl;
      } catch (err) {
        console.warn(`[Drafts] Slide ${idx + 1} re-render PNG upload failed:`, err);
      }
    }

    updatedSlides[idx] = {
      ...next,
      imageUrl:
        renderedUrl ||
        buildSlideOgImageUrl({
          headline,
          take,
          slideNumber: idx + 1,
          totalSlides: updatedSlides.length,
          handle: nextDirection.handle || '@regardless.ai',
          direction: nextDirection,
          aspectRatio,
          layout: next.layout,
          kicker: next.kicker,
          metricValue: next.metricValue,
          metricLabel: next.metricLabel,
          bentoItems: next.bentoItems,
        }),
    };
  }

  return { slides: updatedSlides, changedSlideNumbers };
}

async function recoverSessionGrounding(
  sessionId: string | null | undefined
): Promise<{ sources: GroundingSource[]; searchQuery?: string; sourcePrompt?: string }> {
  if (!sessionId) return { sources: [] };
  try {
    const messages = await prisma.chatMessage.findMany({
      where: { sessionId },
      orderBy: { createdAt: 'desc' },
      take: 10,
      select: { role: true, content: true, metadata: true },
    });
    let sources: GroundingSource[] = [];
    let searchQuery: string | undefined;
    let sourcePrompt: string | undefined;

    for (let i = 0; i < messages.length; i++) {
      const m = messages[i];
      const meta = (m.metadata && typeof m.metadata === 'object' ? m.metadata : {}) as Record<string, unknown>;
      if (sources.length === 0 && Array.isArray(meta.searchSources) && meta.searchSources.length > 0) {
        sources = meta.searchSources as GroundingSource[];
        if (typeof meta.searchQuery === 'string') {
          searchQuery = meta.searchQuery;
        }
        const precedingUser = messages.slice(i + 1).find((prev) => prev.role === 'user');
        if (precedingUser?.content) {
          sourcePrompt = precedingUser.content;
        }
      }
      if (!sourcePrompt && m.role === 'user' && m.content) {
        sourcePrompt = m.content;
      }
      if (sources.length > 0 && sourcePrompt) break;
    }

    return { sources, searchQuery, sourcePrompt };
  } catch (err) {
    console.warn('[Drafts] Failed to recover session grounding:', err);
    return { sources: [] };
  }
}

export async function GET(request: NextRequest) {
  try {
    const user = await getAuthUser();
    if (!user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const userId = user.id;

    const { searchParams } = new URL(request.url);
    const postId = searchParams.get('postId');
    const status = searchParams.get('status') as PostStatus | null;
    const platform = searchParams.get('platform') as Platform | null;

    if (postId) {
      const post = await prisma.post.findFirst({
        where: { id: postId, userId },
        include: {
          versions: { orderBy: { version: 'desc' } },
          idea: true,
          publishAttempts: { orderBy: { attemptedAt: 'desc' } },
        },
      });
      if (!post) {
        return NextResponse.json({ error: 'Post not found' }, { status: 404 });
      }
      const rawContent = post.content as unknown as PostContent;
      const reconciled = reconcileStaleReelStatus(rawContent, post.id);
      if (reconciled.updated) {
        await prisma.post
          .update({
            where: { id: post.id },
            data: { content: reconciled.content as unknown as Prisma.InputJsonValue },
          })
          .catch(() => null);
      }
      const mapped = {
        ...post,
        content: reconciled.content,
        ideaTitle: post.idea?.title || post.title,
      };
      return NextResponse.json({ post: mapped, posts: [mapped] });
    }

    const where: Record<string, unknown> = { userId };
    if (status) {
      where.status = status;
    } else {
      where.status = { not: 'POSTED' };
    }
    if (platform) where.platform = platform;

    const posts = await prisma.post.findMany({
      where,
      orderBy: { updatedAt: 'desc' },
      include: {
        versions: { orderBy: { version: 'desc' } },
        idea: true,
        publishAttempts: { orderBy: { attemptedAt: 'desc' } },
      },
    });

    const mappedPosts = posts.map((p) => {
      const reconciled = reconcileStaleReelStatus(p.content as unknown as PostContent, p.id);
      if (reconciled.updated) {
        void prisma.post
          .update({
            where: { id: p.id },
            data: { content: reconciled.content as unknown as Prisma.InputJsonValue },
          })
          .catch(() => null);
      }
      return {
        ...p,
        content: reconciled.content,
        ideaTitle: p.idea?.title || p.title,
      };
    });

    return NextResponse.json({ posts: mappedPosts });
  } catch (error) {
    console.error('Get drafts error:', error);
    return NextResponse.json({ error: 'Failed to fetch drafts' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await getAuthUser();
    if (!user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const userId = user.id;
    const body = await request.json();

    // 1. Check if this is a batch draft generation request (from IdeasSelector / ChatPage)
    if (body.ideaTitles || body.ideas || body.ideaIds) {
      const { sessionId, ideaTitles = [], ideas = [] } = body;
      const targetTitles: string[] = ideaTitles.length > 0 ? ideaTitles : ideas.map((i: any) => i.title);

      if (targetTitles.length === 0 && ideas.length === 0) {
        return NextResponse.json({ error: 'No ideas specified for draft generation' }, { status: 400 });
      }

      // Validate sessionId against ChatSession table to prevent Foreign Key constraint errors
      let validSessionId: string | null = null;
      if (sessionId && sessionId !== 'new') {
        const sessionRecord = await prisma.chatSession.findFirst({
          where: { id: sessionId, userId },
          select: { id: true },
        });
        if (sessionRecord) {
          validSessionId = sessionRecord.id;
        }
      }

      // Fetch any existing ideas in DB for this user matching target titles
      let dbIdeas = await prisma.idea.findMany({
        where: {
          userId,
          title: { in: targetTitles },
        },
      });

      // Enforce Cloudinary setup before generating slides, images, or reels (text-only posts are exempt)
      const requiresVisualStorage = targetTitles.some((title) => {
        const dbIdea = dbIdeas.find((i) => i.title === title) as any;
        const passedIdea = ideas.find((i: any) => i.title === title);
        const platform = (dbIdea?.platform || passedIdea?.platform || 'INSTAGRAM') as Platform;
        const ideaContent = (
          typeof dbIdea?.content === 'object' && dbIdea.content !== null
            ? dbIdea.content
            : {}
        ) as Record<string, any>;
        const rawFormat = (
          passedIdea?.suggestedFormat ||
          ideaContent?.suggestedFormat ||
          passedIdea?.content?.suggestedFormat ||
          dbIdea?.suggestedFormat
        ) as string | undefined;
        return isVisualPostFormat(normalizeFormat(rawFormat, platform));
      });

      if (requiresVisualStorage) {
        const hasCloudStorage = await hasConnectedCloudStorage(userId);
        if (!hasCloudStorage) {
          return NextResponse.json(buildCloudinaryRequiredPayload(), { status: 400 });
        }
      }

      const results = await mapWithConcurrency(targetTitles, 2, async (title) => {
        let ideaObj = dbIdeas.find((i) => i.title === title) as any;
        const passedIdea = ideas.find((i: any) => i.title === title);

        if (!ideaObj && passedIdea) {
          // Save idea in DB if not yet persisted
          ideaObj = await prisma.idea.create({
            data: {
              userId,
              sessionId: validSessionId,
              platform: (passedIdea.platform || 'INSTAGRAM') as Platform,
              title: passedIdea.title,
              description: passedIdea.description || '',
              content: (passedIdea.content || {
                hook: passedIdea.hook,
                angle: passedIdea.angle,
                keyPoints: passedIdea.keyPoints,
                suggestedFormat: passedIdea.suggestedFormat,
                hashtags: passedIdea.hashtags,
                cta: passedIdea.cta,
                targetAudience: passedIdea.targetAudience,
                creativeDirection: passedIdea.creativeDirection,
                ...(Array.isArray(passedIdea.sources) && passedIdea.sources.length > 0
                  ? { sources: passedIdea.sources }
                  : {}),
                ...(typeof passedIdea.searchQuery === 'string' && passedIdea.searchQuery
                  ? { searchQuery: passedIdea.searchQuery }
                  : {}),
                ...(typeof passedIdea.sourcePrompt === 'string' && passedIdea.sourcePrompt
                  ? { sourcePrompt: passedIdea.sourcePrompt }
                  : {}),
              }) as Prisma.InputJsonValue,
              status: 'SELECTED' as PostStatus,
              selected: true,
            },
          });
        }

        if (!ideaObj) return null;

        const platform = ideaObj.platform as Platform;
        const baseIdeaContent = (typeof ideaObj.content === 'object' && ideaObj.content !== null ? ideaObj.content : {}) as Record<string, any>;
        const ideaContent: Record<string, any> = {
          ...baseIdeaContent,
          ...(Array.isArray(passedIdea?.sources) && passedIdea.sources.length > 0 && !baseIdeaContent.sources
            ? { sources: passedIdea.sources }
            : {}),
          ...(typeof passedIdea?.searchQuery === 'string' && passedIdea.searchQuery && !baseIdeaContent.searchQuery
            ? { searchQuery: passedIdea.searchQuery }
            : {}),
          ...(typeof passedIdea?.sourcePrompt === 'string' && passedIdea.sourcePrompt && !baseIdeaContent.sourcePrompt
            ? { sourcePrompt: passedIdea.sourcePrompt }
            : {}),
        };

        if (
          (!Array.isArray(ideaContent.sources) || ideaContent.sources.length === 0) &&
          (ideaObj.sessionId || validSessionId)
        ) {
          const recovered = await recoverSessionGrounding(ideaObj.sessionId || validSessionId);
          if (recovered.sources.length > 0) ideaContent.sources = recovered.sources;
          if (recovered.searchQuery && !ideaContent.searchQuery) ideaContent.searchQuery = recovered.searchQuery;
          if (recovered.sourcePrompt && !ideaContent.sourcePrompt) ideaContent.sourcePrompt = recovered.sourcePrompt;
        }

        const rawFormat = (passedIdea?.suggestedFormat || ideaContent?.suggestedFormat || (ideaObj as any)?.suggestedFormat) as string | undefined;
        const targetFormat = normalizeFormat(rawFormat, platform);

        const aiCreds = await getResolvedAiCredentials(userId);

        // Stage (a): Text draft generation
        let draftContent = await generateDraftTextStage(
          {
            id: ideaObj.id,
            title: ideaObj.title,
            description: ideaObj.description,
            platform,
            content: ideaContent,
          },
          platform,
          targetFormat,
          aiCreds,
          userId
        );

        // Stage (b): Creative direction resolution & user override enforcement
        const explicitOverride =
          (typeof body.styleOverrides === 'string' ? body.styleOverrides : undefined) ||
          (passedIdea?.creativeDirection?.userOverrides as string | undefined);
        resolveCreativeDirectionStage(ideaContent, draftContent, explicitOverride);

        // Stage (b2): Fact-check critique & 1-pass auto-revision BEFORE rendering images/reels
        draftContent = await runDraftCritiqueStage(
          draftContent,
          { title: ideaObj.title, content: ideaContent },
          platform,
          aiCreds,
          userId
        );

        // Stage (c): Slide image generation (skipped for text-only posts)
        await generateSlideAssetsStage(draftContent, ideaObj, aiCreds, userId, platform);

        if (targetFormat === 'video') {
          draftContent.assetStatus = {
            ...(draftContent.assetStatus || {}),
            reel: { status: 'queued', updatedAt: new Date().toISOString() },
          };
        }

        const post = await prisma.post.create({
          data: {
            userId,
            ideaId: ideaObj.id,
            platform,
            title: ideaObj.title,
            content: draftContent as unknown as Prisma.InputJsonValue,
            status: 'DRAFTED' as PostStatus,
            currentVersion: 1,
            versions: {
              create: {
                version: 1,
                content: draftContent as unknown as Prisma.InputJsonValue,
              },
            },
          },
          include: { versions: true },
        });

        // Associate any uploaded slide StorageAsset rows with the created post
        const slideUrls = (draftContent.slides || [])
          .map((s) => s.imageUrl)
          .filter((u): u is string => Boolean(u));
        if (slideUrls.length > 0) {
          await linkStorageAssetsToPost(userId, post.id, slideUrls);
        }

        // Stage (d): Background reel render (queued -> rendering -> ready | failed)
        if (targetFormat === 'video') {
          startBackgroundReelRenderStage(
            post.id,
            { title: ideaObj.title, content: ideaContent },
            draftContent,
            aiCreds,
            userId
          );
        }

        await prisma.idea.update({
          where: { id: ideaObj.id },
          data: { status: 'DRAFTED' as PostStatus },
        });

        return post;
      });

      const createdPosts = results.filter(Boolean);

      return NextResponse.json({ success: true, posts: createdPosts, count: createdPosts.length });
    }

    // 2. Direct single post creation
    const { ideaId, platform, title, content, scheduledAt } = body;

    if (!platform || !title || !content) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    const parsedDirectContent = (typeof content === 'object' && content !== null ? content : {}) as Partial<PostContent>;
    const directHasImages =
      Array.isArray(parsedDirectContent.slides) &&
      parsedDirectContent.slides.some((s) => Boolean(s?.imageUrl));
    const directIsVisual =
      isVisualPostFormat(parsedDirectContent.format || 'text') ||
      directHasImages ||
      Boolean(parsedDirectContent.reel);

    if (directIsVisual) {
      const hasCloudStorage = await hasConnectedCloudStorage(userId);
      if (!hasCloudStorage) {
        return NextResponse.json(buildCloudinaryRequiredPayload(), { status: 400 });
      }
    }

    const post = await prisma.post.create({
      data: {
        userId,
        ideaId,
        platform: platform as Platform,
        title,
        content: content as Prisma.InputJsonValue,
        status: 'DRAFTED' as PostStatus,
        scheduledAt: scheduledAt ? new Date(scheduledAt) : null,
        currentVersion: 1,
        versions: {
          create: {
            version: 1,
            content: content as Prisma.InputJsonValue,
          },
        },
      },
      include: { versions: true },
    });

    if (ideaId) {
      await prisma.idea.update({
        where: { id: ideaId },
        data: { status: 'DRAFTED' as PostStatus },
      });
    }

    return NextResponse.json({ post });
  } catch (error) {
    console.error('Create draft error:', error);
    return NextResponse.json({ error: 'Failed to create draft' }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const user = await getAuthUser();
    if (!user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const userId = user.id;
    const body = await request.json();
    const { postId, content, feedback, status, scheduledAt } = body;

    if (!postId) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    const post = await prisma.post.findUnique({
      where: { id: postId },
      include: { versions: { orderBy: { version: 'desc' }, take: 1 } },
    });

    if (!post || post.userId !== userId) {
      return NextResponse.json({ error: 'Post not found' }, { status: 404 });
    }

    if (post.status === 'POSTED') {
      return NextResponse.json(
        { error: 'This post is already published live and cannot be edited as a draft.' },
        { status: 400 }
      );
    }

    const newVersion = post.currentVersion + 1;
    const updateData: Record<string, unknown> = {
      currentVersion: newVersion,
      updatedAt: new Date(),
    };

    if (content) updateData.content = content;
    if (status) updateData.status = status;
    if (scheduledAt !== undefined) updateData.scheduledAt = scheduledAt ? new Date(scheduledAt) : null;
    if (status === 'APPROVED') updateData.status = 'APPROVED' as PostStatus;
    if (status === 'SCHEDULED') updateData.status = 'SCHEDULED' as PostStatus;

    const updatedPost = await prisma.post.update({
      where: { id: postId },
      data: {
        ...updateData,
        versions: {
          create: {
            version: newVersion,
            content: content || post.content,
            feedback,
          },
        },
      },
      include: { versions: true },
    });

    return NextResponse.json({ post: updatedPost });
  } catch (error) {
    console.error('Update draft error:', error);
    return NextResponse.json({ error: 'Failed to update draft' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const user = await getAuthUser();
    if (!user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const userId = user.id;
    const body = await request.json();
    const { postId, action, feedback, platform } = body;

    if (!postId || !action) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    const post = await prisma.post.findUnique({
      where: { id: postId },
      include: { idea: true },
    });

    if (!post || post.userId !== userId) {
      return NextResponse.json({ error: 'Post not found' }, { status: 404 });
    }

    if (post.status === 'POSTED' && action !== 'publish') {
      return NextResponse.json(
        { error: 'This post is already published live and cannot be edited as a draft.' },
        { status: 400 }
      );
    }

    if (action === 'generate') {
      const idea = post.idea;
      if (!idea) {
        return NextResponse.json({ error: 'No associated idea' }, { status: 400 });
      }

      const prompt = createDraftGenerationPrompt(
        {
          title: idea.title,
          description: idea.description,
          content: idea.content as Record<string, unknown>,
          platform: idea.platform,
        },
        platform || post.platform
      );

      let draftContent: PostContent;
      try {
        const aiCreds = await getResolvedAiCredentials(userId);
        const response = await generateTextWithRouting(prompt, aiCreds, {
          userId,
          purpose: 'draft',
          temperature: 0.7,
        });
        draftContent = parseGeneratedDraft(response, idea as any, platform || post.platform, 'carousel');
      } catch {
        draftContent = parseGeneratedDraft('', idea as any, platform || post.platform, 'carousel');
      }

      const updatedPost = await prisma.post.update({
        where: { id: postId },
        data: {
          content: draftContent as unknown as Prisma.InputJsonValue,
          status: 'DRAFTED' as PostStatus,
          currentVersion: 1,
          versions: {
            create: {
              version: 1,
              content: draftContent as unknown as Prisma.InputJsonValue,
            },
          },
        },
        include: { versions: true },
      });

      return NextResponse.json({ post: updatedPost, content: draftContent });
    }

    if (action === 'revise') {
      if (!feedback) {
        return NextResponse.json({ error: 'Feedback required for revision' }, { status: 400 });
      }

      const aiCreds = await getResolvedAiCredentials(userId);
      const currentContent = (post.content || {}) as unknown as PostContent;
      const previousSlides = Array.isArray(currentContent.slides) ? currentContent.slides : [];
      const prompt = createRevisionPrompt(
        currentContent as unknown as Record<string, unknown>,
        feedback,
        post.platform
      );
      const response = await generateTextWithRouting(prompt, aiCreds, {
        userId,
        purpose: 'draft',
        temperature: 0.7,
        responseMimeType: 'application/json',
      });
      const rawRevised = parseJsonLenient(response) as Partial<PostContent> | null;
      if (!rawRevised) {
        return NextResponse.json(
          { error: 'Revision model returned invalid JSON. Please try again.' },
          { status: 500 }
        );
      }

      const feedbackStyleOverride = extractStyleOverridesFromPrompt(feedback);
      const prevDir = currentContent.creativeDirection;
      const nextRawDir =
        rawRevised.creativeDirection && typeof rawRevised.creativeDirection === 'object'
          ? rawRevised.creativeDirection
          : undefined;
      const mergedDir: Partial<NonNullable<PostContent['creativeDirection']>> = {
        ...(prevDir || {}),
        ...(nextRawDir || {}),
        palette: {
          ...(prevDir?.palette || {}),
          ...(nextRawDir?.palette || {}),
        } as NonNullable<PostContent['creativeDirection']>['palette'],
        typography: {
          ...(prevDir?.typography || {}),
          ...(nextRawDir?.typography || {}),
        } as NonNullable<PostContent['creativeDirection']>['typography'],
      };
      const resolvedDirection = parseCreativeDirection(
        mergedDir,
        feedbackStyleOverride || mergedDir.userOverrides
      );

      const feedbackMentionsStyling =
        Boolean(feedbackStyleOverride) ||
        /\b(style|styling|theme|color|palette|font|layout|consistent|match|visual|design|look)\b/i.test(
          feedback
        );

      const resolvedFormat = rawRevised.format || currentContent.format;
      const validLayouts = new Set<SlideLayoutArchetype>(SLIDE_LAYOUTS);
      const mergedSlides: PostContent['slides'] =
        resolvedFormat === 'text'
          ? []
          : Array.isArray(rawRevised.slides) && rawRevised.slides.length > 0
            ? rawRevised.slides.map((s, idx) => {
                const prev =
                  previousSlides.find((p) => s?.id && p.id === s.id) ?? previousSlides[idx];
                const candidateLayout = s?.layout;
                const resolvedLayout =
                  candidateLayout && validLayouts.has(candidateLayout)
                    ? candidateLayout
                    : prev?.layout;
                const rawBento = Array.isArray(s?.bentoItems) ? s.bentoItems : undefined;
                const bentoItems =
                  rawBento && rawBento.length > 0 ? rawBento : prev?.bentoItems;
                return {
                  ...(prev || {}),
                  ...s,
                  id: s?.id || prev?.id || `slide-${idx + 1}`,
                  type: s?.type || prev?.type || 'mixed',
                  order: idx + 1,
                  imageUrl: prev?.imageUrl || s?.imageUrl,
                  ...(s?.imagePrompt || prev?.imagePrompt
                    ? { imagePrompt: s?.imagePrompt || prev?.imagePrompt }
                    : {}),
                  ...(resolvedLayout ? { layout: resolvedLayout } : {}),
                  ...(s?.kicker || prev?.kicker
                    ? { kicker: s?.kicker || prev?.kicker }
                    : {}),
                  ...(s?.metricValue || prev?.metricValue
                    ? { metricValue: s?.metricValue || prev?.metricValue }
                    : {}),
                  ...(s?.metricLabel || prev?.metricLabel
                    ? { metricLabel: s?.metricLabel || prev?.metricLabel }
                    : {}),
                  ...(bentoItems ? { bentoItems } : {}),
                };
              })
            : previousSlides;

      const mergedDraft: PostContent = {
        ...currentContent,
        format: resolvedFormat,
        caption: typeof rawRevised.caption === 'string' ? rawRevised.caption : currentContent.caption,
        hashtags: Array.isArray(rawRevised.hashtags)
          ? rawRevised.hashtags
          : currentContent.hashtags,
        altTexts: Array.isArray(rawRevised.altTexts)
          ? rawRevised.altTexts
          : currentContent.altTexts,
        reel: rawRevised.reel ?? currentContent.reel,
        creativeDirection: resolvedDirection,
        slides: mergedSlides,
      };

      const { slides: syncedSlides, changedSlideNumbers } = await rerenderChangedSlides({
        previousSlides,
        nextSlides: mergedSlides,
        content: mergedDraft,
        previousDirection: currentContent.creativeDirection,
        forceAll: feedbackMentionsStyling,
        postTitle: post.title,
        platform: post.platform as Platform,
        userId,
        postId,
      });

      const nextSlideStatuses = { ...(currentContent.assetStatus?.slides || {}) };
      const nowIso = new Date().toISOString();
      changedSlideNumbers.forEach((num) => {
        const slideObj = syncedSlides[num - 1];
        if (slideObj?.id) {
          nextSlideStatuses[slideObj.id] = { status: 'ready', updatedAt: nowIso };
        }
      });

      const revisedContent: PostContent = {
        ...mergedDraft,
        slides: syncedSlides,
        assetStatus: {
          ...(currentContent.assetStatus || {}),
          slides: nextSlideStatuses,
        },
      };

      const newVersion = post.currentVersion + 1;
      const updatedPost = await prisma.post.update({
        where: { id: postId },
        data: {
          content: revisedContent as unknown as Prisma.InputJsonValue,
          status: 'IN_REVISION' as PostStatus,
          currentVersion: newVersion,
          versions: {
            create: {
              version: newVersion,
              content: revisedContent as unknown as Prisma.InputJsonValue,
              feedback,
            },
          },
        },
        include: { versions: { orderBy: { version: 'desc' } }, idea: true },
      });

      return NextResponse.json({
        post: { ...updatedPost, ideaTitle: updatedPost.idea?.title || updatedPost.title },
        content: revisedContent,
      });
    }

    if (action === 'approve') {
      const updatedPost = await prisma.post.update({
        where: { id: postId },
        data: { status: 'APPROVED' as PostStatus },
        include: { versions: true },
      });

      return NextResponse.json({ post: updatedPost });
    }

    if (action === 'publish') {
      const { publishSinglePost } = await import('@/lib/jobs/scheduler');
      const success = await publishSinglePost(postId, userId);
      const updatedPost = await prisma.post.findUnique({
        where: { id: postId },
        include: { versions: true },
      });

      return NextResponse.json({
        success,
        post: updatedPost,
        error: success ? undefined : (updatedPost?.errorMessage || 'Publishing failed. Please check platform connection in Settings.'),
      });
    }

    if (action === 'schedule') {
      if (!body.scheduledAt) {
        return NextResponse.json({ error: 'Scheduled time required' }, { status: 400 });
      }

      const updatedPost = await prisma.post.update({
        where: { id: postId },
        data: {
          status: 'SCHEDULED' as PostStatus,
          scheduledAt: new Date(body.scheduledAt),
        },
        include: { versions: true },
      });

      await createNotification({
        userId,
        title: 'Post Scheduled 🗓️',
        message: `"${updatedPost.title}" is scheduled to publish on ${updatedPost.platform} at ${new Date(body.scheduledAt).toLocaleString()}.`,
        type: 'POST_SCHEDULED',
        platform: updatedPost.platform,
        postId: updatedPost.id,
      });

      return NextResponse.json({ post: updatedPost });
    }

    if (action === 'unschedule' || action === 'cancel_schedule') {
      const updatedPost = await prisma.post.update({
        where: { id: postId },
        data: {
          status: 'APPROVED' as PostStatus,
          scheduledAt: null,
        },
        include: { versions: true },
      });

      return NextResponse.json({ post: updatedPost });
    }

    if (action === 'update_caption') {
      const { caption, hashtags } = body;
      const currentContent = (post.content || {}) as unknown as PostContent;
      const updatedContent: PostContent = {
        ...currentContent,
        caption: typeof caption === 'string' ? caption : currentContent.caption,
        hashtags: Array.isArray(hashtags) ? hashtags : currentContent.hashtags,
      };

      const newVersion = post.currentVersion + 1;
      const updatedPost = await prisma.post.update({
        where: { id: postId },
        data: {
          content: updatedContent as unknown as Prisma.InputJsonValue,
          currentVersion: newVersion,
          versions: {
            create: {
              version: newVersion,
              content: updatedContent as unknown as Prisma.InputJsonValue,
              feedback: 'Manual caption edit',
            },
          },
        },
        include: { versions: true },
      });

      return NextResponse.json({ success: true, post: updatedPost, content: updatedContent });
    }

    if (action === 'regenerate_caption') {
      const { comment, feedback: reqFeedback } = body;
      const userPrompt = comment || reqFeedback || '';
      const currentContent = (post.content || {}) as unknown as PostContent;
      const inferredDirection = inferBrandAndMoodDirection(
        post.title,
        currentContent.creativeDirection
      );
      const voiceGuidance =
        inferredDirection.copyVoice ||
        `Match the subject and mood (${inferredDirection.tone})${inferredDirection.brandInspiration ? `, inspired by ${inferredDirection.brandInspiration}` : ''}.`;

      const prompt: import('@/lib/ollama').OllamaMessage[] = [
        {
          role: 'system',
          content: `You are an expert social media copywriter crafting a ${post.platform} caption.
Brand & editorial voice: ${voiceGuidance}
Write an engaging, high-converting caption with 6-10 relevant hashtags for this post.

${userPrompt ? `User specific instruction/comment: "${userPrompt}"` : ''}

Output strictly valid JSON with this format:
{
  "caption": "The full caption text formatted with clear paragraphs and appropriate emojis",
  "hashtags": ["#tag1", "#tag2", "#tag3"]
}`,
        },
        {
          role: 'user',
          content: `Post Title: ${post.title}
Current Caption: ${currentContent.caption || ''}
Slides Context: ${JSON.stringify(currentContent.slides?.map((s) => ({ headline: s.headline, body: s.body || s.text })) || [])}`,
        },
      ];

      let generatedCaption = currentContent.caption;
      let generatedHashtags = currentContent.hashtags;

      try {
        const aiCreds = await getResolvedAiCredentials(userId);
        const response = await generateTextWithRouting(prompt, aiCreds, {
          userId,
          purpose: 'draft',
          temperature: 0.8,
        });

        const jsonMatch = response.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          const parsed = JSON.parse(jsonMatch[0]);
          if (parsed.caption) generatedCaption = parsed.caption;
          if (Array.isArray(parsed.hashtags)) generatedHashtags = parsed.hashtags;
        }
      } catch (err) {
        console.error('Caption generation error:', err);
      }

      const updatedContent: PostContent = {
        ...currentContent,
        caption: generatedCaption,
        hashtags: generatedHashtags,
      };

      const newVersion = post.currentVersion + 1;
      const updatedPost = await prisma.post.update({
        where: { id: postId },
        data: {
          content: updatedContent as unknown as Prisma.InputJsonValue,
          currentVersion: newVersion,
          versions: {
            create: {
              version: newVersion,
              content: updatedContent as unknown as Prisma.InputJsonValue,
              feedback: userPrompt ? `AI caption regeneration: ${userPrompt}` : 'AI caption regeneration',
            },
          },
        },
        include: { versions: true },
      });

      return NextResponse.json({ success: true, post: updatedPost, content: updatedContent });
    }

    if (action === 'update_creative_direction') {
      const currentContent = (post.content || {}) as unknown as PostContent;
      const incomingDirection = body.creativeDirection || {};
      const resolvedDirection = parseCreativeDirection(
        incomingDirection,
        typeof body.userOverrides === 'string'
          ? body.userOverrides
          : incomingDirection?.userOverrides
      );

      const updatedContent: PostContent = {
        ...currentContent,
        creativeDirection: resolvedDirection,
      };

      const newVersion = post.currentVersion + 1;
      const updatedPost = await prisma.post.update({
        where: { id: postId },
        data: {
          content: updatedContent as unknown as Prisma.InputJsonValue,
          currentVersion: newVersion,
          versions: {
            create: {
              version: newVersion,
              content: updatedContent as unknown as Prisma.InputJsonValue,
              feedback: 'Updated creative direction',
            },
          },
        },
        include: { versions: true, idea: true },
      });

      return NextResponse.json({
        success: true,
        post: { ...updatedPost, ideaTitle: updatedPost.idea?.title || updatedPost.title },
        content: updatedContent,
      });
    }

    if (action === 'regenerate_reel') {
      const currentContent = (post.content || {}) as unknown as PostContent;
      if (currentContent.format !== 'video' && !currentContent.reel) {
        return NextResponse.json({ error: 'Post is not a video/reel draft' }, { status: 400 });
      }

      const hasCloudStorage = await hasConnectedCloudStorage(userId);
      if (!hasCloudStorage) {
        return NextResponse.json(buildCloudinaryRequiredPayload(), { status: 400 });
      }

      const aiCreds = await getResolvedAiCredentials(userId);
      const updatedDirection = body.creativeDirection
        ? parseCreativeDirection(body.creativeDirection)
        : parseCreativeDirection(currentContent.creativeDirection);

      const queuedContent: PostContent = {
        ...currentContent,
        creativeDirection: updatedDirection,
        assetStatus: {
          ...(currentContent.assetStatus || {}),
          reel: { status: 'queued', updatedAt: new Date().toISOString() },
        },
      };

      const updatedPost = await prisma.post.update({
        where: { id: postId },
        data: { content: queuedContent as unknown as Prisma.InputJsonValue },
        include: { versions: true, idea: true },
      });

      const ideaContent = (
        post.idea && typeof post.idea.content === 'object' && post.idea.content !== null
          ? post.idea.content
          : {}
      ) as Record<string, unknown>;

      startBackgroundReelRenderStage(
        post.id,
        { title: post.title, content: ideaContent },
        queuedContent,
        aiCreds,
        userId
      );

      return NextResponse.json({
        success: true,
        post: { ...updatedPost, ideaTitle: updatedPost.idea?.title || updatedPost.title },
        content: queuedContent,
      });
    }

    if (action === 'critique') {
      const currentContent = (post.content || {}) as unknown as PostContent;
      const ideaContent = (
        post.idea && typeof post.idea.content === 'object' && post.idea.content !== null
          ? post.idea.content
          : {}
      ) as Record<string, unknown>;

      let existingSources: GroundingSource[] =
        Array.isArray(currentContent.sources) && currentContent.sources.length > 0
          ? currentContent.sources
          : Array.isArray(ideaContent.sources)
            ? (ideaContent.sources as GroundingSource[])
            : [];
      let userPrompt =
        currentContent.sourcePrompt ||
        (typeof ideaContent.sourcePrompt === 'string' ? ideaContent.sourcePrompt : undefined);

      if (existingSources.length === 0 && post.idea?.sessionId) {
        const recovered = await recoverSessionGrounding(post.idea.sessionId);
        if (recovered.sources.length > 0) existingSources = recovered.sources;
        if (!userPrompt && recovered.sourcePrompt) userPrompt = recovered.sourcePrompt;
      }

      const aiCreds = await getResolvedAiCredentials(userId);
      const critique = await critiquePostDraft({
        title: post.title,
        content: currentContent,
        platform: post.platform as Platform,
        userPrompt,
        existingSources,
        aiCreds,
        userId,
        enableExtraSearch: true,
      });

      const updatedContent: PostContent = {
        ...currentContent,
        sources: critique.verifiedSources,
        ...(userPrompt ? { sourcePrompt: userPrompt } : {}),
        critique: {
          ...critique,
          autoRevised: false,
        },
      };

      const updatedPost = await prisma.post.update({
        where: { id: postId },
        data: { content: updatedContent as unknown as Prisma.InputJsonValue },
        include: { versions: true, idea: true },
      });

      return NextResponse.json({
        success: true,
        post: { ...updatedPost, ideaTitle: updatedPost.idea?.title || updatedPost.title },
        critique: updatedContent.critique,
      });
    }

    if (action === 'apply_critique') {
      const currentContent = (post.content || {}) as unknown as PostContent;
      const ideaContent = (
        post.idea && typeof post.idea.content === 'object' && post.idea.content !== null
          ? post.idea.content
          : {}
      ) as Record<string, unknown>;

      let existingSources: GroundingSource[] =
        Array.isArray(currentContent.sources) && currentContent.sources.length > 0
          ? currentContent.sources
          : Array.isArray(ideaContent.sources)
            ? (ideaContent.sources as GroundingSource[])
            : [];
      let userPrompt =
        currentContent.sourcePrompt ||
        (typeof ideaContent.sourcePrompt === 'string' ? ideaContent.sourcePrompt : undefined);

      if (existingSources.length === 0 && post.idea?.sessionId) {
        const recovered = await recoverSessionGrounding(post.idea.sessionId);
        if (recovered.sources.length > 0) existingSources = recovered.sources;
        if (!userPrompt && recovered.sourcePrompt) userPrompt = recovered.sourcePrompt;
      }

      const aiCreds = await getResolvedAiCredentials(userId);
      const baseCritique =
        currentContent.critique ||
        (await critiquePostDraft({
          title: post.title,
          content: currentContent,
          platform: post.platform as Platform,
          userPrompt,
          existingSources,
          aiCreds,
          userId,
          enableExtraSearch: true,
        }));

      const previousScore = currentContent.critique?.overallScore;
      const previousCaption = (currentContent.caption || '').trim();
      const previousHashtags = (currentContent.hashtags || []).join(' ').trim();
      const previousSlides = Array.isArray(currentContent.slides) ? currentContent.slides : [];

      const revisedContent = await reviseDraftFromCritique({
        title: post.title,
        content: currentContent,
        critique: baseCritique,
        platform: post.platform as Platform,
        userPrompt,
        aiCreds,
        userId,
      });

      const { slides: syncedSlides, changedSlideNumbers } = await rerenderChangedSlides({
        previousSlides,
        nextSlides: Array.isArray(revisedContent.slides) ? revisedContent.slides : [],
        content: revisedContent,
        previousDirection: currentContent.creativeDirection,
        postTitle: post.title,
        platform: post.platform as Platform,
        userId,
        postId,
      });

      const nextSlideStatuses = { ...(currentContent.assetStatus?.slides || {}) };
      const nowIso = new Date().toISOString();
      changedSlideNumbers.forEach((num) => {
        const slideObj = syncedSlides[num - 1];
        if (slideObj?.id) {
          nextSlideStatuses[slideObj.id] = { status: 'ready', updatedAt: nowIso };
        }
      });

      const syncedDraft: PostContent = {
        ...revisedContent,
        slides: syncedSlides,
        assetStatus: {
          ...(currentContent.assetStatus || {}),
          slides: nextSlideStatuses,
        },
      };

      const reScored = await critiquePostDraft({
        title: post.title,
        content: syncedDraft,
        platform: post.platform as Platform,
        userPrompt,
        existingSources: baseCritique.verifiedSources,
        aiCreds,
        userId,
        enableExtraSearch: false,
      });

      const fixSummary: string[] = [];
      if (changedSlideNumbers.length > 0) {
        fixSummary.push(
          `Updated copy & re-rendered visual for Slide${changedSlideNumbers.length > 1 ? 's' : ''} ${changedSlideNumbers.join(', ')}`
        );
      }
      if ((syncedDraft.caption || '').trim() !== previousCaption) {
        fixSummary.push('Refined caption copy to align with verified facts');
      }
      if ((syncedDraft.hashtags || []).join(' ').trim() !== previousHashtags) {
        fixSummary.push('Updated hashtags for platform fit');
      }
      if (typeof previousScore === 'number') {
        fixSummary.push(`Fact score updated: ${previousScore} → ${reScored.overallScore}`);
      }
      if (fixSummary.length === 0) {
        fixSummary.push('No copy changes were required — re-verified against sources.');
      }

      const finalContent: PostContent = {
        ...syncedDraft,
        sources: reScored.verifiedSources,
        ...(userPrompt ? { sourcePrompt: userPrompt } : {}),
        critique: {
          ...reScored,
          extraVerificationQueries: baseCritique.extraVerificationQueries,
          autoRevised: true,
          lastFixSummary: fixSummary,
        },
      };

      const newVersion = post.currentVersion + 1;
      const updatedPost = await prisma.post.update({
        where: { id: postId },
        data: {
          content: finalContent as unknown as Prisma.InputJsonValue,
          status: 'IN_REVISION' as PostStatus,
          currentVersion: newVersion,
          versions: {
            create: {
              version: newVersion,
              content: finalContent as unknown as Prisma.InputJsonValue,
              feedback: `Applied AI critique fact-check fixes (${fixSummary[0]})`,
            },
          },
        },
        include: { versions: true, idea: true },
      });

      return NextResponse.json({
        success: true,
        post: { ...updatedPost, ideaTitle: updatedPost.idea?.title || updatedPost.title },
        content: finalContent,
        fixSummary,
      });
    }

    if (action === 'update_pinterest_meta') {
      const currentContent = (post.content || {}) as unknown as PostContent;
      const rawUrl =
        typeof body.destinationUrl === 'string' ? body.destinationUrl.trim() : '';
      const urlCheck = validateAffiliateDestinationUrl(rawUrl);
      if (!urlCheck.valid) {
        return NextResponse.json({ error: urlCheck.error }, { status: 400 });
      }

      const affiliateDisclosure =
        typeof body.affiliateDisclosure === 'boolean'
          ? body.affiliateDisclosure
          : Boolean(currentContent.affiliateDisclosure);

      const updatedContent: PostContent = {
        ...currentContent,
        destinationUrl: urlCheck.normalizedUrl || undefined,
        boardId:
          typeof body.boardId === 'string' && body.boardId.trim()
            ? body.boardId.trim()
            : undefined,
        boardName:
          typeof body.boardName === 'string' && body.boardName.trim()
            ? body.boardName.trim()
            : undefined,
        affiliateDisclosure,
        caption: appendAffiliateDisclosure(currentContent.caption || '', affiliateDisclosure),
      };

      const newVersion = post.currentVersion + 1;
      const updatedPost = await prisma.post.update({
        where: { id: postId },
        data: {
          content: updatedContent as unknown as Prisma.InputJsonValue,
          currentVersion: newVersion,
          versions: {
            create: {
              version: newVersion,
              content: updatedContent as unknown as Prisma.InputJsonValue,
              feedback: 'Updated Pinterest affiliate link & board',
            },
          },
        },
        include: { versions: true, idea: true },
      });

      return NextResponse.json({
        success: true,
        post: { ...updatedPost, ideaTitle: updatedPost.idea?.title || updatedPost.title },
        content: updatedContent,
        ...(urlCheck.warning ? { warning: urlCheck.warning } : {}),
      });
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  } catch (error) {
    console.error('Draft action error:', error);
    return NextResponse.json({ error: 'Failed to process action' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const user = await getAuthUser();
    if (!user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const userId = user.id;
    const { searchParams } = new URL(request.url);
    const postId = searchParams.get('postId');

    if (!postId) {
      return NextResponse.json({ error: 'postId is required' }, { status: 400 });
    }

    const post = await prisma.post.findFirst({
      where: { id: postId, userId },
    });

    if (!post) {
      return NextResponse.json({ error: 'Post not found' }, { status: 404 });
    }

    await prisma.post.delete({
      where: { id: postId },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Draft delete error:', error);
    return NextResponse.json({ error: 'Failed to delete draft' }, { status: 500 });
  }
}