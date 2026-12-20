import { NextRequest, NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { getAuthUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import {
  deleteCloudinaryAsset,
  getUserCloudinaryConfig,
} from '@/lib/storage/cloudinary';
import {
  deleteGoogleDriveAsset,
  getUserGoogleDriveConfig,
} from '@/lib/storage/google-drive';
import { getUnifiedStorageStatus } from '@/lib/storage/provider';

export const dynamic = 'force-dynamic';

function hasStorageAssetReadDelegate(): boolean {
  const client = prisma as any;
  return (
    typeof client?.storageAsset?.findMany === 'function' &&
    typeof client?.storageAsset?.count === 'function'
  );
}

function hasStorageAssetDeleteDelegate(): boolean {
  const client = prisma as any;
  return (
    typeof client?.storageAsset?.findFirst === 'function' &&
    typeof client?.storageAsset?.delete === 'function'
  );
}

interface RawJoinedAssetRow {
  id: string;
  userId: string;
  postId: string | null;
  kind: string;
  resourceType: string;
  provider: string;
  publicId: string | null;
  url: string;
  format: string | null;
  bytes: number | null;
  width: number | null;
  height: number | null;
  duration: number | null;
  slideNumber: number | null;
  label: string | null;
  createdAt: Date;
  postTitle: string | null;
  postPlatform: string | null;
  postStatus: string | null;
  postCreatedAt: Date | null;
}

export async function GET(request: NextRequest) {
  try {
    const user = await getAuthUser();
    if (!user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const userId = user.id;
    const { searchParams } = new URL(request.url);
    const kind = (searchParams.get('kind') || 'all').trim().toLowerCase();
    const providerFilter = (searchParams.get('provider') || 'all').trim().toLowerCase();
    const postId = searchParams.get('postId')?.trim() || '';
    const search = searchParams.get('search')?.trim() || '';
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1);
    const limit = Math.min(60, Math.max(1, parseInt(searchParams.get('limit') || '24', 10) || 24));

    if (hasStorageAssetReadDelegate()) {
      const where: Record<string, unknown> = { userId };

      if (kind === 'reel' || kind === 'video') {
        where.kind = { in: ['reel', 'video'] };
      } else if (kind && kind !== 'all') {
        where.kind = kind;
      }

      if (providerFilter === 'cloudinary' || providerFilter === 'google_drive') {
        where.provider = providerFilter;
      }

      if (postId) {
        where.postId = postId;
      }

      if (search) {
        where.OR = [
          { label: { contains: search, mode: 'insensitive' } },
          { format: { contains: search, mode: 'insensitive' } },
          { publicId: { contains: search, mode: 'insensitive' } },
          { post: { title: { contains: search, mode: 'insensitive' } } },
        ];
      }

      const [
        total,
        assets,
        slidesCount,
        imagesCount,
        reelsCount,
        allCount,
        distinctPostRows,
        storage,
      ] = await Promise.all([
        prisma.storageAsset.count({ where }),
        prisma.storageAsset.findMany({
          where,
          orderBy: [{ createdAt: 'desc' }, { slideNumber: 'asc' }],
          skip: (page - 1) * limit,
          take: limit,
          include: {
            post: {
              select: {
                id: true,
                title: true,
                platform: true,
                status: true,
                createdAt: true,
              },
            },
          },
        }),
        prisma.storageAsset.count({ where: { userId, kind: 'slide' } }),
        prisma.storageAsset.count({ where: { userId, kind: { in: ['image', 'poster'] } } }),
        prisma.storageAsset.count({ where: { userId, kind: { in: ['reel', 'video'] } } }),
        prisma.storageAsset.count({ where: { userId } }),
        prisma.storageAsset.findMany({
          where: { userId, postId: { not: null } },
          distinct: ['postId'],
          select: { postId: true },
        }),
        getUnifiedStorageStatus(userId),
      ]);

      const totalPages = Math.max(1, Math.ceil(total / limit));

      return NextResponse.json({
        assets,
        stats: {
          totalAssets: allCount,
          slidesCount,
          imagesCount,
          reelsCount,
          postsCount: distinctPostRows.length,
        },
        pagination: {
          page,
          limit,
          total,
          totalPages,
          hasNextPage: page < totalPages,
          hasPrevPage: page > 1,
        },
        storage,
      });
    }

    // Raw SQL fallback for stale Prisma Client singleton during dev HMR
    const conditions: Prisma.Sql[] = [Prisma.sql`a."userId" = ${userId}`];
    if (kind === 'reel' || kind === 'video') {
      conditions.push(Prisma.sql`a."kind" IN ('reel', 'video')`);
    } else if (kind && kind !== 'all') {
      conditions.push(Prisma.sql`a."kind" = ${kind}`);
    }
    if (providerFilter === 'cloudinary' || providerFilter === 'google_drive') {
      conditions.push(Prisma.sql`a."provider" = ${providerFilter}`);
    }
    if (postId) {
      conditions.push(Prisma.sql`a."postId" = ${postId}`);
    }
    if (search) {
      const pattern = `%${search}%`;
      conditions.push(
        Prisma.sql`(a."label" ILIKE ${pattern} OR a."format" ILIKE ${pattern} OR a."publicId" ILIKE ${pattern} OR p."title" ILIKE ${pattern})`
      );
    }

    const whereSql = Prisma.join(conditions, ' AND ');
    const offset = (page - 1) * limit;

    const [countRows, rawRows, statsRows, storage] = await Promise.all([
      prisma.$queryRaw<Array<{ count: number }>>`
        SELECT COUNT(*)::int AS "count"
        FROM "StorageAsset" a
        LEFT JOIN "Post" p ON p."id" = a."postId"
        WHERE ${whereSql}
      `,
      prisma.$queryRaw<RawJoinedAssetRow[]>`
        SELECT
          a."id",
          a."userId",
          a."postId",
          a."kind",
          a."resourceType",
          a."provider",
          a."publicId",
          a."url",
          a."format",
          a."bytes",
          a."width",
          a."height",
          a."duration",
          a."slideNumber",
          a."label",
          a."createdAt",
          p."title" AS "postTitle",
          p."platform" AS "postPlatform",
          p."status" AS "postStatus",
          p."createdAt" AS "postCreatedAt"
        FROM "StorageAsset" a
        LEFT JOIN "Post" p ON p."id" = a."postId"
        WHERE ${whereSql}
        ORDER BY a."createdAt" DESC, a."slideNumber" ASC NULLS LAST
        LIMIT ${limit}
        OFFSET ${offset}
      `,
      prisma.$queryRaw<
        Array<{
          totalAssets: number;
          slidesCount: number;
          imagesCount: number;
          reelsCount: number;
          postsCount: number;
        }>
      >`
        SELECT
          COUNT(*)::int AS "totalAssets",
          COUNT(*) FILTER (WHERE "kind" = 'slide')::int AS "slidesCount",
          COUNT(*) FILTER (WHERE "kind" IN ('image', 'poster'))::int AS "imagesCount",
          COUNT(*) FILTER (WHERE "kind" IN ('reel', 'video'))::int AS "reelsCount",
          COUNT(DISTINCT "postId") FILTER (WHERE "postId" IS NOT NULL)::int AS "postsCount"
        FROM "StorageAsset"
        WHERE "userId" = ${userId}
      `,
      getUnifiedStorageStatus(userId),
    ]);

    const total = Number(countRows[0]?.count || 0);
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const statRow = statsRows[0] || {
      totalAssets: 0,
      slidesCount: 0,
      imagesCount: 0,
      reelsCount: 0,
      postsCount: 0,
    };

    const assets = rawRows.map((row) => ({
      id: row.id,
      userId: row.userId,
      postId: row.postId,
      kind: row.kind,
      resourceType: row.resourceType,
      provider: row.provider,
      publicId: row.publicId,
      url: row.url,
      format: row.format,
      bytes: row.bytes,
      width: row.width,
      height: row.height,
      duration: row.duration,
      slideNumber: row.slideNumber,
      label: row.label,
      createdAt: row.createdAt,
      post: row.postId
        ? {
            id: row.postId,
            title: row.postTitle || 'Untitled Post',
            platform: row.postPlatform || 'INSTAGRAM',
            status: row.postStatus || 'DRAFTED',
            createdAt: row.postCreatedAt,
          }
        : null,
    }));

    return NextResponse.json({
      assets,
      stats: {
        totalAssets: Number(statRow.totalAssets || 0),
        slidesCount: Number(statRow.slidesCount || 0),
        imagesCount: Number(statRow.imagesCount || 0),
        reelsCount: Number(statRow.reelsCount || 0),
        postsCount: Number(statRow.postsCount || 0),
      },
      pagination: {
        page,
        limit,
        total,
        totalPages,
        hasNextPage: page < totalPages,
        hasPrevPage: page > 1,
      },
      storage,
    });
  } catch (error) {
    console.error('[GET /api/storage/assets] Error:', error);
    return NextResponse.json(
      { error: 'Failed to load storage assets' },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const user = await getAuthUser();
    if (!user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const body = await request.json().catch(() => ({}));
    const assetId =
      (typeof body.id === 'string' && body.id.trim()) ||
      searchParams.get('id')?.trim() ||
      '';

    if (!assetId) {
      return NextResponse.json({ error: 'Asset id is required' }, { status: 400 });
    }

    const useDelegate = hasStorageAssetDeleteDelegate();
    const asset = useDelegate
      ? await prisma.storageAsset.findFirst({
          where: { id: assetId, userId: user.id },
        })
      : (
          await prisma.$queryRaw<
            Array<{
              id: string;
              publicId: string | null;
              provider: string;
              resourceType: string;
            }>
          >`
            SELECT "id", "publicId", "provider", "resourceType"
            FROM "StorageAsset"
            WHERE "id" = ${assetId} AND "userId" = ${user.id}
            LIMIT 1
          `
        )[0];

    if (!asset) {
      return NextResponse.json({ error: 'Asset not found' }, { status: 404 });
    }

    if (asset.publicId && asset.provider === 'cloudinary') {
      const creds = await getUserCloudinaryConfig(user.id);
      if (creds) {
        await deleteCloudinaryAsset(
          creds,
          asset.publicId,
          asset.resourceType === 'video' ? 'video' : 'image'
        ).catch((err) => {
          console.warn('[DELETE /api/storage/assets] Cloudinary destroy warning:', err);
        });
      }
    } else if (asset.publicId && asset.provider === 'google_drive') {
      const driveCreds = await getUserGoogleDriveConfig(user.id);
      if (driveCreds) {
        await deleteGoogleDriveAsset(driveCreds, asset.publicId, user.id).catch((err) => {
          console.warn('[DELETE /api/storage/assets] Google Drive delete warning:', err);
        });
      }
    }

    if (useDelegate) {
      await prisma.storageAsset.delete({
        where: { id: asset.id },
      });
    } else {
      await prisma.$executeRaw`
        DELETE FROM "StorageAsset"
        WHERE "id" = ${asset.id} AND "userId" = ${user.id}
      `;
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('[DELETE /api/storage/assets] Error:', error);
    return NextResponse.json(
      { error: 'Failed to delete storage asset' },
      { status: 500 }
    );
  }
}
