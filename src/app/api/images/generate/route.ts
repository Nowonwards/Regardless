import { NextRequest, NextResponse } from 'next/server';
import { getAuthUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { buildSlideOgImageUrl, renderSlideImageBuffer } from '@/lib/og/slide-generator';
import { generateSlideImage, SlideTypographyData } from '@/lib/composio';
import { getResolvedAiCredentials, ResolvedAiCredentials } from '@/lib/ai-config';
import { generateDirectGeminiImage } from '@/lib/gemini';
import { generateHiggsfieldSlideImage } from '@/lib/video/higgsfield';
import { mapWithConcurrency } from '@/lib/async-utils';
import {
  CreativeDirection,
  SlideAspectRatio,
  getPlatformSlideAspectRatio,
  parseCreativeDirection,
} from '@/lib/creative-direction';
import { mirrorRemoteAssetToStorage, saveAssetFile } from '@/lib/storage/local-storage';
import { buildCloudinaryRequiredPayload } from '@/lib/storage/cloudinary';
import { hasConnectedCloudStorage } from '@/lib/storage/provider';
import { PostContent } from '@/types';
import { Prisma } from '@prisma/client';

/**
 * Generates an AI slide visual using the user's configured slide provider
 * (Direct Gemini, Composio Gemini, or Higgsfield).
 */
async function generateAiSlideWithRouting(
  slideData: SlideTypographyData,
  aiCreds: ResolvedAiCredentials,
  userId: string,
  postId: string,
  aspectRatio: SlideAspectRatio
): Promise<string | null> {
  if (aiCreds.routing.slideProvider === 'gemini' && aiCreds.geminiApiKey) {
    return generateDirectGeminiImage(slideData, {
      apiKey: aiCreds.geminiApiKey,
      model: aiCreds.geminiImageModel,
      aspectRatio,
      userId,
      postId,
      slideNumber: slideData.slideNumber,
      label: slideData.factLine,
    });
  }
  if (aiCreds.routing.slideProvider === 'higgsfield' && aiCreds.higgsfieldKey) {
    const url = await generateHiggsfieldSlideImage(slideData, aiCreds.higgsfieldKey, aspectRatio);
    return url
      ? mirrorRemoteAssetToStorage(url, {
          userId,
          postId,
          slideNumber: slideData.slideNumber,
          label: slideData.factLine,
        })
      : null;
  }
  if (aiCreds.routing.slideProvider === 'composio_gemini' && aiCreds.composioApiKey) {
    const url = await generateSlideImage(slideData, userId, aspectRatio, aiCreds.composioApiKey);
    return url
      ? mirrorRemoteAssetToStorage(url, {
          userId,
          postId,
          slideNumber: slideData.slideNumber,
          label: slideData.factLine,
        })
      : null;
  }

  // Fallback when slideProvider is og_typography but user explicitly triggered AI regeneration
  if (aiCreds.geminiApiKey) {
    return generateDirectGeminiImage(slideData, {
      apiKey: aiCreds.geminiApiKey,
      model: aiCreds.geminiImageModel,
      aspectRatio,
      userId,
      postId,
      slideNumber: slideData.slideNumber,
      label: slideData.factLine,
    });
  }
  if (aiCreds.composioApiKey) {
    const url = await generateSlideImage(slideData, userId, aspectRatio, aiCreds.composioApiKey);
    return url
      ? mirrorRemoteAssetToStorage(url, {
          userId,
          postId,
          slideNumber: slideData.slideNumber,
          label: slideData.factLine,
        })
      : null;
  }
  if (aiCreds.higgsfieldKey) {
    const url = await generateHiggsfieldSlideImage(slideData, aiCreds.higgsfieldKey, aspectRatio);
    return url
      ? mirrorRemoteAssetToStorage(url, {
          userId,
          postId,
          slideNumber: slideData.slideNumber,
          label: slideData.factLine,
        })
      : null;
  }
  return null;
}

import { SlideLayoutArchetype, SlideBentoItem } from '@/types';

async function generateTemplateSlideAndStore(params: {
  headline: string;
  take: string;
  slideNumber: number;
  totalSlides: number;
  direction: CreativeDirection;
  aspectRatio: SlideAspectRatio;
  userId: string;
  postId: string;
  layout?: SlideLayoutArchetype;
  kicker?: string;
  metricValue?: string;
  metricLabel?: string;
  bentoItems?: SlideBentoItem[];
}): Promise<string> {
  try {
    const pngBuffer = await renderSlideImageBuffer({
      headline: params.headline,
      take: params.take,
      slideNumber: params.slideNumber,
      totalSlides: params.totalSlides,
      handle: params.direction.handle || '@regardless.ai',
      direction: params.direction,
      aspectRatio: params.aspectRatio,
      layout: params.layout,
      kicker: params.kicker,
      metricValue: params.metricValue,
      metricLabel: params.metricLabel,
      bentoItems: params.bentoItems,
    });
    const stored = await saveAssetFile(
      'uploads',
      `og-slide-${Date.now()}-${params.slideNumber}.png`,
      pngBuffer,
      {
        userId: params.userId,
        postId: params.postId,
        kind: 'slide',
        slideNumber: params.slideNumber,
        label: params.headline,
        mimeType: 'image/png',
      }
    );
    return stored.publicUrl;
  } catch (err) {
    console.warn('[Images] Template PNG cloud render fallback:', err);
    return buildSlideOgImageUrl({
      headline: params.headline,
      take: params.take,
      slideNumber: params.slideNumber,
      totalSlides: params.totalSlides,
      handle: params.direction.handle || '@regardless.ai',
      direction: params.direction,
      aspectRatio: params.aspectRatio,
      layout: params.layout,
      kicker: params.kicker,
      metricValue: params.metricValue,
      metricLabel: params.metricLabel,
      bentoItems: params.bentoItems,
    });
  }
}

function isTemplateSlideImage(url?: string | null): boolean {
  if (!url) return true;
  if (url.startsWith('/api/og/slide') || url.includes('/api/og/slide?')) return true;
  return /\/og-slide-[^/]+\.(png|jpg|jpeg|webp)(\?|$)/i.test(url);
}

function isCustomSlideImage(url?: string | null): boolean {
  return Boolean(url && !isTemplateSlideImage(url));
}

export async function POST(request: NextRequest) {
  try {
    const user = await getAuthUser();
    if (!user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const userId = user.id;
    const hasCloudStorage = await hasConnectedCloudStorage(userId);
    if (!hasCloudStorage) {
      return NextResponse.json(buildCloudinaryRequiredPayload(), { status: 400 });
    }

    const body = await request.json();
    const {
      postId,
      slideId,
      generateAll,
      mode = 'template',
      headline,
      take,
      prompt,
      creativeDirection: rawDirection,
    } = body;

    if (!postId) {
      return NextResponse.json({ error: 'Missing postId' }, { status: 400 });
    }

    const post = await prisma.post.findUnique({
      where: { id: postId },
      include: { versions: { orderBy: { version: 'desc' }, take: 1 }, idea: true },
    });

    if (!post || post.userId !== userId) {
      return NextResponse.json({ error: 'Post not found' }, { status: 404 });
    }

    const content = post.content as unknown as PostContent;
    if (!content || !content.slides || content.slides.length === 0) {
      return NextResponse.json({ error: 'Invalid post content' }, { status: 400 });
    }

    const prevDirection = content.creativeDirection
      ? parseCreativeDirection(content.creativeDirection)
      : null;
    const direction = parseCreativeDirection(rawDirection || content.creativeDirection);
    const directionChanged = Boolean(
      rawDirection &&
        (!prevDirection || JSON.stringify(prevDirection) !== JSON.stringify(direction))
    );
    const aspectRatio = getPlatformSlideAspectRatio(post.platform, content.format);
    const aiCreds = mode === 'ai' ? await getResolvedAiCredentials(userId) : null;
    const nowIso = new Date().toISOString();
    const nextSlideStatus = { ...(content.assetStatus?.slides || {}) };

    if (generateAll) {
      const updatedSlides = await mapWithConcurrency(
        content.slides,
        3,
        async (slide, idx) => {
          const factLine = slide.headline || (idx === 0 ? post.title : `Key Point ${idx + 1}`);
          const takeLine = slide.body || slide.text || '';

          if (mode === 'ai' && aiCreds) {
            const aiPrompt = slide.imagePrompt || `${post.title} - ${factLine}`;
            let aiError: string | undefined;
            try {
              const aiUrl = await generateAiSlideWithRouting(
                {
                  factLine,
                  takeLine,
                  slideNumber: idx + 1,
                  totalSlides: content.slides.length,
                  imagePrompt: aiPrompt,
                  creativeDirection: direction,
                  handle: direction.handle,
                },
                aiCreds,
                userId,
                post.id,
                aspectRatio
              );
              if (aiUrl) {
                nextSlideStatus[slide.id] = { status: 'ready', updatedAt: nowIso };
                return { ...slide, imageUrl: aiUrl };
              }
              aiError = 'AI image generation returned no URL; fell back to styled typography card.';
            } catch (e) {
              console.warn(`AI visual generation failed for slide ${slide.id}:`, e);
              aiError = e instanceof Error ? e.message : 'AI visual generation failed';
            }

            if (!isCustomSlideImage(slide.imageUrl) || directionChanged) {
              const fallbackUrl = await generateTemplateSlideAndStore({
                headline: factLine,
                take: takeLine,
                slideNumber: idx + 1,
                totalSlides: content.slides.length,
                direction,
                aspectRatio,
                userId,
                postId: post.id,
                layout: slide.layout,
                kicker: slide.kicker,
                metricValue: slide.metricValue,
                metricLabel: slide.metricLabel,
                bentoItems: slide.bentoItems,
              });
              nextSlideStatus[slide.id] = {
                status: 'failed',
                error: aiError,
                updatedAt: nowIso,
              };
              return { ...slide, imageUrl: fallbackUrl };
            }

            nextSlideStatus[slide.id] = {
              status: 'failed',
              error: aiError,
              updatedAt: nowIso,
            };
            return slide;
          }

          const imageUrl = await generateTemplateSlideAndStore({
            headline: factLine,
            take: takeLine,
            slideNumber: idx + 1,
            totalSlides: content.slides.length,
            direction,
            aspectRatio,
            userId,
            postId: post.id,
            layout: slide.layout,
            kicker: slide.kicker,
            metricValue: slide.metricValue,
            metricLabel: slide.metricLabel,
            bentoItems: slide.bentoItems,
          });
          nextSlideStatus[slide.id] = { status: 'ready', updatedAt: nowIso };
          return {
            ...slide,
            imageUrl,
          };
        }
      );

      const updatedContent: PostContent = {
        ...content,
        creativeDirection: direction,
        slides: updatedSlides,
        assetStatus: {
          ...(content.assetStatus || {}),
          slides: nextSlideStatus,
        },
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
              feedback:
                mode === 'ai'
                  ? 'Regenerated all slide visuals with AI'
                  : 'Regenerated all slide card templates',
            },
          },
        },
        include: { versions: true, idea: true },
      });

      return NextResponse.json({
        success: true,
        post: {
          ...updatedPost,
          ideaTitle: updatedPost.idea?.title || updatedPost.title,
        },
      });
    }

    // Single slide generation
    const slideIndex = content.slides.findIndex((s) => s.id === slideId);
    const targetIdx = slideIndex >= 0 ? slideIndex : 0;
    const targetSlide = content.slides[targetIdx];
    const factLine =
      headline || targetSlide.headline || (targetIdx === 0 ? post.title : `Key Point ${targetIdx + 1}`);
    const takeLine = take || targetSlide.body || targetSlide.text || '';

    let imageUrl: string | null = null;
    let slideError: string | undefined;

    if (mode === 'ai' && aiCreds) {
      const aiPrompt = prompt || targetSlide.imagePrompt || `${post.title} - ${factLine}`;
      try {
        imageUrl = await generateAiSlideWithRouting(
          {
            factLine,
            takeLine,
            slideNumber: targetIdx + 1,
            totalSlides: content.slides.length,
            imagePrompt: aiPrompt,
            creativeDirection: direction,
            handle: direction.handle,
          },
          aiCreds,
          userId,
          post.id,
          aspectRatio
        );
        if (!imageUrl) {
          slideError = 'AI image provider returned no image.';
        }
      } catch (e) {
        slideError = e instanceof Error ? e.message : 'AI slide generation failed';
      }
    }

    if (!imageUrl) {
      if (mode === 'ai' && isCustomSlideImage(targetSlide.imageUrl) && !directionChanged) {
        // Preserve existing valid AI or uploaded image on transient failure
        imageUrl = targetSlide.imageUrl!;
      } else {
        imageUrl = await generateTemplateSlideAndStore({
          headline: factLine,
          take: takeLine,
          slideNumber: targetIdx + 1,
          totalSlides: content.slides.length,
          direction,
          aspectRatio,
          userId,
          postId: post.id,
          layout: targetSlide.layout,
          kicker: targetSlide.kicker,
          metricValue: targetSlide.metricValue,
          metricLabel: targetSlide.metricLabel,
          bentoItems: targetSlide.bentoItems,
        });
      }
    }

    if (!imageUrl) {
      return NextResponse.json({ error: 'Failed to generate slide image' }, { status: 500 });
    }

    nextSlideStatus[targetSlide.id] = slideError
      ? { status: 'failed', error: slideError, updatedAt: nowIso }
      : { status: 'ready', updatedAt: nowIso };

    const updatedSlides = [...content.slides];
    updatedSlides[targetIdx] = {
      ...updatedSlides[targetIdx],
      headline: headline || updatedSlides[targetIdx].headline,
      body: take || updatedSlides[targetIdx].body,
      imageUrl,
    };

    const updatedContent: PostContent = {
      ...content,
      creativeDirection: direction,
      slides: updatedSlides,
      assetStatus: {
        ...(content.assetStatus || {}),
        slides: nextSlideStatus,
      },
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
            feedback: `Regenerated slide visual for slide ${targetIdx + 1}`,
          },
        },
      },
      include: { versions: true, idea: true },
    });

    return NextResponse.json({
      success: true,
      imageUrl,
      post: {
        ...updatedPost,
        ideaTitle: updatedPost.idea?.title || updatedPost.title,
      },
    });
  } catch (error) {
    console.error('Image generation route error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
