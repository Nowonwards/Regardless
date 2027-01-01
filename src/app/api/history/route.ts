import { NextRequest, NextResponse } from 'next/server';
import { getAuthUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { Platform, PostStatus } from '@/types';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const user = await getAuthUser();
    if (!user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const userId = user.id;
    const { searchParams } = new URL(request.url);
    const rawPlatform = searchParams.get('platform');
    const platform =
      rawPlatform && rawPlatform !== 'all' ? (rawPlatform as Platform) : null;
    const search = searchParams.get('search')?.trim() || '';
    const limit = Math.min(
      50,
      Math.max(1, parseInt(searchParams.get('limit') || '10', 10) || 10)
    );
    const pageParam = searchParams.get('page');
    const cursor = searchParams.get('cursor');

    const where: Record<string, unknown> = {
      userId,
      status: 'POSTED' as PostStatus,
    };

    if (platform) where.platform = platform;
    if (search) {
      where.title = { contains: search, mode: 'insensitive' };
    }

    // Numbered page pagination (default when cursor is not supplied)
    if (pageParam || !cursor) {
      const page = Math.max(1, parseInt(pageParam || '1', 10) || 1);
      const [total, posts] = await Promise.all([
        prisma.post.count({ where }),
        prisma.post.findMany({
          where,
          skip: (page - 1) * limit,
          take: limit,
          orderBy: [{ publishedAt: 'desc' }, { createdAt: 'desc' }],
          include: {
            idea: true,
            publishAttempts: { orderBy: { attemptedAt: 'desc' } },
          },
        }),
      ]);

      const totalPages = Math.max(1, Math.ceil(total / limit));
      const hasNextPage = page < totalPages;
      const hasPrevPage = page > 1;

      return NextResponse.json({
        posts,
        pagination: {
          page,
          limit,
          total,
          totalPages,
          hasNextPage,
          hasPrevPage,
        },
        nextCursor: hasNextPage && posts.length > 0 ? posts[posts.length - 1].id : undefined,
      });
    }

    // Legacy cursor pagination fallback
    const posts = await prisma.post.findMany({
      where,
      take: limit + 1,
      cursor: cursor ? { id: cursor } : undefined,
      orderBy: [{ publishedAt: 'desc' }, { createdAt: 'desc' }],
      include: {
        idea: true,
        publishAttempts: { orderBy: { attemptedAt: 'desc' } },
      },
    });

    let nextCursor: string | undefined;
    if (posts.length > limit) {
      const nextPost = posts.pop();
      nextCursor = nextPost!.id;
    }

    return NextResponse.json({ posts, nextCursor });
  } catch (error) {
    console.error('History fetch error:', error);
    return NextResponse.json({ error: 'Failed to fetch history' }, { status: 500 });
  }
}
