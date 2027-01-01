import { NextRequest, NextResponse } from 'next/server';
import { getAuthUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const user = await getAuthUser();
    if (!user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const q = (searchParams.get('q') || '').trim();

    if (!q) {
      return NextResponse.json({ drafts: [], ideas: [], published: [] });
    }

    const userId = user.id;

    const [drafts, ideas, published] = await Promise.all([
      prisma.post.findMany({
        where: {
          userId,
          status: { not: 'POSTED' },
          title: { contains: q, mode: 'insensitive' },
        },
        select: {
          id: true,
          title: true,
          content: true,
          platform: true,
          status: true,
          updatedAt: true,
        },
        orderBy: { updatedAt: 'desc' },
        take: 5,
      }),
      prisma.idea.findMany({
        where: {
          userId,
          OR: [
            { title: { contains: q, mode: 'insensitive' } },
            { description: { contains: q, mode: 'insensitive' } },
          ],
        },
        select: {
          id: true,
          title: true,
          description: true,
          status: true,
          updatedAt: true,
        },
        orderBy: { updatedAt: 'desc' },
        take: 5,
      }),
      prisma.post.findMany({
        where: {
          userId,
          status: 'POSTED',
          title: { contains: q, mode: 'insensitive' },
        },
        select: {
          id: true,
          title: true,
          content: true,
          platform: true,
          status: true,
          updatedAt: true,
        },
        orderBy: { updatedAt: 'desc' },
        take: 5,
      }),
    ]);

    const mappedDrafts = drafts.map((p) => ({
      id: p.id,
      title: p.title,
      caption: (p.content as any)?.caption || '',
      platform: p.platform,
      status: p.status,
      updatedAt: p.updatedAt,
    }));

    const mappedIdeas = ideas.map((i) => ({
      id: i.id,
      title: i.title,
      topic: i.description ? i.description.slice(0, 40) : '',
      status: i.status,
      updatedAt: i.updatedAt,
    }));

    const mappedPublished = published.map((p) => ({
      id: p.id,
      title: p.title,
      caption: (p.content as any)?.caption || '',
      platform: p.platform,
      status: p.status,
      updatedAt: p.updatedAt,
    }));

    return NextResponse.json({
      drafts: mappedDrafts,
      ideas: mappedIdeas,
      published: mappedPublished,
    });
  } catch (error: any) {
    console.error('[/api/search GET]', error);
    return NextResponse.json(
      { error: error?.message || 'Search request failed' },
      { status: 500 }
    );
  }
}
