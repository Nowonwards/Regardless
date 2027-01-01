import { NextRequest, NextResponse } from 'next/server';
import { getAuthUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { createPinterestBoard, listPinterestBoards } from '@/lib/composio';
import {
  extractDefaultBoardFromMetadata,
  setDefaultPinterestBoard,
} from '@/lib/pinterest-boards';

export const dynamic = 'force-dynamic';

/**
 * GET /api/platforms/pinterest/boards
 * Returns Pinterest boards and saved default board for the authenticated user.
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
      select: { status: true, metadata: true },
    });

    if (!connection || connection.status !== 'CONNECTED') {
      return NextResponse.json({
        connected: false,
        boards: [],
        defaultBoardId: null,
        defaultBoardName: null,
      });
    }

    const defaults = extractDefaultBoardFromMetadata(connection.metadata);
    const boards = await listPinterestBoards(user.id);
    return NextResponse.json({
      connected: true,
      boards,
      defaultBoardId: defaults.defaultBoardId,
      defaultBoardName: defaults.defaultBoardName,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to fetch Pinterest boards';
    console.error('[/api/platforms/pinterest/boards GET]', message);
    return NextResponse.json(
      {
        connected: true,
        boards: [],
        defaultBoardId: null,
        defaultBoardName: null,
        error: message,
      },
      { status: 500 }
    );
  }
}

/**
 * POST /api/platforms/pinterest/boards
 * Creates a new Pinterest board via Composio and optionally sets it as the default board.
 */
export async function POST(request: NextRequest) {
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
      select: { status: true, metadata: true },
    });

    if (!connection || connection.status !== 'CONNECTED') {
      return NextResponse.json(
        { error: 'Please connect your Pinterest account first.' },
        { status: 400 }
      );
    }

    const body = (await request.json().catch(() => ({}))) as {
      name?: string;
      description?: string;
      privacy?: string;
      setAsDefault?: boolean;
    };

    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name || name.length > 50) {
      return NextResponse.json(
        { error: 'Board name is required and must be 50 characters or fewer.' },
        { status: 400 }
      );
    }

    const description =
      typeof body.description === 'string' && body.description.trim()
        ? body.description.trim().slice(0, 500)
        : undefined;
    const privacy = body.privacy === 'SECRET' ? 'SECRET' : 'PUBLIC';

    const board = await createPinterestBoard(user.id, {
      name,
      description,
      privacy,
    });

    const existingDefaults = extractDefaultBoardFromMetadata(connection.metadata);
    const shouldSetDefault = body.setAsDefault !== false || !existingDefaults.defaultBoardId;
    const defaults = shouldSetDefault
      ? await setDefaultPinterestBoard(user.id, { id: board.id, name: board.name })
      : existingDefaults;

    return NextResponse.json(
      {
        board,
        defaultBoardId: defaults.defaultBoardId,
        defaultBoardName: defaults.defaultBoardName,
      },
      { status: 201 }
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to create Pinterest board';
    console.error('[/api/platforms/pinterest/boards POST]', message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

/**
 * PATCH /api/platforms/pinterest/boards
 * Updates (or clears) the authenticated user's default Pinterest board.
 */
export async function PATCH(request: NextRequest) {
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
      return NextResponse.json(
        { error: 'Please connect your Pinterest account first.' },
        { status: 400 }
      );
    }

    const body = (await request.json().catch(() => ({}))) as {
      boardId?: string | null;
      boardName?: string | null;
    };

    const boardId = typeof body.boardId === 'string' ? body.boardId.trim() : '';
    const boardName = typeof body.boardName === 'string' ? body.boardName.trim() : '';

    const defaults = await setDefaultPinterestBoard(
      user.id,
      boardId ? { id: boardId, name: boardName || undefined } : null
    );

    return NextResponse.json(defaults);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to update default board';
    console.error('[/api/platforms/pinterest/boards PATCH]', message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
