import { NextRequest, NextResponse } from 'next/server';
import { getAuthUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { createDraftGenerationPrompt, createRevisionPrompt } from '@/lib/agents/prompts';
import { getResolvedAiCredentials } from '@/lib/ai-config';
import { generateTextWithRouting } from '@/lib/ai-text';
import { parseCreativeDirection } from '@/lib/creative-direction';
import { inferBrandAndMoodDirection } from '@/lib/brand-dna';
import { mapWithConcurrency } from '@/lib/async-utils';
import { reconcileStaleReelStatus } from '@/lib/video/reel-queue';
import {
  normalizeFormat,
  parseGeneratedDraft,
  generateDraftTextStage,
  resolveCreativeDirectionStage,
  generateSlideAssetsStage,
  startBackgroundReelRenderStage,
} from '@/lib/drafts/pipeline';
import { Platform, PostStatus, PostContent } from '@/types';
import { Prisma } from '@prisma/client';
import { createNotification } from '@/lib/notifications';
import {
  buildCloudinaryRequiredPayload,
  isVisualPostFormat,
  linkStorageAssetsToPost,
} from '@/lib/storage/cloudinary';
import { hasConnectedCloudStorage } from '@/lib/storage/provider';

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
              }) as Prisma.InputJsonValue,
              status: 'SELECTED' as PostStatus,
              selected: true,
            },
          });
        }

        if (!ideaObj) return null;

        const platform = ideaObj.platform as Platform;
        const ideaContent = (typeof ideaObj.content === 'object' && ideaObj.content !== null ? ideaObj.content : {}) as Record<string, any>;
        const rawFormat = (passedIdea?.suggestedFormat || ideaContent?.suggestedFormat || (ideaObj as any)?.suggestedFormat) as string | undefined;
        const targetFormat = normalizeFormat(rawFormat, platform);

        const aiCreds = await getResolvedAiCredentials(userId);

        // Stage (a): Text draft generation
        const draftContent = await generateDraftTextStage(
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
      const prompt = createRevisionPrompt(post.content as unknown as Record<string, unknown>, feedback, post.platform);
      const response = await generateTextWithRouting(prompt, aiCreds, {
        userId,
        purpose: 'draft',
        temperature: 0.7,
      });
      const jsonMatch = response.match(/\{[\s\S]*\}/);
      const revisedContent = JSON.parse(jsonMatch ? jsonMatch[0] : response) as PostContent;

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
        include: { versions: true },
      });

      return NextResponse.json({ post: updatedPost, content: revisedContent });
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