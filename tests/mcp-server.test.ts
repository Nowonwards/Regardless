/** @jest-environment node */
const mockUserFindUnique = jest.fn();
const mockPostCreate = jest.fn();
const mockPostFindMany = jest.fn();
const mockListPinterestBoards = jest.fn();

jest.mock('@/lib/prisma', () => ({
  prisma: {
    user: { findUnique: (...args: unknown[]) => mockUserFindUnique(...args) },
    post: {
      create: (...args: unknown[]) => mockPostCreate(...args),
      findMany: (...args: unknown[]) => mockPostFindMany(...args),
    },
  },
}));

jest.mock('@/lib/composio', () => ({
  listPinterestBoards: (...args: unknown[]) => mockListPinterestBoards(...args),
}));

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

  it('responds to initialize and lists all 7 MCP tools', async () => {
    const init = await handleMcpJsonRpc({ jsonrpc: '2.0', id: 1, method: 'initialize' }, testUser);
    expect((init?.result as any)?.serverInfo?.name).toBe('regardless-mcp');

    const listed = await handleMcpJsonRpc({ jsonrpc: '2.0', id: 2, method: 'tools/list' }, testUser);
    expect((listed?.result as any)?.tools).toHaveLength(MCP_TOOLS.length);
    expect((listed?.result as any)?.tools.map((t: any) => t.name)).toContain(
      'batch_create_pins_from_csv'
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
});
