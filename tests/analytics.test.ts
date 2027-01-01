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

import { fetchPlatformPostAnalytics, parsePinterestMetricsObject } from '@/lib/composio';
import {
  ANALYTICS_CACHE_TTL_MS,
  computeAnalyticsSummary,
  extractPublishReference,
  isAnalyticsCacheFresh,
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

  it('unwraps nested Composio Pinterest analytics response with reactions, comments, and PROCESSING note', async () => {
    mockExecute.mockResolvedValueOnce({
      data: {
        analytics: {
          all: {
            daily_metrics: [
              {
                data_status: 'PROCESSING',
                date: '2026-12-27',
                metrics: { IMPRESSION: 0, OUTBOUND_CLICK: 0, PIN_CLICK: 0, SAVE: 0 },
              },
            ],
            lifetime_metrics: { TOTAL_COMMENTS: 2, TOTAL_REACTIONS: 5 },
            summary_metrics: { IMPRESSION: 0, OUTBOUND_CLICK: 0, PIN_CLICK: 0, SAVE: 0 },
          },
        },
      },
    });

    const analytics = await fetchPlatformPostAnalytics('user-1', 'PINTEREST', 'pin-nested-1');
    expect(mockExecute).toHaveBeenCalledWith(
      'PINTEREST_GET_PIN_ANALYTICS',
      expect.objectContaining({
        pin_id: 'pin-nested-1',
        metric_types: [
          'IMPRESSION',
          'PIN_CLICK',
          'OUTBOUND_CLICK',
          'SAVE',
          'TOTAL_COMMENTS',
          'TOTAL_REACTIONS',
        ],
      })
    );
    expect(analytics.source).toBe('live');
    expect(analytics.views).toBe(0);
    expect(analytics.likes).toBe(5);
    expect(analytics.comments).toBe(2);
    expect(analytics.saves).toBe(0);
    expect(analytics.outboundClicks).toBe(0);
    expect(analytics.note).toMatch(/processing today's metrics/i);
  });

  it('sums Pinterest daily_metrics when summary_metrics is missing and passes include_metrics to PINTEREST_GET_PIN fallback', async () => {
    const parsed = parsePinterestMetricsObject({
      analytics: {
        all: {
          daily_metrics: [
            { metrics: { IMPRESSION: 120, SAVE: 3, PIN_CLICK: 5 } },
            { metrics: { IMPRESSION: 80, SAVE: 2, OUTBOUND_CLICK: 4 } },
          ],
        },
      },
    });
    expect(parsed).toEqual({ IMPRESSION: 200, SAVE: 5, PIN_CLICK: 5, OUTBOUND_CLICK: 4 });

    mockExecute
      .mockResolvedValueOnce({ error: 'no analytics' })
      .mockResolvedValueOnce({ error: 'no analytics' })
      .mockResolvedValueOnce({
        data: {
          url: 'https://www.pinterest.com/pin/pin-fallback/',
          pin_metrics: {
            lifetime_metrics: {
              impression: 310,
              save: 9,
              total_reactions: 4,
              total_comments: 1,
            },
          },
        },
      });

    const fallback = await fetchPlatformPostAnalytics('user-1', 'PINTEREST', 'pin-fallback');
    expect(mockExecute).toHaveBeenNthCalledWith(3, 'PINTEREST_GET_PIN', {
      pin_id: 'pin-fallback',
      include_metrics: true,
    });
    expect(fallback.source).toBe('live');
    expect(fallback.views).toBe(310);
    expect(fallback.saves).toBe(9);
    expect(fallback.likes).toBe(4);
    expect(fallback.comments).toBe(1);
  });

  it('ignores undefined metric fields when counting tracked posts and computes untruncated totals when limit < totalPosts', async () => {
    const freshFetchedAt = new Date().toISOString();
    const summary = computeAnalyticsSummary([
      {
        id: 'u1',
        title: 'Undefined metrics post',
        platform: 'PINTEREST',
        status: 'POSTED',
        publishedAt: new Date(),
        content: {
          analytics: {
            platformPostId: 'pin-u1',
            platformUrl: null,
            fetchedAt: freshFetchedAt,
            source: 'unavailable',
          },
        },
      },
    ]);
    expect(summary.totalPublished).toBe(1);
    expect(summary.trackedPosts).toBe(0);

    const post1 = {
      id: 'p-fresh',
      title: 'Fresh Post',
      platform: 'INSTAGRAM',
      status: 'POSTED',
      publishedAt: new Date('2026-12-27T12:00:00Z'),
      content: {
        format: 'carousel',
        caption: 'Fresh',
        slides: [],
        hashtags: [],
        altTexts: [],
        analytics: {
          views: 100,
          impressions: 100,
          reach: 90,
          likes: 10,
          comments: 2,
          shares: 1,
          saves: 5,
          clicks: null,
          outboundClicks: null,
          engagementRate: 18,
          platformPostId: 'ig-1',
          platformUrl: null,
          fetchedAt: freshFetchedAt,
          source: 'live',
        },
      },
      publishAttempts: [{ status: 'success', response: { postId: 'ig-1' } }],
    };
    const post2 = {
      id: 'p-unsynced',
      title: 'Unsynced Post',
      platform: 'PINTEREST',
      status: 'POSTED',
      publishedAt: new Date('2026-12-27T11:00:00Z'),
      content: { format: 'pin', caption: 'Pin', slides: [], hashtags: [], altTexts: [] },
      publishAttempts: [{ status: 'success', response: { postId: 'pin-unsynced' } }],
    };

    mockPostFindMany.mockResolvedValue([post1, post2]);
    mockPostFindFirst.mockImplementation(async (args: { where: { id: string } }) =>
      args.where.id === 'p-unsynced' ? post2 : post1
    );
    mockExecute.mockImplementation(async (tool: string, args: { pin_id?: string }) => {
      if (tool === 'PINTEREST_GET_PIN_ANALYTICS' && args.pin_id === 'pin-unsynced') {
        return {
          data: {
            analytics: {
              all: {
                summary_metrics: { IMPRESSION: 400, SAVE: 12, PIN_CLICK: 18, OUTBOUND_CLICK: 7 },
              },
            },
          },
        };
      }
      if (tool === 'INSTAGRAM_GET_IG_MEDIA_INSIGHTS') {
        return { data: { data: [{ name: 'views', values: [{ value: 100 }] }] } };
      }
      return { data: { like_count: 10, comments_count: 2 } };
    });

    const result = await syncUserAnalytics('user-1', { refresh: true, limit: 1 });
    expect(mockPostFindMany).toHaveBeenCalledWith(
      expect.not.objectContaining({ take: expect.anything() })
    );
    expect(result.summary.totalPublished).toBe(2);
    expect(result.summary.trackedPosts).toBe(2);
    expect(result.summary.totals.views).toBe(500);
    expect(result.summary.totals.outboundClicks).toBe(7);
    expect(result.posts).toHaveLength(1);
    expect(mockPostFindFirst.mock.calls[0][0].where.id).toBe('p-unsynced');
  });

  it('uses a 1-day (24h) analytics cache TTL in isAnalyticsCacheFresh and syncSinglePostAnalytics', async () => {
    expect(ANALYTICS_CACHE_TTL_MS).toBe(24 * 60 * 60 * 1000);

    const nowMs = Date.parse('2027-01-02T12:00:00.000Z');
    const twoHoursAgo = new Date(nowMs - 2 * 60 * 60 * 1000).toISOString();
    const justUnderOneDay = new Date(nowMs - (24 * 60 * 60 * 1000 - 60 * 1000)).toISOString();
    const justOverOneDay = new Date(nowMs - (24 * 60 * 60 * 1000 + 60 * 1000)).toISOString();

    expect(isAnalyticsCacheFresh(null, nowMs)).toBe(false);
    expect(isAnalyticsCacheFresh({ fetchedAt: undefined }, nowMs)).toBe(false);
    expect(isAnalyticsCacheFresh({ fetchedAt: twoHoursAgo }, nowMs)).toBe(true);
    expect(isAnalyticsCacheFresh({ fetchedAt: justUnderOneDay }, nowMs)).toBe(true);
    expect(isAnalyticsCacheFresh({ fetchedAt: justOverOneDay }, nowMs)).toBe(false);

    const freshFetchedAt = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
    const staleFetchedAt = new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString();

    mockPostFindFirst.mockResolvedValueOnce({
      id: 'post-fresh-2h',
      title: 'Fresh IG Post',
      platform: 'INSTAGRAM',
      status: 'POSTED',
      publishedAt: new Date(),
      content: {
        format: 'carousel',
        caption: 'Fresh',
        slides: [],
        hashtags: [],
        altTexts: [],
        analytics: {
          views: 120,
          impressions: 120,
          reach: 100,
          likes: 10,
          comments: 1,
          shares: 0,
          saves: 2,
          clicks: null,
          outboundClicks: null,
          engagementRate: 10.83,
          platformPostId: 'ig-fresh-2h',
          platformUrl: null,
          fetchedAt: freshFetchedAt,
          source: 'live',
        },
      },
      publishAttempts: [{ status: 'success', response: { postId: 'ig-fresh-2h' } }],
    });

    const freshRes = await syncSinglePostAnalytics('user-1', 'post-fresh-2h', {
      forceRefresh: false,
    });
    expect(freshRes?.refreshed).toBe(false);
    expect(freshRes?.analytics?.views).toBe(120);
    expect(mockExecute).not.toHaveBeenCalled();

    mockPostFindFirst.mockResolvedValueOnce({
      id: 'post-stale-25h',
      title: 'Stale IG Post',
      platform: 'INSTAGRAM',
      status: 'POSTED',
      publishedAt: new Date(),
      content: {
        format: 'carousel',
        caption: 'Stale',
        slides: [],
        hashtags: [],
        altTexts: [],
        analytics: {
          views: 120,
          impressions: 120,
          reach: 100,
          likes: 10,
          comments: 1,
          shares: 0,
          saves: 2,
          clicks: null,
          outboundClicks: null,
          engagementRate: 10.83,
          platformPostId: 'ig-stale-25h',
          platformUrl: null,
          fetchedAt: staleFetchedAt,
          source: 'live',
        },
      },
      publishAttempts: [{ status: 'success', response: { postId: 'ig-stale-25h' } }],
    });
    mockExecute
      .mockResolvedValueOnce({ data: { like_count: 15, comments_count: 3 } })
      .mockResolvedValueOnce({ data: { data: [{ name: 'views', values: [{ value: 250 }] }] } });

    const staleRes = await syncSinglePostAnalytics('user-1', 'post-stale-25h', {
      forceRefresh: false,
    });
    expect(staleRes?.refreshed).toBe(true);
    expect(staleRes?.analytics?.views).toBe(250);
    expect(mockPostUpdate).toHaveBeenCalledTimes(1);
  });

  it('scopes refresh to postIds with 1-day cache when forceRefresh is false and force-refreshes when true', async () => {
    const freshFetchedAt = new Date(Date.now() - 30 * 60 * 1000).toISOString();
    const staleFetchedAt = new Date(Date.now() - 26 * 60 * 60 * 1000).toISOString();

    const freshPost = {
      id: 'p-fresh',
      title: 'Fresh Post',
      platform: 'INSTAGRAM',
      status: 'POSTED',
      publishedAt: new Date('2026-12-30T12:00:00Z'),
      content: {
        format: 'carousel',
        caption: 'Fresh',
        slides: [],
        hashtags: [],
        altTexts: [],
        analytics: {
          views: 100,
          impressions: 100,
          reach: 80,
          likes: 5,
          comments: 1,
          shares: 0,
          saves: 1,
          clicks: null,
          outboundClicks: null,
          engagementRate: 7,
          platformPostId: 'ig-fresh',
          platformUrl: null,
          fetchedAt: freshFetchedAt,
          source: 'live',
        },
      },
      publishAttempts: [{ status: 'success', response: { postId: 'ig-fresh' } }],
    };

    const stalePost = {
      id: 'p-stale',
      title: 'Stale Pin',
      platform: 'PINTEREST',
      status: 'POSTED',
      publishedAt: new Date('2026-12-28T12:00:00Z'),
      content: {
        format: 'pin',
        caption: 'Stale',
        slides: [],
        hashtags: [],
        altTexts: [],
        analytics: {
          views: 10,
          impressions: 10,
          reach: null,
          likes: 0,
          comments: 0,
          shares: null,
          saves: 1,
          clicks: 2,
          outboundClicks: 1,
          engagementRate: 30,
          platformPostId: 'pin-stale',
          platformUrl: null,
          fetchedAt: staleFetchedAt,
          source: 'live',
        },
      },
      publishAttempts: [{ status: 'success', response: { postId: 'pin-stale' } }],
    };

    const otherPagePost = {
      id: 'p-other',
      title: 'Other Page Post',
      platform: 'PINTEREST',
      status: 'POSTED',
      publishedAt: new Date('2026-12-25T12:00:00Z'),
      content: {
        format: 'pin',
        caption: 'Other',
        slides: [],
        hashtags: [],
        altTexts: [],
        analytics: {
          views: 50,
          impressions: 50,
          reach: null,
          likes: 0,
          comments: 0,
          shares: null,
          saves: 2,
          clicks: 3,
          outboundClicks: 1,
          engagementRate: 10,
          platformPostId: 'pin-other',
          platformUrl: null,
          fetchedAt: staleFetchedAt,
          source: 'live',
        },
      },
      publishAttempts: [{ status: 'success', response: { postId: 'pin-other' } }],
    };

    const allPosts = [freshPost, stalePost, otherPagePost];
    mockPostFindMany.mockResolvedValue(allPosts);
    mockPostFindFirst.mockImplementation(async (args: { where: { id: string } }) =>
      allPosts.find((p) => p.id === args.where.id) ?? null
    );

    // 1. Empty postIds makes zero Composio calls
    const emptyRes = await syncUserAnalytics('user-1', {
      refresh: true,
      forceRefresh: false,
      postIds: [],
    });
    expect(emptyRes.refreshedCount).toBe(0);
    expect(emptyRes.posts).toEqual([]);
    expect(mockExecute).not.toHaveBeenCalled();

    // 2. All-fresh postIds makes zero Composio calls
    const allFreshRes = await syncUserAnalytics('user-1', {
      refresh: true,
      forceRefresh: false,
      postIds: ['p-fresh'],
    });
    expect(allFreshRes.refreshedCount).toBe(0);
    expect(allFreshRes.posts.map((p) => p.postId)).toEqual(['p-fresh']);
    expect(mockExecute).not.toHaveBeenCalled();

    // 3. Mixed postIds with forceRefresh: false refreshes ONLY stale post and keeps untruncated summary
    mockExecute.mockResolvedValueOnce({
      data: {
        analytics: {
          all: {
            summary_metrics: { IMPRESSION: 300, SAVE: 8, PIN_CLICK: 14, OUTBOUND_CLICK: 6 },
          },
        },
      },
    });
    const scopedRes = await syncUserAnalytics('user-1', {
      refresh: true,
      forceRefresh: false,
      postIds: ['p-fresh', 'p-stale'],
    });
    expect(scopedRes.refreshedCount).toBe(1);
    expect(mockExecute).toHaveBeenCalledTimes(1);
    expect(mockExecute).toHaveBeenCalledWith(
      'PINTEREST_GET_PIN_ANALYTICS',
      expect.objectContaining({ pin_id: 'pin-stale' })
    );
    expect(scopedRes.posts.map((p) => p.postId)).toEqual(['p-fresh', 'p-stale']);
    // Summary includes freshPost (100) + refreshed stalePost (300) + otherPagePost (50) = 450
    expect(scopedRes.summary.totals.views).toBe(450);

    // 4. forceRefresh: true refreshes even fresh posts inside postIds
    mockExecute.mockReset();
    mockExecute
      .mockResolvedValueOnce({ data: { like_count: 9, comments_count: 2 } })
      .mockResolvedValueOnce({ data: { data: [{ name: 'views', values: [{ value: 180 }] }] } });

    const forcedRes = await syncUserAnalytics('user-1', {
      refresh: true,
      forceRefresh: true,
      postIds: ['p-fresh'],
    });
    expect(forcedRes.refreshedCount).toBe(1);
    expect(forcedRes.posts[0].analytics?.views).toBe(180);
    expect(forcedRes.summary.totals.views).toBe(240);
  });
});
