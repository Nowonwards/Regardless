import { NextRequest, NextResponse } from 'next/server';
import { getAuthUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

import { formatChatTitle } from '@/lib/agents/prompts';

export async function GET(request: NextRequest) {
  try {
    const user = await getAuthUser();
    if (!user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const userId = user.id;

    // Prune abandoned empty sessions older than 10 minutes (where the user never sent a message)
    try {
      await prisma.chatSession.deleteMany({
        where: {
          userId,
          createdAt: {
            lt: new Date(Date.now() - 10 * 60 * 1000),
          },
          messages: {
            none: {
              role: 'user',
            },
          },
        },
      });
    } catch (cleanErr) {
      console.warn('Failed to prune empty sessions:', cleanErr);
    }

    const { searchParams } = new URL(request.url);
    const pageParam = searchParams.get('page');
    const search = searchParams.get('search')?.trim() || '';
    const limit = Math.min(
      50,
      Math.max(1, parseInt(searchParams.get('limit') || '10', 10) || 10)
    );

    const where: Record<string, unknown> = {
      userId,
      messages: {
        some: {
          role: 'user',
        },
      },
    };

    if (search) {
      where.OR = [
        { title: { contains: search, mode: 'insensitive' } },
        {
          messages: {
            some: {
              content: { contains: search, mode: 'insensitive' },
            },
          },
        },
      ];
    }

    if (pageParam) {
      const page = Math.max(1, parseInt(pageParam, 10) || 1);
      const [total, sessions] = await Promise.all([
        prisma.chatSession.count({ where }),
        prisma.chatSession.findMany({
          where,
          skip: (page - 1) * limit,
          take: limit,
          orderBy: { updatedAt: 'desc' },
          include: {
            messages: { orderBy: { createdAt: 'asc' } },
            ideas: true,
          },
        }),
      ]);

      for (const session of sessions) {
        if (!session.title || session.title.startsWith('Session ')) {
          const firstUserMsg = session.messages.find((m) => m.role === 'user');
          if (firstUserMsg) {
            const meta = (firstUserMsg.metadata as any) || {};
            const newTitle = formatChatTitle(firstUserMsg.content, meta.searchQuery);
            session.title = newTitle;
            await prisma.chatSession.update({
              where: { id: session.id },
              data: { title: newTitle },
            });
          }
        }
      }

      const totalPages = Math.max(1, Math.ceil(total / limit));
      return NextResponse.json({
        sessions,
        pagination: {
          page,
          limit,
          total,
          totalPages,
          hasNextPage: page < totalPages,
          hasPrevPage: page > 1,
        },
      });
    }

    const sessions = await prisma.chatSession.findMany({
      where,
      orderBy: { updatedAt: 'desc' },
      include: {
        messages: { orderBy: { createdAt: 'asc' } },
        ideas: true,
      },
    });

    // Backfill titles for existing sessions with generic "Session ..." title
    for (const session of sessions) {
      if (!session.title || session.title.startsWith('Session ')) {
        const firstUserMsg = session.messages.find((m) => m.role === 'user');
        if (firstUserMsg) {
          const meta = (firstUserMsg.metadata as any) || {};
          const newTitle = formatChatTitle(firstUserMsg.content, meta.searchQuery);
          session.title = newTitle;
          await prisma.chatSession.update({
            where: { id: session.id },
            data: { title: newTitle },
          });
        }
      }
    }

    return NextResponse.json({ sessions });
  } catch (error) {
    console.error('Sessions fetch error:', error);
    return NextResponse.json({ error: 'Failed to fetch sessions' }, { status: 500 });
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
    const { title, dateRangeStart, dateRangeEnd } = body;

    const session = await prisma.chatSession.create({
      data: {
        userId,
        title: title || `Session ${new Date().toLocaleDateString()}`,
        dateRangeStart: dateRangeStart ? new Date(dateRangeStart) : null,
        dateRangeEnd: dateRangeEnd ? new Date(dateRangeEnd) : null,
      },
    });

    await prisma.chatMessage.create({
      data: {
        sessionId: session.id,
        role: 'system',
        content: 'Welcome! I\'ll help you brainstorm social media post ideas. What platforms are you targeting, and what\'s your goal for this week?',
      },
    });

    return NextResponse.json({ session });
  } catch (error) {
    console.error('Session create error:', error);
    return NextResponse.json({ error: 'Failed to create session' }, { status: 500 });
  }
}