import { NextResponse } from 'next/server';
import { getAuthUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { listPinterestBoards } from '@/lib/composio';

export const dynamic = 'force-dynamic';

/**
 * GET /api/platforms/pinterest/boards
 * Returns Pinterest boards for the authenticated user via Composio.
 */
export async function GET() {
  try {
    const user = await getAuthUser();
    if (!user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const connection = await prisma.platformConnection.findUnique({
      where: {
        userId_platform: {
          userId: user.id,
          platform: 'PINTEREST',
        },
      },
      select: { status: true },
    });

    if (!connection || connection.status !== 'CONNECTED') {
      return NextResponse.json({ connected: false, boards: [] });
    }

    const boards = await listPinterestBoards(user.id);
    return NextResponse.json({ connected: true, boards });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to fetch Pinterest boards';
    console.error('[/api/platforms/pinterest/boards GET]', message);
    return NextResponse.json({ connected: true, boards: [], error: message }, { status: 500 });
  }
}
