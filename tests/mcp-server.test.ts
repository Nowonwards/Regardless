/** @jest-environment node */
const mockUserFindUnique = jest.fn();
const mockPostCreate = jest.fn();
const mockPostFindMany = jest.fn();
const mockPostUpdate = jest.fn();
const mockPostUpdateMany = jest.fn();
const mockPostVersionUpdate = jest.fn();
const mockListPinterestBoards = jest.fn();
const mockCreatePinterestBoard = jest.fn();
const mockGetDefaultPinterestBoard = jest.fn();
const mockSetDefaultPinterestBoard = jest.fn();
const mockGetPlatformConnectionStatus = jest.fn();
const mockSyncSinglePostAnalytics = jest.fn();
const mockSyncUserAnalytics = jest.fn();

jest.mock('@/lib/prisma', () => ({
  prisma: {
    user: { findUnique: (...args: unknown[]) => mockUserFindUnique(...args) },
    post: {
      create: (...args: unknown[]) => mockPostCreate(...args),
      findMany: (...args: unknown[]) => mockPostFindMany(...args),
      update: (...args: unknown[]) => mockPostUpdate(...args),
      updateMany: (...args: unknown[]) => mockPostUpdateMany(...args),
    },
    postVersion: {
      update: (...args: unknown[]) => mockPostVersionUpdate(...args),
    },
  },
}));

jest.mock('@/lib/composio', () => ({
  listPinterestBoards: (...args: unknown[]) => mockListPinterestBoards(...args),
  createPinterestBoard: (...args: unknown[]) => mockCreatePinterestBoard(...args),
  getPlatformConnectionStatus: (...args: unknown[]) => mockGetPlatformConnectionStatus(...args),
}));

jest.mock('@/lib/pinterest-boards', () => ({
  getDefaultPinterestBoard: (...args: unknown[]) => mockGetDefaultPinterestBoard(...args),
  setDefaultPinterestBoard: (...args: unknown[]) => mockSetDefaultPinterestBoard(...args),
}));

jest.mock('@/lib/analytics', () => {
  const actual = jest.requireActual('@/lib/analytics');
  return {
    ...actual,
    syncSinglePostAnalytics: (...args: unknown[]) => mockSyncSinglePostAnalytics(...args),
    syncUserAnalytics: (...args: unknown[]) => mockSyncUserAnalytics(...args),
  };
});

import { createMcpToken, verifyMcpToken } from '@/lib/mcp-auth';
import { handleMcpJsonRpc, MCP_TOOLS } from '@/lib/mcp/server';

describe('Regardless MCP auth & server tools', () => {
  const originalSecret = process.env.MCP_TOKEN_SECRET;
  const testUser = { id: 'user-mcp-1', email: 'creator@example.com', name: 'Creator' };

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.MCP_TOKEN_SECRET = 'test-mcp-secret-value-12345';
    mockUserFindUnique.mockResolvedValue(testUser);
    mockListPinterestBoards.mockResolvedValue([
      { id: 'board-desk', name: 'Desk Setup Finds' },
      { id: 'board-tech', name: 'Tech Gear Picks' },
    ]);
    mockCreatePinterestBoard.mockResolvedValue({
      id: 'board-new',
      name: 'Tech & Everyday Finds',
      privacy: 'PUBLIC',
    });
    mockGetDefaultPinterestBoard.mockResolvedValue({
      connected: true,
      defaultBoardId: null,
      defaultBoardName: null,
    });
    mockSetDefaultPinterestBoard.mockImplementation(async (_u: string, board: any) => ({
      defaultBoardId: board?.id || null,
      defaultBoardName: board?.name || null,
    }));
    mockGetPlatformConnectionStatus.mockImplementation(async (_u: string, p: string) => ({
      connected: p !== 'PINTEREST',
      connectedAccountId: p !== 'PINTEREST' ? `acc-${p.toLowerCase()}` : undefined,
    }));
    mockPostCreate.mockImplementation(async ({ data }: any) => ({
      id: `post-${Math.random().toString(36).slice(2, 7)}`,
      title: data.title,
      platform: data.platform,
      status: data.status,
      scheduledAt: data.scheduledAt,
      createdAt: new Date(),
    }));
  });

  afterAll(() => {
    process.env.MCP_TOKEN_SECRET = originalSecret;
  });

  it('creates and verifies valid MCP tokens and rejects tampered tokens', async () => {
    const token = createMcpToken('user-mcp-1');
    expect(token.startsWith('rg_mcp_')).toBe(true);

    const verified = await verifyMcpToken(token);
    expect(verified).toEqual(testUser);

    const tampered = `${token.slice(0, -1)}${token.endsWith('a') ? 'b' : 'a'}`;
    expect(await verifyMcpToken(tampered)).toBeNull();
    expect(await verifyMcpToken('invalid-token')).toBeNull();
  });

  it('responds to initialize and lists all 15 MCP tools', async () => {
    const init = await handleMcpJsonRpc({ jsonrpc: '2.0', id: 1, method: 'initialize' }, testUser);
    expect((init?.result as any)?.serverInfo?.name).toBe('regardless-mcp');

    const listed = await handleMcpJsonRpc({ jsonrpc: '2.0', id: 2, method: 'tools/list' }, testUser);
    const toolNames = (listed?.result as any)?.tools.map((t: any) => t.name);
    expect(toolNames).toHaveLength(MCP_TOOLS.length);
    expect(MCP_TOOLS.length).toBe(15);
    expect(toolNames).toEqual(
      expect.arrayContaining([
        'list_connected_platforms',
        'create_post',
        'list_posts',
        'create_pinterest_board',
        'update_post',
        'approve_post',
        'get_post_analytics',
        'get_analytics_summary',
        'batch_create_pins_from_csv',
      ])
    );
  });

  it('creates a single Pinterest affiliate Pin draft with matched board and disclosure', async () => {
    const res = await handleMcpJsonRpc(
      {
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: {
          name: 'create_pinterest_pin',
          arguments: {
            title: 'Ergonomic Aluminum Laptop Stand',
            description: 'Clean desk upgrade for remote engineers.',
            destination_url: 'https://shop.example.com/stand?ref=myid',
            board_name: 'Desk Setup Finds',
            hashtags: ['desksetup', 'ergonomics'],
          },
        },
      },
      testUser
    );

    const payload = JSON.parse((res?.result as any).content[0].text);
    expect(payload.success).toBe(true);
    expect(payload.boardId).toBe('board-desk');
    expect(payload.destinationUrl).toBe('https://shop.example.com/stand?ref=myid');

    const savedData = mockPostCreate.mock.calls[0][0].data;
    expect(savedData.platform).toBe('PINTEREST');
    expect(savedData.content.destinationUrl).toBe('https://shop.example.com/stand?ref=myid');
    expect(savedData.content.boardId).toBe('board-desk');
    expect(savedData.content.caption).toContain('#affiliate');
  });

  it('batch creates and drip-schedules affiliate Pins spaced by interval_hours from CSV', async () => {
    const startAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    const csv = `product_name,affiliate_url,board_name,niche,notes
"Desk Lamp",https://shop.example.com/lamp?ref=1,"Desk Setup Finds","desk","Warm light bar"
"USB-C Hub",https://shop.example.com/hub?ref=2,"Tech Gear Picks","gadgets","7-in-1 travel hub"`;

    const res = await handleMcpJsonRpc(
      {
        jsonrpc: '2.0',
        id: 4,
        method: 'tools/call',
        params: {
          name: 'batch_create_pins_from_csv',
          arguments: {
            csv,
            drip_schedule: true,
            start_at: startAt,
            interval_hours: 6,
          },
        },
      },
      testUser
    );

    const payload = JSON.parse((res?.result as any).content[0].text);
    expect(payload.createdCount).toBe(2);
    expect(payload.errorCount).toBe(0);
    expect(payload.created[0].status).toBe('SCHEDULED');
    expect(payload.created[1].status).toBe('SCHEDULED');

    const t0 = new Date(payload.created[0].scheduledAt).getTime();
    const t1 = new Date(payload.created[1].scheduledAt).getTime();
    expect(Math.round((t1 - t0) / (1000 * 60 * 60))).toBe(6);
  });

  it('lists connected platforms with native formats', async () => {
    const res = await handleMcpJsonRpc(
      {
        jsonrpc: '2.0',
        id: 5,
        method: 'tools/call',
        params: { name: 'list_connected_platforms', arguments: {} },
      },
      testUser
    );
    const payload = JSON.parse((res?.result as any).content[0].text);
    expect(payload.count).toBe(3);
    const li = payload.platforms.find((p: any) => p.platform === 'LINKEDIN');
    const pin = payload.platforms.find((p: any) => p.platform === 'PINTEREST');
    expect(li.connected).toBe(true);
    expect(li.allowedFormats).toEqual(['text', 'single-image', 'carousel']);
    expect(pin.connected).toBe(false);
    expect(pin.allowedFormats).toEqual(['pin']);
  });

  it('creates native posts for LinkedIn, Instagram, and Pinterest via create_post', async () => {
    const liRes = await handleMcpJsonRpc(
      {
        jsonrpc: '2.0',
        id: 6,
        method: 'tools/call',
        params: {
          name: 'create_post',
          arguments: {
            platform: 'LINKEDIN',
            format: 'video', // should clamp to text on LinkedIn
            title: 'Engineering Tradeoffs',
            caption: 'Short, sharp systems insight.',
            hashtags: ['engineering', 'architecture'],
          },
        },
      },
      testUser
    );
    const liPayload = JSON.parse((liRes?.result as any).content[0].text);
    expect(liPayload.success).toBe(true);
    expect(liPayload.format).toBe('text');
    expect(liPayload.slideCount).toBe(0);

    const igRes = await handleMcpJsonRpc(
      {
        jsonrpc: '2.0',
        id: 7,
        method: 'tools/call',
        params: {
          name: 'create_post',
          arguments: {
            platform: 'INSTAGRAM',
            format: 'carousel',
            title: '3 API Tips',
            caption: 'Save this carousel for later.',
            slides: [
              { headline: 'Hook', body: 'Read this first' },
              { headline: 'Tip 1', body: 'Use pagination' },
            ],
          },
        },
      },
      testUser
    );
    const igPayload = JSON.parse((igRes?.result as any).content[0].text);
    expect(igPayload.success).toBe(true);
    expect(igPayload.slideCount).toBe(2);
    expect(igPayload.aspectRatio).toBe('4:5');

    const pinRes = await handleMcpJsonRpc(
      {
        jsonrpc: '2.0',
        id: 8,
        method: 'tools/call',
        params: {
          name: 'create_post',
          arguments: {
            platform: 'PINTEREST',
            title: 'Desk Organizer',
            caption: 'Clean workspace essentials.',
            destination_url: 'https://shop.example.com/organizer?ref=1',
            affiliate_disclosure: true,
          },
        },
      },
      testUser
    );
    const pinPayload = JSON.parse((pinRes?.result as any).content[0].text);
    expect(pinPayload.success).toBe(true);
    expect(pinPayload.destinationUrl).toBe('https://shop.example.com/organizer?ref=1');
  });

  it('lists all posts with live URLs and cached analytics', async () => {
    mockPostFindMany.mockResolvedValue([
      {
        id: 'p-ig-1',
        title: 'Published IG Post',
        platform: 'INSTAGRAM',
        status: 'POSTED',
        scheduledAt: null,
        publishedAt: new Date('2026-12-26T10:00:00Z'),
        updatedAt: new Date('2026-12-26T10:00:00Z'),
        content: {
          format: 'carousel',
          caption: 'My published carousel caption',
          slides: [{ id: 's1' }, { id: 's2' }],
          analytics: { views: 2100, likes: 120, comments: 15, source: 'live' },
        },
        publishAttempts: [
          { status: 'success', response: { postId: 'ig-99', url: 'https://instagram.com/p/99/' } },
        ],
      },
    ]);

    const res = await handleMcpJsonRpc(
      {
        jsonrpc: '2.0',
        id: 9,
        method: 'tools/call',
        params: { name: 'list_posts', arguments: { platform: 'INSTAGRAM' } },
      },
      testUser
    );
    const payload = JSON.parse((res?.result as any).content[0].text);
    expect(payload.count).toBe(1);
    expect(payload.posts[0].platformUrl).toBe('https://instagram.com/p/99/');
    expect(payload.posts[0].analytics.views).toBe(2100);
    expect(payload.posts[0].slideCount).toBe(2);
  });

  it('fetches single-post and summary analytics via MCP tools', async () => {
    mockSyncSinglePostAnalytics.mockResolvedValue({
      postId: 'p-ig-1',
      platform: 'INSTAGRAM',
      analytics: { views: 2400, likes: 140, source: 'live' },
    });
    mockSyncUserAnalytics.mockResolvedValue({
      summary: { totalPublished: 3, trackedPosts: 2, totals: { views: 5400 } },
      posts: [],
    });

    const single = await handleMcpJsonRpc(
      {
        jsonrpc: '2.0',
        id: 10,
        method: 'tools/call',
        params: { name: 'get_post_analytics', arguments: { post_id: 'p-ig-1', refresh: true } },
      },
      testUser
    );
    expect(JSON.parse((single?.result as any).content[0].text).analytics.views).toBe(2400);

    const summary = await handleMcpJsonRpc(
      {
        jsonrpc: '2.0',
        id: 11,
        method: 'tools/call',
        params: { name: 'get_analytics_summary', arguments: { refresh: false } },
      },
      testUser
    );
    expect(JSON.parse((summary?.result as any).content[0].text).summary.totals.views).toBe(5400);
  });

  it('approves single and multiple draft posts while skipping already posted or missing posts', async () => {
    mockPostFindMany.mockResolvedValueOnce([
      { id: 'draft-1', title: 'Draft One', platform: 'PINTEREST', status: 'DRAFTED' },
    ]);
    mockPostUpdateMany.mockResolvedValueOnce({ count: 1 });

    const singleRes = await handleMcpJsonRpc(
      {
        jsonrpc: '2.0',
        id: 12,
        method: 'tools/call',
        params: { name: 'approve_post', arguments: { post_id: 'draft-1' } },
      },
      testUser
    );
    const singlePayload = JSON.parse((singleRes?.result as any).content[0].text);
    expect(singlePayload.success).toBe(true);
    expect(singlePayload.approvedCount).toBe(1);
    expect(singlePayload.approved[0].status).toBe('APPROVED');
    expect(mockPostUpdateMany).toHaveBeenCalledWith({
      where: { id: { in: ['draft-1'] }, userId: testUser.id },
      data: { status: 'APPROVED' },
    });

    mockPostFindMany.mockResolvedValueOnce([
      { id: 'draft-2', title: 'Draft Two', platform: 'PINTEREST', status: 'DRAFTED' },
      { id: 'posted-1', title: 'Already Live', platform: 'INSTAGRAM', status: 'POSTED' },
    ]);
    mockPostUpdateMany.mockResolvedValueOnce({ count: 1 });

    const batchRes = await handleMcpJsonRpc(
      {
        jsonrpc: '2.0',
        id: 13,
        method: 'tools/call',
        params: {
          name: 'approve_post',
          arguments: { post_ids: ['draft-2', 'posted-1', 'missing-99'] },
        },
      },
      testUser
    );
    const batchPayload = JSON.parse((batchRes?.result as any).content[0].text);
    expect(batchPayload.success).toBe(true);
    expect(batchPayload.approvedCount).toBe(1);
    expect(batchPayload.approved[0].id).toBe('draft-2');
    expect(batchPayload.skipped).toEqual([
      { id: 'posted-1', reason: 'Post is already published (POSTED)' },
      { id: 'missing-99', reason: 'Post not found' },
    ]);
  });

  it('creates a Pinterest board and sets it as default via MCP', async () => {
    const res = await handleMcpJsonRpc(
      {
        jsonrpc: '2.0',
        id: 14,
        method: 'tools/call',
        params: {
          name: 'create_pinterest_board',
          arguments: {
            name: 'Tech & Everyday Finds',
            description: 'Curated tech & desk essentials',
            privacy: 'PUBLIC',
            set_as_default: true,
          },
        },
      },
      testUser
    );
    const payload = JSON.parse((res?.result as any).content[0].text);
    expect(payload.success).toBe(true);
    expect(payload.board.id).toBe('board-new');
    expect(payload.defaultBoardId).toBe('board-new');
    expect(mockSetDefaultPinterestBoard).toHaveBeenCalledWith(testUser.id, {
      id: 'board-new',
      name: 'Tech & Everyday Finds',
    });
  });

  it('batch-updates Pinterest board on drafts and their latest versions via update_post', async () => {
    mockPostFindMany.mockResolvedValueOnce([
      {
        id: 'pin-1',
        title: 'Lamp',
        platform: 'PINTEREST',
        status: 'DRAFTED',
        content: { format: 'pin', caption: 'Warm light', slides: [], hashtags: [], altTexts: [] },
        versions: [
          {
            id: 'ver-1',
            content: { format: 'pin', caption: 'Warm light', slides: [], hashtags: [], altTexts: [] },
          },
        ],
      },
      {
        id: 'pin-posted',
        title: 'Live Pin',
        platform: 'PINTEREST',
        status: 'POSTED',
        content: { format: 'pin' },
        versions: [],
      },
    ]);
    mockPostUpdate.mockResolvedValue({});
    mockPostVersionUpdate.mockResolvedValue({});

    const res = await handleMcpJsonRpc(
      {
        jsonrpc: '2.0',
        id: 15,
        method: 'tools/call',
        params: {
          name: 'update_post',
          arguments: {
            post_ids: ['pin-1', 'pin-posted'],
            board_id: 'board-new',
            board_name: 'Tech & Everyday Finds',
          },
        },
      },
      testUser
    );
    const payload = JSON.parse((res?.result as any).content[0].text);
    expect(payload.success).toBe(true);
    expect(payload.updatedCount).toBe(1);
    expect(payload.updated[0].boardId).toBe('board-new');
    expect(payload.skipped).toEqual([
      { id: 'pin-posted', reason: 'Post is already published (POSTED)' },
    ]);
    expect(mockPostVersionUpdate).toHaveBeenCalledTimes(1);
  });
});
