/** @jest-environment jsdom */
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom';
import { addDays, addMonths, addWeeks } from 'date-fns';
import type { PostWithRelations } from '@/types';

jest.mock('next/link', () => {
  return function MockLink({ href, children, ...rest }: any) {
    return (
      <a href={href} {...rest}>
        {children}
      </a>
    );
  };
});

jest.mock('@/hooks/use-toast', () => ({
  useToast: () => ({ toast: jest.fn() }),
}));

jest.mock('@/app/(dashboard)/overview/actions', () => ({
  publishNowAction: jest.fn(),
  retryPostAction: jest.fn(),
}));

import {
  getKanbanTimelineBounds,
  matchesKanbanTimeline,
  shiftKanbanAnchorDate,
} from '@/lib/kanban-timeline';
import { OverviewClient } from '@/app/(dashboard)/overview/OverviewClient';
import { KanbanBoard } from '@/components/kanban/KanbanBoard';

function makePost(overrides: Partial<PostWithRelations>): PostWithRelations {
  const now = new Date();
  return {
    id: overrides.id || 'p-1',
    userId: 'u1',
    ideaId: null,
    platform: overrides.platform || 'INSTAGRAM',
    status: overrides.status || 'DRAFTED',
    title: overrides.title || 'Sample Post',
    content: overrides.content || {
      format: 'carousel',
      caption: 'Caption',
      hashtags: [],
      altTexts: [],
      slides: [{ id: 's1', type: 'text', order: 1 }],
    },
    scheduledAt: overrides.scheduledAt ?? null,
    publishedAt: overrides.publishedAt ?? null,
    errorMessage: overrides.errorMessage ?? null,
    currentVersion: 1,
    createdAt: overrides.createdAt || now,
    updatedAt: overrides.updatedAt || now,
    versions: [],
    publishAttempts: [],
  };
}

describe('Kanban timeline helpers', () => {
  const anchor = new Date('2026-12-27T12:00:00.000Z'); // Sun, Dec 27, 2026

  it('computes day, week (Mon-Sun), month, and all bounds', () => {
    expect(getKanbanTimelineBounds('all', anchor)).toBeNull();

    const dayBounds = getKanbanTimelineBounds('day', anchor)!;
    expect(dayBounds.label).toContain('Dec 27, 2026');

    const weekBounds = getKanbanTimelineBounds('week', anchor)!;
    expect(weekBounds.label).toBe('Dec 21 – Dec 27, 2026');

    const monthBounds = getKanbanTimelineBounds('month', anchor)!;
    expect(monthBounds.label).toBe('December 2026');
  });

  it('shifts anchor dates by range unit', () => {
    expect(shiftKanbanAnchorDate('day', anchor, -1)).toEqual(addDays(anchor, -1));
    expect(shiftKanbanAnchorDate('week', anchor, 1)).toEqual(addWeeks(anchor, 1));
    expect(shiftKanbanAnchorDate('month', anchor, -1)).toEqual(addMonths(anchor, -1));
  });

  it('matches posts with creation, movement, scheduling, or publishing inside range', () => {
    const todayPost = makePost({
      id: 'today',
      createdAt: new Date('2026-12-27T08:00:00.000Z'),
      updatedAt: new Date('2026-12-27T08:00:00.000Z'),
    });
    const movedThisWeek = makePost({
      id: 'week',
      createdAt: new Date('2026-10-01T08:00:00.000Z'),
      updatedAt: new Date('2026-12-23T08:00:00.000Z'),
    });
    const scheduledThisMonth = makePost({
      id: 'month',
      createdAt: new Date('2026-09-01T08:00:00.000Z'),
      updatedAt: new Date('2026-09-02T08:00:00.000Z'),
      scheduledAt: new Date('2026-12-05T08:00:00.000Z'),
    });
    const oldPost = makePost({
      id: 'old',
      createdAt: new Date('2026-08-01T08:00:00.000Z'),
      updatedAt: new Date('2026-08-02T08:00:00.000Z'),
    });

    expect(matchesKanbanTimeline(todayPost, 'day', anchor)).toBe(true);
    expect(matchesKanbanTimeline(movedThisWeek, 'day', anchor)).toBe(false);
    expect(matchesKanbanTimeline(movedThisWeek, 'week', anchor)).toBe(true);
    expect(matchesKanbanTimeline(scheduledThisMonth, 'week', anchor)).toBe(false);
    expect(matchesKanbanTimeline(scheduledThisMonth, 'month', anchor)).toBe(true);
    expect(matchesKanbanTimeline(oldPost, 'month', anchor)).toBe(false);
    expect(matchesKanbanTimeline(oldPost, 'all', anchor)).toBe(true);
  });
});

describe('OverviewClient 7-day calendar strip', () => {
  it('renders platform filter pills, per-day counts, and Open calendar link', () => {
    const todayIso = new Date().toISOString();
    render(
      <OverviewClient
        headlineCount={2}
        needsApprovalCount={0}
        failedCount={0}
        nextPost={null}
        pipelineCounts={{ ideas: 0, drafted: 1, revision: 0, approved: 0, scheduled: 2, posted: 0 }}
        weekPosts={[
          {
            id: 'pin-1',
            title: 'Desk Stand Pin',
            status: 'SCHEDULED',
            platform: 'PINTEREST',
            scheduledAt: todayIso,
            slidesCount: 1,
          },
          {
            id: 'ig-1',
            title: 'Launch Carousel',
            status: 'APPROVED',
            platform: 'INSTAGRAM',
            scheduledAt: todayIso,
            slidesCount: 4,
          },
        ]}
        failedPost={null}
        queuePosts={[]}
      />
    );

    expect(screen.getByRole('link', { name: /Open calendar/i })).toHaveAttribute('href', '/calendar');
    expect(screen.getByRole('button', { name: 'All (2)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Pinterest (1)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'IG (1)' })).toBeInTheDocument();
    expect(screen.getByText('Desk Stand Pin')).toBeInTheDocument();
    expect(screen.getByText('Launch Carousel')).toBeInTheDocument();

    // Filter to Pinterest only
    fireEvent.click(screen.getByRole('button', { name: 'Pinterest (1)' }));
    expect(screen.getByText('Desk Stand Pin')).toBeInTheDocument();
    expect(screen.queryByText('Launch Carousel')).not.toBeInTheDocument();
  });
});

describe('KanbanBoard timeline controls', () => {
  it('defaults to Week view and switches cleanly between Day, Week, Month, and All', () => {
    const now = new Date();
    const lastMonth = addMonths(now, -2);
    const posts: PostWithRelations[] = [
      makePost({ id: 'p-now', title: 'Created Today Post', createdAt: now, updatedAt: now }),
      makePost({
        id: 'p-old',
        title: 'Two Months Ago Post',
        createdAt: lastMonth,
        updatedAt: lastMonth,
      }),
    ];

    render(
      <KanbanBoard
        posts={posts}
        onPostClick={jest.fn()}
        onMovePost={jest.fn()}
        onCreatePost={jest.fn()}
      />
    );

    // Defaults to Week view: shows today's post, hides 2-months-ago post
    expect(screen.getByRole('button', { name: 'Week' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('Created Today Post')).toBeInTheDocument();
    expect(screen.queryByText('Two Months Ago Post')).not.toBeInTheDocument();
    expect(screen.getByText('1 of 2 posts')).toBeInTheDocument();

    // Switch to All view: shows both posts
    fireEvent.click(screen.getByRole('button', { name: 'All' }));
    expect(screen.getByText('Two Months Ago Post')).toBeInTheDocument();
    expect(screen.getByText('2 posts')).toBeInTheDocument();

    // Switch to Day view and navigate to previous day
    fireEvent.click(screen.getByRole('button', { name: 'Day' }));
    expect(screen.getByText('Created Today Post')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Previous period' }));
    expect(screen.queryByText('Created Today Post')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Today' })).toBeInTheDocument();

    // Reset with Today button
    fireEvent.click(screen.getByRole('button', { name: 'Today' }));
    expect(screen.getByText('Created Today Post')).toBeInTheDocument();
  });
});
