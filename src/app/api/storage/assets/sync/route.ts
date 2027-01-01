import { NextResponse } from 'next/server';
import { getAuthUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { parseCreativeDirection } from '@/lib/creative-direction';
import { parseSlideOgImageUrl, renderSlideImageBuffer } from '@/lib/og/slide-generator';
import { saveAssetFile } from '@/lib/storage/local-storage';
import { buildCloudinaryRequiredPayload } from '@/lib/storage/cloudinary';
import { hasConnectedCloudStorage } from '@/lib/storage/provider';
import { PostContent } from '@/types';
import { Prisma } from '@prisma/client';

/**
 * Finds any slides across the user's posts that still reference `/api/og/slide?...`,
 * renders their PNG images, uploads them to connected cloud storage, and links them to StorageAsset.
 */
export async function POST() {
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

    const posts = await prisma.post.findMany({
      where: { userId },
      orderBy: { updatedAt: 'desc' },
      select: {
        id: true,
        title: true,
        content: true,
        currentVersion: true,
      },
    });

    let syncedCount = 0;
    let postsUpdated = 0;

    for (const post of posts) {
      const content = (post.content || {}) as unknown as PostContent;
      if (!Array.isArray(content.slides) || content.slides.length === 0) {
        continue;
      }

      const needsSync = content.slides.some(
        (s) => typeof s?.imageUrl === 'string' && s.imageUrl.startsWith('/api/og/slide')
      );
      if (!needsSync) {
        continue;
      }

      const direction = parseCreativeDirection(content.creativeDirection);
      const nextSlideStatuses = { ...(content.assetStatus?.slides || {}) };
      const nowIso = new Date().toISOString();
      let postChanged = false;

      const updatedSlides = await Promise.all(
        content.slides.map(async (slide, idx) => {
          if (!slide?.imageUrl || !slide.imageUrl.startsWith('/api/og/slide')) {
            return slide;
          }

          const parsed = parseSlideOgImageUrl(slide.imageUrl);
          const headline =
            parsed?.headline ||
            slide.headline ||
            (idx === 0 ? post.title : `Takeaway ${idx + 1}`);
          const take = parsed?.take || slide.body || slide.text || '';

          try {
            const pngBuffer = await renderSlideImageBuffer({
              headline,
              take,
              slideNumber: parsed?.slideNumber || idx + 1,
              totalSlides: parsed?.totalSlides || content.slides.length,
              handle: parsed?.handle || direction.handle || '@regardless.ai',
              direction: parsed?.direction || direction,
            });

            const stored = await saveAssetFile(
              'uploads',
              `og-slide-${Date.now()}-${idx + 1}.png`,
              pngBuffer,
              {
                userId,
                postId: post.id,
                kind: 'slide',
                slideNumber: idx + 1,
                label: headline,
                mimeType: 'image/png',
              }
            );

            syncedCount += 1;
            postChanged = true;
            if (!nextSlideStatuses[slide.id]?.error) {
              nextSlideStatuses[slide.id] = { status: 'ready', updatedAt: nowIso };
            }

            return {
              ...slide,
              imageUrl: stored.publicUrl,
            };
          } catch (err) {
            console.warn(
              `[POST /api/storage/assets/sync] Failed to upload slide ${idx + 1} for post ${post.id}:`,
              err
            );
            return slide;
          }
        })
      );

      if (!postChanged) {
        continue;
      }

      const updatedContent: PostContent = {
        ...content,
        slides: updatedSlides,
        assetStatus: {
          ...(content.assetStatus || {}),
          slides: nextSlideStatuses,
        },
      };

      await prisma.post.update({
        where: { id: post.id },
        data: { content: updatedContent as unknown as Prisma.InputJsonValue },
      });
      await prisma.postVersion.updateMany({
        where: { postId: post.id, version: post.currentVersion },
        data: { content: updatedContent as unknown as Prisma.InputJsonValue },
      });

      postsUpdated += 1;
    }

    return NextResponse.json({
      success: true,
      syncedCount,
      postsUpdated,
    });
  } catch (error) {
    console.error('[POST /api/storage/assets/sync] Error:', error);
    return NextResponse.json(
      { error: 'Failed to sync slide assets to Cloudinary' },
      { status: 500 }
    );
  }
}
