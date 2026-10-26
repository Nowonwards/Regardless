import { NextRequest, NextResponse } from 'next/server';
import { getAuthUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { generateCompletion } from '@/lib/ollama';
import { createDraftGenerationPrompt, createRevisionPrompt } from '@/lib/agents/prompts';
import { generateSlideImage, generateGeminiText, generateReelWithGemini } from '@/lib/composio';
import { generateHiggsfieldSlideImage, generateReelWithHiggsfield } from '@/lib/video/higgsfield';
import { getResolvedAiCredentials } from '@/lib/ai-config';
import { buildSlideOgImageUrl } from '@/lib/og/slide-generator';
import { generateLocalReelVideo } from '@/lib/video/reel-generator';
import { Platform, PostStatus, PostContent, PostFormat } from '@/types';
import { Prisma } from '@prisma/client';
import { createNotification } from '@/lib/notifications';

export async function GET(request: NextRequest) {
  try {
    const user = await getAuthUser();
    if (!user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const userId = user.id;

    const { searchParams } = new URL(request.url);
    const status = searchParams.get('status') as PostStatus | null;
    const platform = searchParams.get('platform') as Platform | null;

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

    const mappedPosts = posts.map((p) => ({
      ...p,
      ideaTitle: p.idea?.title || p.title,
    }));

    return NextResponse.json({ posts: mappedPosts });
  } catch (error) {
    console.error('Get drafts error:', error);
    return NextResponse.json({ error: 'Failed to fetch drafts' }, { status: 500 });
  }
}

function normalizeFormat(formatStr?: string, platform?: Platform): PostFormat {
  if (!formatStr) return platform === 'PINTEREST' ? 'pin' : 'carousel';
  const lower = String(formatStr).toLowerCase().replace(/_/g, '-');
  if (lower.includes('single') || lower === 'image') return 'single-image';
  if (lower.includes('reel') || lower.includes('video') || lower.includes('short')) return 'video';
  if (lower.includes('pin')) return 'pin';
  if (lower.includes('text')) return 'text';
  return 'carousel';
}

function parseGeneratedDraft(
  response: string,
  idea: { title: string; description: string; hook?: string; angle?: string; keyPoints?: string[]; hashtags?: string[]; content?: Record<string, unknown> },
  platform: Platform,
  targetFormat: PostFormat
): PostContent {
  const isSingle = targetFormat === 'single-image';
  const isReel = targetFormat === 'video';

  try {
    const jsonMatch = response.match(/```(?:json)?\s*([\s\S]*?)\s*```/) || [null, response];
    const raw = (jsonMatch[1] || response).trim();
    const parsed = JSON.parse(raw);
    if (parsed.slides && Array.isArray(parsed.slides) && parsed.slides.length > 0) {
      let rawSlides = parsed.slides;
      if (isSingle || isReel) {
        // Enforce exactly 1 slide for single image or video cover
        rawSlides = [rawSlides[0]];
      }

      const slides = rawSlides.map((s: any, idx: number) => ({
        id: s.id || `slide-${idx + 1}`,
        type: s.type || 'mixed',
        imagePrompt: s.imagePrompt || `Clean modern minimalist graphic for ${idea.title}`,
        text: s.text || s.body || '',
        headline: s.headline || (idx === 0 ? idea.title : `Takeaway ${idx + 1}`),
        body: s.body || s.text || idea.description || '',
        order: idx + 1,
      }));

      return {
        slides,
        caption: parsed.caption || `${idea.title}\n\n${idea.description || idea.hook || ''}`,
        hashtags: Array.isArray(parsed.hashtags) && parsed.hashtags.length > 0 ? parsed.hashtags : (idea.hashtags || ['#tech', '#programming', '#softwareengineering']),
        altTexts: Array.isArray(parsed.altTexts) ? parsed.altTexts : [slides[0]?.headline || idea.title],
        format: targetFormat,
        reel: isReel ? parsed.reel : undefined,
      };
    }
  } catch (err) {
    console.warn('Fallback draft generation parsing for idea:', idea.title);
  }

  const keyPoints = Array.isArray(idea.content?.keyPoints)
    ? (idea.content.keyPoints as string[])
    : Array.isArray(idea.keyPoints)
    ? idea.keyPoints
    : [];

  if (isSingle) {
    const slides = [
      {
        id: 'slide-1',
        type: 'mixed' as const,
        imagePrompt: `Clean, high-tech informative graphic for "${idea.title}", sharp minimalist aesthetics, dark mode coding vibe`,
        headline: idea.title,
        body: idea.description || idea.hook || keyPoints.join(' • '),
        text: idea.title,
        order: 1,
      },
    ];
    return {
      slides,
      caption: `${idea.title}\n\n${idea.description || ''}\n\nKey Highlights:\n${keyPoints.map((k) => `• ${k}`).join('\n')}\n\n${(idea.hashtags || ['#tech', '#programming']).join(' ')}`,
      hashtags: idea.hashtags || ['#tech', '#programming'],
      altTexts: [idea.title],
      format: 'single-image',
    };
  }

  if (isReel) {
    const slides = [
      {
        id: 'slide-1',
        type: 'mixed' as const,
        imagePrompt: `Vertical 9:16 video cover for "${idea.title}", high-tech typography, dark mode`,
        headline: idea.title,
        body: 'Instagram Reel • Tech Briefing',
        text: idea.title,
        order: 1,
      },
    ];
    return {
      slides,
      caption: `${idea.title}\n\n${idea.description || ''}\n\nKey Breakdown:\n${keyPoints.map((k) => `• ${k}`).join('\n')}\n\n${(idea.hashtags || ['#tech', '#developer', '#reel']).join(' ')}`,
      hashtags: idea.hashtags || ['#tech', '#developer', '#coding'],
      altTexts: [idea.title],
      format: 'video',
      reel: {
        durationSeconds: 45,
        scriptOverview: `Direct breakdown of ${idea.title}`,
        scenes: [],
      },
    };
  }

  const slides = [
    {
      id: 'slide-1',
      type: 'mixed' as const,
      imagePrompt: `High-tech visual for "${idea.title}", sharp minimalist aesthetics, dark mode coding vibe`,
      headline: idea.title,
      body: idea.hook || idea.description || '',
      text: idea.title,
      order: 1,
    },
    ...keyPoints.map((pt: string, idx: number) => ({
      id: `slide-${idx + 2}`,
      type: 'text' as const,
      imagePrompt: `Infographic background for step ${idx + 1}`,
      headline: `Takeaway ${idx + 1}`,
      body: pt,
      text: pt,
      order: idx + 2,
    })),
  ];

  return {
    slides,
    caption: `${idea.title}\n\n${idea.hook || ''}\n\n${idea.angle || ''}\n\n${(idea.hashtags || ['#tech', '#programming']).join(' ')}`,
    hashtags: idea.hashtags || ['#tech', '#programming', '#softwareengineering'],
    altTexts: slides.map((s) => s.headline),
    format: platform === 'PINTEREST' ? 'pin' : 'carousel',
  };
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

      const promises = targetTitles.map(async (title) => {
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

        const prompt = createDraftGenerationPrompt(
          {
            title: ideaObj.title,
            description: ideaObj.description,
            content: ideaContent as Record<string, unknown>,
            platform,
          },
          platform,
          targetFormat
        );

        const aiCreds = await getResolvedAiCredentials(userId);
        let draftContent: PostContent;

        try {
          const systemMsg = prompt.find((p) => p.role === 'system')?.content;
          const userMsg = prompt.find((p) => p.role === 'user')?.content || ideaObj.title;
          let rawText: string | null = null;

          if (aiCreds.routing.textProvider === 'ollama') {
            try {
              rawText = await generateCompletion(prompt, {
                apiKey: aiCreds.ollamaApiKey || undefined,
                host: aiCreds.ollamaBaseUrl,
                model: aiCreds.ollamaModel,
                temperature: 0.7,
              });
            } catch (ollamaErr) {
              console.warn('[Drafts] Ollama generation failed, falling back to Gemini:', ollamaErr);
              rawText = await generateGeminiText(userMsg, systemMsg, userId);
            }
          } else {
            // Default or composio_gemini
            rawText = await generateGeminiText(userMsg, systemMsg, userId);
            if (!rawText) {
              rawText = await generateCompletion(prompt, {
                apiKey: aiCreds.ollamaApiKey || undefined,
                host: aiCreds.ollamaBaseUrl,
                model: aiCreds.ollamaModel,
                temperature: 0.7,
              });
            }
          }

          draftContent = parseGeneratedDraft(rawText || '', ideaObj, platform, targetFormat);
        } catch (genError) {
          console.warn('Draft generation LLM call failed, using structured fallback:', genError);
          draftContent = parseGeneratedDraft('', ideaObj, platform, targetFormat);
        }

        // Generate AI visual images for each slide based on slideProvider routing
        if (draftContent.slides && draftContent.slides.length > 0) {
          draftContent.slides = await Promise.all(
            draftContent.slides.map(async (slide, idx) => {
              const headline = slide.headline || (idx === 0 ? ideaObj.title : `Takeaway ${idx + 1}`);
              const take = slide.body || slide.text || '';
              let aiImageUrl: string | null = null;

              if (aiCreds.routing.slideProvider === 'higgsfield') {
                try {
                  aiImageUrl = await generateHiggsfieldSlideImage(
                    {
                      factLine: headline,
                      takeLine: take,
                      slideNumber: idx + 1,
                      totalSlides: draftContent.slides.length,
                    },
                    aiCreds.higgsfieldKey || undefined
                  );
                } catch (hfErr) {
                  console.warn(`[Drafts] Higgsfield slide image error for slide ${idx + 1}:`, hfErr);
                }
              } else if (aiCreds.routing.slideProvider === 'composio_gemini') {
                try {
                  aiImageUrl = await generateSlideImage(
                    {
                      factLine: headline,
                      takeLine: take,
                      slideNumber: idx + 1,
                      totalSlides: draftContent.slides.length,
                    },
                    userId,
                    '4:5',
                    aiCreds.composioApiKey || undefined
                  );
                } catch (imgErr) {
                  console.warn(`[Drafts] Composio Gemini slide image error for slide ${idx + 1}:`, imgErr);
                }
              }

              return {
                ...slide,
                imageUrl: aiImageUrl || buildSlideOgImageUrl({
                  headline,
                  take,
                  slideNumber: idx + 1,
                  totalSlides: draftContent.slides.length,
                  handle: '@regardless.ai',
                }),
              };
            })
          );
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

        // If targetFormat is video / reel, create short video based on reelProvider routing!
        if (targetFormat === 'video') {
          try {
            const keyPoints = Array.isArray(ideaContent.keyPoints) ? ideaContent.keyPoints : [];
            let reelResult: any;

            if (aiCreds.routing.reelProvider === 'higgsfield') {
              reelResult = await generateReelWithHiggsfield(
                post.id,
                ideaObj.title,
                keyPoints,
                aiCreds.higgsfieldKey || undefined,
                draftContent.reel
              );
            } else if (aiCreds.routing.reelProvider === 'local_motion') {
              reelResult = await generateLocalReelVideo(
                post.id,
                draftContent.reel,
                ideaObj.title,
                keyPoints
              );
            } else {
              // Default: composio_gemini (Veo)
              reelResult = await generateReelWithGemini(
                post.id,
                ideaObj.title,
                keyPoints,
                userId,
                draftContent.reel,
                aiCreds.composioApiKey || undefined
              );
            }

            draftContent.reel = {
              durationSeconds: reelResult.durationSeconds,
              videoUrl: reelResult.videoUrl,
              localFilePath: reelResult.localFilePath,
              scenes: reelResult.scenes || [],
              scriptOverview: draftContent.reel?.scriptOverview || `Direct technical breakdown of ${ideaObj.title}`,
            };
            if (draftContent.slides?.[0]) {
              draftContent.slides[0].imageUrl = reelResult.posterUrl;
            }
            await prisma.post.update({
              where: { id: post.id },
              data: { content: draftContent as unknown as Prisma.InputJsonValue },
            });
            await prisma.postVersion.updateMany({
              where: { postId: post.id, version: 1 },
              data: { content: draftContent as unknown as Prisma.InputJsonValue },
            });
          } catch (reelErr) {
            console.error('[Reel] Generation error for post:', post.id, reelErr);
          }
        }

        await prisma.idea.update({
          where: { id: ideaObj.id },
          data: { status: 'DRAFTED' as PostStatus },
        });

        return post;
      });

      const results = await Promise.all(promises);
      const createdPosts = results.filter(Boolean);

      return NextResponse.json({ success: true, posts: createdPosts, count: createdPosts.length });
    }

    // 2. Direct single post creation
    const { ideaId, platform, title, content, scheduledAt } = body;

    if (!platform || !title || !content) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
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
        const systemMsg = prompt.find((p) => p.role === 'system')?.content;
        const userMsg = prompt.find((p) => p.role === 'user')?.content || idea.title;
        const geminiText = await generateGeminiText(userMsg, systemMsg, userId);
        const response = geminiText || (await generateCompletion(prompt));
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

      const prompt = createRevisionPrompt(post.content as unknown as Record<string, unknown>, feedback, post.platform);
      const response = await generateCompletion(prompt);
      const revisedContent = JSON.parse(response) as PostContent;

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

      const prompt: import('@/lib/ollama').OllamaMessage[] = [
        {
          role: 'system',
          content: `You are an expert social media copywriter for a tech, coding, and finance platform on ${post.platform}.
Your brand voice is sarcastic, opinionated, no-filter, and witty.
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
        const systemMsg = prompt.find((p) => p.role === 'system')?.content;
        const userMsg = prompt.find((p) => p.role === 'user')?.content || post.title;
        const aiCreds = await getResolvedAiCredentials(userId);

        let response = '';
        if (aiCreds.routing.textProvider === 'ollama') {
          try {
            response = await generateCompletion(prompt, {
              apiKey: aiCreds.ollamaApiKey || undefined,
              host: aiCreds.ollamaBaseUrl,
              model: aiCreds.ollamaModel,
              temperature: 0.8,
            });
          } catch {
            response = (await generateGeminiText(userMsg, systemMsg, userId)) || '';
          }
        } else {
          const geminiText = await generateGeminiText(userMsg, systemMsg, userId);
          response = geminiText || (await generateCompletion(prompt, {
            apiKey: aiCreds.ollamaApiKey || undefined,
            host: aiCreds.ollamaBaseUrl,
            model: aiCreds.ollamaModel,
            temperature: 0.8,
          }));
        }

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