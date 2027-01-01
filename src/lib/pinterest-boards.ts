import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';

export interface DefaultPinterestBoardInfo {
  defaultBoardId: string | null;
  defaultBoardName: string | null;
}

/**
 * Extracts default Pinterest board settings stored inside PlatformConnection.metadata.
 */
export function extractDefaultBoardFromMetadata(metadata: unknown): DefaultPinterestBoardInfo {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) {
    return { defaultBoardId: null, defaultBoardName: null };
  }
  const rec = metadata as Record<string, unknown>;
  const rawId = typeof rec.defaultBoardId === 'string' ? rec.defaultBoardId.trim() : '';
  const rawName = typeof rec.defaultBoardName === 'string' ? rec.defaultBoardName.trim() : '';
  return {
    defaultBoardId: rawId || null,
    defaultBoardName: rawName || null,
  };
}

/**
 * Looks up the authenticated user's Pinterest connection status and default board.
 */
export async function getDefaultPinterestBoard(userId: string): Promise<
  DefaultPinterestBoardInfo & { connected: boolean }
> {
  const connection = await prisma.platformConnection.findUnique({
    where: {
      userId_platform: {
        userId,
        platform: 'PINTEREST',
      },
    },
    select: { status: true, metadata: true },
  });

  if (!connection || connection.status !== 'CONNECTED') {
    return { connected: false, defaultBoardId: null, defaultBoardName: null };
  }

  return {
    connected: true,
    ...extractDefaultBoardFromMetadata(connection.metadata),
  };
}

/**
 * Saves (or clears) the default Pinterest board in PlatformConnection.metadata
 * while preserving existing metadata keys (e.g. username).
 */
export async function setDefaultPinterestBoard(
  userId: string,
  board: { id: string; name?: string } | null
): Promise<DefaultPinterestBoardInfo> {
  const connection = await prisma.platformConnection.findUnique({
    where: {
      userId_platform: {
        userId,
        platform: 'PINTEREST',
      },
    },
    select: { id: true, metadata: true },
  });

  if (!connection) {
    throw new Error('Pinterest is not connected.');
  }

  const baseMeta =
    connection.metadata && typeof connection.metadata === 'object' && !Array.isArray(connection.metadata)
      ? ({ ...(connection.metadata as Record<string, unknown>) } as Record<string, unknown>)
      : {};

  const nextId = board?.id?.trim() || null;
  const nextName = board?.name?.trim() || null;

  if (nextId) {
    baseMeta.defaultBoardId = nextId;
    if (nextName) {
      baseMeta.defaultBoardName = nextName;
    } else {
      delete baseMeta.defaultBoardName;
    }
  } else {
    delete baseMeta.defaultBoardId;
    delete baseMeta.defaultBoardName;
  }

  await prisma.platformConnection.update({
    where: { id: connection.id },
    data: {
      metadata: baseMeta as Prisma.InputJsonValue,
    },
  });

  return {
    defaultBoardId: nextId,
    defaultBoardName: nextName,
  };
}
