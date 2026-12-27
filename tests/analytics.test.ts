/** @jest-environment node */
const mockExecute = jest.fn();
const mockPostFindFirst = jest.fn();
const mockPostFindMany = jest.fn();
const mockPostUpdate = jest.fn();

jest.mock('@composio/core', () => ({
  Composio: jest.fn().mockImplementation(() => ({
    create: jest.fn().mockResolvedValue({ execute: mockExecute }),
    connectedAccounts: { list: jest.fn() },
  })),
}));

jest.mock('@/lib/prisma', () => ({
  prisma: {
    post: {
      findFirst: (...args: unknown[]) => mockPostFindFirst(...args),
      findMany: (...args: unknown[]) => mockPostFindMany(...args),
      update: (...args: unknown[]) => mockPostUpdate(...args),
    },
  },
}));

import { fetchPlatformPostAnalytics } from '@/lib/composio';
import {
  computeAnalyticsSummary,
  extractPublishReference,
  syncSinglePostAnalytics,
  syncUserAnalytics,
} from '@/lib/analytics';

describe('Cross-platform post analytics', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPostUpdate.mockResolvedValue({});
  });

  it('fetches Instagram media counts and insights (views, reach, saves, shares)', async () => {
    mockExecute
      .mockResolvedValueOnce({
        data: {
          id: 'ig-123',
          like_count: 84,
          comments_count: 12,
          permalink: 'https://instagram.com/p/abc/',
        },
      })
      .mockResolvedValueOnce({
        data: {
          data: [
            { name: 'views', values: [{ value: 1200 }] },
            { name: 'reach', values: [{ value: 980 }] },
            { name: 'saved', values: [{ value: 45 }] },
            { name: 'shares', values: [{ value: 9 }] },
          ],
        },
      });

    const analytics = await fetchPlatformPostAnalytics('user-1', 'INSTAGRAM', 'ig-123');
    expect(analytics.source).toBe('live');
    expect(analytics.views).toBe(1200);
    expect(analytics.reach).toBe(980);
    expect(analytics.likes).toBe(84);
    expect(analytics.comments).toBe(12);
    expect(analytics.saves).toBe(45);
    expect(analytics.shares).toBe(9);
    expect(analytics.platformUrl).toBe('https://instagram.com/p/abc/');
    expect(analytics.engagementRate).toBe(12.5);
  });

  it('falls back cleanly to partial Instagram metrics when insights are unavailable', async () => {
    mockExecute.mockImplementation(async (slug: string) => {
      if (slug === 'INSTAGRAM_GET_IG_MEDIA') {
        return { data: { id: 'ig-456', like_count: 15, comments_count: 3 } };
      }
      return { error: 'Insufficient permissions for insights' };
    });

    const analytics = await fetchPlatformPostAnalytics('user-1', 'INSTAGRAM', 'ig-456');
    expect(analytics.source).toBe('partial');
    expect(analytics.views).toBeNull();
    expect(analytics.likes).toBe(15);
    expect(analytics.comments).toBe(3);
    expect(analytics.note).toMatch(/unavailable/i);
  });

  it('fetches Pinterest Pin analytics and falls back to PINTEREST_GET_PIN when needed', async () => {
    mockExecute.mockResolvedValueOnce({
      data: {
        all: {
          summary_metrics: {
            IMPRESSION: 3400,
            PIN_CLICK: 110,
            OUTBOUND_CLICK: 42,
            SAVE: 75,
          },
        },
      },
    });

    const analytics = await fetchPlatformPostAnalytics('user-1', 'PINTEREST', 'pin-99');
    expect(analytics.source).toBe('live');
    expect(analytics.views).toBe(3400);
    expect(analytics.clicks).toBe(110);
    expect(analytics.outboundClicks).toBe(42);
    expect(analytics.saves).toBe(75);
    expect(analytics.platformUrl).toBe('https://www.pinterest.com/pin/pin-99/');

    mockExecute.mockReset();
    mockExecute
      .mockResolvedValueOnce({ error: 'no daily analytics' })
      .mockResolvedValueOnce({ error: 'no daily analytics' })
      .mockResolvedValueOnce({
        data: {
          url: 'https://www.pinterest.com/pin/pin-100/',
          pin_metrics: {
            lifetime_metrics: {
              impression: 520,
              pin_click: 19,
              outbound_click: 8,
              save: 14,
            },
          },
        },
      });

    const fallback = await fetchPlatformPostAnalytics('user-1', 'PINTEREST', 'pin-100');
    expect(fallback.source).toBe('live');
    expect(fallback.views).toBe(520);
    expect(fallback.outboundClicks).toBe(8);
  });

  it('fetches LinkedIn share statistics and includes scope note when impressions are restricted', async () => {
    mockExecute.mockResolvedValueOnce({
      data: {
        elements: [
          {
            totalShareStatistics: {
              impressionCount: 2500,
              likeCount: 60,
              commentCount: 8,
              shareCount: 5,
              clickCount: 30,
            },
          },
        ],
      },
    });

    const live = await fetchPlatformPostAnalytics('user-1', 'LINKEDIN', 'urn:li:share:1');
    expect(live.source).toBe('live');
    expect(live.views).toBe(2500);
    expect(live.likes).toBe(60);
    expect(live.clicks).toBe(30);
    expect(live.note).toBeUndefined();

    mockExecute.mockReset();
    mockExecute
      .mockResolvedValueOnce({ error: '403 Forbidden' })
      .mockResolvedValueOnce({
        data: {
          likesSummary: { totalLikes: 11 },
          commentsSummary: { totalFirstLevelComments: 2 },
        },
      });

    const partial = await fetchPlatformPostAnalytics('user-1', 'LINKEDIN', 'urn:li:share:2');
    expect(partial.source).toBe('partial');
    expect(partial.views).toBeNull();
    expect(partial.likes).toBe(11);
    expect(partial.comments).toBe(2);
    expect(partial.note).toMatch(/w_member_social/i);
  });

  it('extracts publish references and aggregates cross-platform summaries', () => {
    const ref = extractPublishReference({
      content: {},
      publishAttempts: [
        { status: 'failed', response: { postId: 'bad' } },
        { status: 'success', response: { postId: 'ig-1', url: 'https://instagram.com/p/1/' } },
      ],
    });
    expect(ref).toEqual({
      platformPostId: 'ig-1',
      platformUrl: 'https://instagram.com/p/1/',
    });

    const summary = computeAnalyticsSummary([
      {
        id: 'p1',
        title: 'IG Post',
        platform: 'INSTAGRAM',
        status: 'POSTED',
        publishedAt: new Date(),
        content: {
          analytics: {
            views: 1000,
            impressions: 1000,
            reach: 800,
            likes: 50,
            comments: 10,
            shares: 5,
            saves: 20,
            clicks: null,
            outboundClicks: null,
            engagementRate: 8.5,
            platformPostId: 'ig-1',
            platformUrl: null,
            fetchedAt: '2026-12-27T10:00:00.000Z',
            source: 'live',
          },
        },
      },
      {
        id: 'p2',
        title: 'Pin Post',
        platform: 'PINTEREST',
        status: 'POSTED',
        publishedAt: new Date(),
        content: {
          analytics: {
            views: 500,
            impressions: 500,
            reach: null,
            likes: null,
            comments: null,
            shares: null,
            saves: 15,
            clicks: 25,
            outboundClicks: 10,
            engagementRate: 8,
            platformPostId: 'pin-1',
            platformUrl: null,
            fetchedAt: '2026-12-27T11:00:00.000Z',
            source: 'live',
          },
        },
      },
    ]);

    expect(summary.totalPublished).toBe(2);
    expect(summary.trackedPosts).toBe(2);
    expect(summary.totals.views).toBe(1500);
    expect(summary.totals.saves).toBe(35);
    expect(summary.totals.outboundClicks).toBe(10);
    expect(summary.byPlatform.INSTAGRAM.views).toBe(1000);
    expect(summary.byPlatform.PINTEREST.outboundClicks).toBe(10);
    expect(summary.lastSyncedAt).toBe('2026-12-27T11:00:00.000Z');
  });

  it('uses fresh cached analytics unless forceRefresh is true and persists updates', async () => {
    const freshFetchedAt = new Date().toISOString();
    mockPostFindFirst.mockResolvedValue({
      id: 'post-cached',
      title: 'Cached IG Post',
      platform: 'INSTAGRAM',
      status: 'POSTED',
      publishedAt: new Date(),
      content: {
        format: 'carousel',
        caption: 'Hi',
        slides: [],
        hashtags: [],
        altTexts: [],
        analytics: {
          views: 777,
          impressions: 777,
          reach: 600,
          likes: 33,
          comments: 4,
          shares: 1,
          saves: 10,
          clicks: null,
          outboundClicks: null,
          engagementRate: 6.18,
          platformPostId: 'ig-777',
          platformUrl: 'https://instagram.com/p/777/',
          fetchedAt: freshFetchedAt,
          source: 'live',
        },
      },
      publishAttempts: [{ status: 'success', response: { postId: 'ig-777' } }],
    });

    const cached = await syncSinglePostAnalytics('user-1', 'post-cached', { forceRefresh: false });
    expect(cached?.analytics?.views).toBe(777);
    expect(mockExecute).not.toHaveBeenCalled();

    mockExecute
      .mockResolvedValueOnce({ data: { like_count: 50, comments_count: 5 } })
      .mockResolvedValueOnce({ data: { data: [{ name: 'views', values: [{ value: 900 }] }] } });

    const refreshed = await syncSinglePostAnalytics('user-1', 'post-cached', { forceRefresh: true });
    expect(refreshed?.analytics?.views).toBe(900);
    expect(mockPostUpdate).toHaveBeenCalledTimes(1);
  });

  it('syncs user analytics across published posts', async () => {
    const postRow = {
      id: 'post-pin-1',
      title: 'Affiliate Pin',
      platform: 'PINTEREST',
      status: 'POSTED',
      publishedAt: new Date(),
      content: { format: 'pin', caption: 'Pin', slides: [], hashtags: [], altTexts: [] },
      publishAttempts: [{ status: 'success', response: { postId: 'pin-42', url: 'https://pinterest.com/pin/42/' } }],
    };
    mockPostFindMany.mockResolvedValue([postRow]);
    mockPostFindFirst.mockResolvedValue(postRow);
    mockExecute.mockResolvedValueOnce({
      data: { all: { summary_metrics: { IMPRESSION: 880, OUTBOUND_CLICK: 22, SAVE: 17, PIN_CLICK: 40 } } },
    });

    const res = await syncUserAnalytics('user-1', { refresh: true });
    expect(res.summary.trackedPosts).toBe(1);
    expect(res.summary.totals.views).toBe(880);
    expect(res.summary.totals.outboundClicks).toBe(22);
    expect(res.posts[0].platformUrl).toBe('https://pinterest.com/pin/42/');
  });
});
