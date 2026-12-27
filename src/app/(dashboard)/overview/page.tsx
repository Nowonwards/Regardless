import React from 'react';
import { redirect } from 'next/navigation';
import { startOfDay, endOfDay, addDays } from 'date-fns';
import { getAuthUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { OverviewClient, OverviewPost } from './OverviewClient';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Overview – Regardless Studio',
};

function formatPostForOverview(post: any): OverviewPost {
  const content = (post.versions?.[0]?.content || post.content) as any;
  const slides = Array.isArray(content?.slides) ? content.slides : [];
  const s0 = slides[0];

  return {
    id: post.id,
    title: post.title,
    status: post.status,
    platform: post.platform,
    scheduledAt: post.scheduledAt ? new Date(post.scheduledAt).toISOString() : null,
    errorMessage: post.errorMessage,
    slidesCount: Math.max(slides.length, 1),
    firstSlide: s0
      ? {
          headline: s0.headline,
          text: s0.text || s0.body,
          imageUrl: s0.imageUrl,
        }
      : null,
  };
}

export default async function OverviewPage() {
  const user = await getAuthUser();
  if (!user) {
    return (
      <OverviewClient
        headlineCount={0}
        needsApprovalCount={0}
        failedCount={0}
        nextPost={null}
        pipelineCounts={{
          ideas: 0,
          drafted: 0,
          revision: 0,
          approved: 0,
          scheduled: 0,
          posted: 0,
        }}
        weekPosts={[]}
        failedPost={null}
        queuePosts={[]}
      />
    );
  }

  const userId = user.id;
  const now = new Date();
  const startOfTodayDate = startOfDay(now);
  const in7Days = addDays(now, 7);
  const endOf7DaysDate = endOfDay(addDays(startOfTodayDate, 6));

  let scheduledThisWeekCount = 0;
  let needsApprovalCount = 0;
  let failedCount = 0;
  let nextPostRaw: any = null;
  let ideasCount = 0;
  let draftedCount = 0;
  let revisionCount = 0;
  let approvedCount = 0;
  let scheduledCount = 0;
  let postedCount = 0;
  let weekPostsRaw: any[] = [];
  let failedPostRaw: any = null;
  let queuePostsRaw: any[] = [];

  try {
    const [
      scheduledThisWeekResult,
      statusGroups,
      nextPostResult,
      ideasResult,
      weekPostsResult,
      failedPostResult,
      queuePostsResult,
    ] = await Promise.all([
      prisma.post.count({
        where: {
          userId,
          status: 'SCHEDULED',
          scheduledAt: {
            gte: now,
            lte: in7Days,
          },
        },
      }),
      prisma.post.groupBy({
        by: ['status'],
        where: { userId },
        _count: { _all: true },
      }),
      prisma.post.findFirst({
        where: {
          userId,
          status: 'SCHEDULED',
          scheduledAt: { gte: now },
        },
        orderBy: { scheduledAt: 'asc' },
        include: {
          versions: {
            orderBy: { version: 'desc' },
            take: 1,
          },
        },
      }),
      prisma.idea.count({ where: { userId } }),
      prisma.post.findMany({
        where: {
          userId,
          scheduledAt: {
            gte: startOfTodayDate,
            lte: endOf7DaysDate,
          },
          status: { in: ['SCHEDULED', 'APPROVED', 'DRAFTED'] },
        },
        orderBy: { scheduledAt: 'asc' },
      }),
      prisma.post.findFirst({
        where: {
          userId,
          status: 'FAILED',
        },
        orderBy: { updatedAt: 'desc' },
      }),
      prisma.post.findMany({
        where: {
          userId,
          status: { in: ['SCHEDULED', 'APPROVED'] },
        },
        orderBy: [
          { scheduledAt: 'asc' },
          { updatedAt: 'desc' },
        ],
        take: 4,
      }),
    ]);

    const statusCountMap = new Map<string, number>();
    for (const group of statusGroups) {
      statusCountMap.set(group.status, group._count._all);
    }

    scheduledThisWeekCount = scheduledThisWeekResult;
    draftedCount = statusCountMap.get('DRAFTED') || 0;
    revisionCount = statusCountMap.get('IN_REVISION') || 0;
    approvedCount = statusCountMap.get('APPROVED') || 0;
    scheduledCount = statusCountMap.get('SCHEDULED') || 0;
    postedCount = statusCountMap.get('POSTED') || 0;
    failedCount = statusCountMap.get('FAILED') || 0;
    needsApprovalCount = draftedCount + revisionCount;
    nextPostRaw = nextPostResult;
    ideasCount = ideasResult;
    weekPostsRaw = weekPostsResult;
    failedPostRaw = failedPostResult;
    queuePostsRaw = queuePostsResult;
  } catch (error: any) {
    const errorSummary = error?.message?.split('\n')?.[0] || 'Database query error';
    console.warn(`[OverviewPage] Notice: Database query failed (${errorSummary}). Using default empty state.`);
  }

  const nextPost = nextPostRaw ? formatPostForOverview(nextPostRaw) : null;
  const failedPost = failedPostRaw ? formatPostForOverview(failedPostRaw) : null;
  const weekPosts = weekPostsRaw.map(formatPostForOverview);
  const queuePosts = queuePostsRaw.map(formatPostForOverview);

  return (
    <OverviewClient
      headlineCount={scheduledThisWeekCount}
      needsApprovalCount={needsApprovalCount}
      failedCount={failedCount}
      nextPost={nextPost}
      pipelineCounts={{
        ideas: ideasCount,
        drafted: draftedCount,
        revision: revisionCount,
        approved: approvedCount,
        scheduled: scheduledCount,
        posted: postedCount,
      }}
      weekPosts={weekPosts}
      failedPost={failedPost}
      queuePosts={queuePosts}
    />
  );
}
