/** @jest-environment jsdom */
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import type { AnalyticsSummary, PostAnalytics, PostWithRelations } from '@/types';

const mockReplace = jest.fn();
const mockToast = jest.fn();

jest.mock('next/navigation', () => ({
  useRouter: () => ({ replace: mockReplace }),
  useSearchParams: () => new URLSearchParams(''),
}));

jest.mock('@/hooks/use-toast', () => ({
  useToast: () => ({ toast: mockToast }),
}));

jest.mock('next/image', () => {
  return function MockImage({ src, alt, unoptimized: _u, fill: _f, sizes: _s, ...rest }: any) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt={alt} {...rest} />;
  };
});

import HistoryPage from '@/app/(dashboard)/history/page';

function makeAnalytics(overrides: Partial<PostAnalytics>): PostAnalytics {
  return {
    views: 0,
    impressions: 0,
    reach: null,
    likes: 0,
    comments: 0,
    shares: null,
    saves: 0,
    clicks: 0,
    outboundClicks: 0,
    engagementRate: null,
    platformPostId: 'pin-default',
    platformUrl: null,
    fetchedAt: new Date().toISOString(),
    source: 'live',
    ...overrides,
  };
}

function makeSummary(totalViews: number, trackedPosts: number): AnalyticsSummary {
  return {
    totalPublished: 3,
    trackedPosts,
    totals: {
      views: totalViews,
      impressions: totalViews,
      reach: 0,
      likes: 0,
      comments: 0,
      shares: 0,
      saves: 0,
      clicks: 0,
      outboundClicks: 0,
    },
    byPlatform: {
      INSTAGRAM: {
        platform: 'INSTAGRAM',
        publishedCount: 0,
        trackedCount: 0,
        views: 0,
        likes: 0,
        comments: 0,
        shares: 0,
        saves: 0,
        clicks: 0,
        outboundClicks: 0,
      },
      LINKEDIN: {
        platform: 'LINKEDIN',
        publishedCount: 0,
        trackedCount: 0,
        views: 0,
        likes: 0,
        comments: 0,
        shares: 0,
        saves: 0,
        clicks: 0,
        outboundClicks: 0,
      },
      PINTEREST: {
        platform: 'PINTEREST',
        publishedCount: 3,
        trackedCount: trackedPosts,
        views: totalViews,
        likes: 0,
        comments: 0,
        shares: 0,
        saves: 0,
        clicks: 0,
        outboundClicks: 0,
      },
    },
    lastSyncedAt: new Date().toISOString(),
  };
}

function makePost(id: string, title: string, analytics?: PostAnalytics): PostWithRelations {
  return {
    id,
    userId: 'user-1',
    ideaId: null,
    platform: 'PINTEREST',
    status: 'POSTED',
    title,
    content: {
      format: 'pin',
      caption: `${title} caption`,
      hashtags: ['#test'],
      altTexts: [],
      slides: [],
      ...(analytics ? { analytics } : {}),
    },
    scheduledAt: null,
    publishedAt: new Date('2026-12-27T10:00:00.000Z'),
    errorMessage: null,
    currentVersion: 1,
    createdAt: new Date('2026-12-27T09:00:00.000Z'),
    updatedAt: new Date('2026-12-27T10:00:00.000Z'),
    versions: [],
    publishAttempts: [],
  };
}

describe('HistoryPage page-scoped analytics sync with 1-day cache', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.clearAllMocks();
  });

  it('auto-syncs only stale posts on page load, syncs page 2, skips fresh return to page 1, and force-syncs on button click', async () => {
    const freshTime = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
    const staleTime = new Date(Date.now() - 26 * 60 * 60 * 1000).toISOString();

    const dbPosts: Record<string, PostWithRelations> = {
      'p1-stale': makePost(
        'p1-stale',
        'Page 1 Stale Pin',
        makeAnalytics({ views: 10, fetchedAt: staleTime, platformPostId: 'pin-1' })
      ),
      'p1-fresh': makePost(
        'p1-fresh',
        'Page 1 Fresh Pin',
        makeAnalytics({ views: 25, fetchedAt: freshTime, platformPostId: 'pin-2' })
      ),
      'p2-unsynced': makePost('p2-unsynced', 'Page 2 Unsynced Pin'),
    };

    const postAnalyticsBodies: Array<Record<string, unknown>> = [];

    const jsonResponse = (payload: unknown, status = 200) => ({
      ok: status >= 200 && status < 300,
      status,
      json: async () => payload,
    });

    global.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);

      if (url.startsWith('/api/history')) {
        const parsed = new URL(url, 'http://localhost');
        const page = Number(parsed.searchParams.get('page') || '1');
        const items =
          page === 1
            ? [dbPosts['p1-stale'], dbPosts['p1-fresh']]
            : [dbPosts['p2-unsynced']];
        return jsonResponse({
          posts: items,
          pagination: {
            page,
            limit: 10,
            total: 3,
            totalPages: 2,
            hasNextPage: page === 1,
            hasPrevPage: page === 2,
          },
        });
      }

      if (url.startsWith('/api/analytics') && (!init?.method || init.method === 'GET')) {
        return jsonResponse({ summary: makeSummary(35, 2) });
      }

      if (url === '/api/analytics' && init?.method === 'POST') {
        const body = JSON.parse(String(init.body || '{}')) as {
          postIds?: string[];
          forceRefresh?: boolean;
        };
        postAnalyticsBodies.push(body);

        const nowIso = new Date().toISOString();
        const refreshedPosts = (body.postIds || []).map((id) => {
          const nextViews =
            id === 'p1-stale' ? 111 : id === 'p2-unsynced' ? 222 : 333;
          const updatedAnalytics = makeAnalytics({
            views: nextViews,
            fetchedAt: nowIso,
            platformPostId: `pin-${id}`,
          });
          dbPosts[id] = {
            ...dbPosts[id],
            content: {
              ...dbPosts[id].content,
              analytics: updatedAnalytics,
            },
          };
          return {
            postId: id,
            analytics: updatedAnalytics,
            refreshed: true,
          };
        });

        return jsonResponse({
          summary: makeSummary(358, 3),
          posts: refreshedPosts,
          refreshedCount: refreshedPosts.length,
        });
      }

      throw new Error(`Unexpected fetch call: ${url}`);
    }) as jest.Mock;

    render(<HistoryPage />);

    // 1. Page 1 loads: auto-syncs ONLY p1-stale with forceRefresh: false
    await waitFor(() => {
      expect(postAnalyticsBodies).toHaveLength(1);
    });
    expect(postAnalyticsBodies[0]).toEqual({
      postIds: ['p1-stale'],
      forceRefresh: false,
    });
    await waitFor(() => {
      expect(screen.getByText('111')).toBeInTheDocument();
    });

    // 2. Navigate to Page 2: auto-syncs p2-unsynced with forceRefresh: false
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
    await waitFor(() => {
      expect(screen.getByText('Page 2 Unsynced Pin')).toBeInTheDocument();
    });
    await waitFor(() => {
      expect(postAnalyticsBodies).toHaveLength(2);
    });
    expect(postAnalyticsBodies[1]).toEqual({
      postIds: ['p2-unsynced'],
      forceRefresh: false,
    });
    await waitFor(() => {
      expect(screen.getByText('222')).toBeInTheDocument();
    });

    // 3. Navigate back to Page 1: both posts are now < 1 day old -> ZERO new POST /api/analytics calls
    fireEvent.click(screen.getByRole('button', { name: 'Previous page' }));
    await waitFor(() => {
      expect(screen.getByText('Page 1 Stale Pin')).toBeInTheDocument();
    });
    await waitFor(() => {
      expect(screen.getByText('111')).toBeInTheDocument();
    });
    expect(postAnalyticsBodies).toHaveLength(2);

    // 4. Manual "Sync Metrics" button force-refreshes the visible page posts
    fireEvent.click(screen.getByRole('button', { name: 'Sync Metrics' }));
    await waitFor(() => {
      expect(postAnalyticsBodies).toHaveLength(3);
    });
    expect(postAnalyticsBodies[2]).toEqual({
      postIds: ['p1-stale', 'p1-fresh'],
      forceRefresh: true,
    });
  });
});
