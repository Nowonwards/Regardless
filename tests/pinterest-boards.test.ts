/** @jest-environment node */
import { NextRequest } from 'next/server';

const mockExecute = jest.fn();
const mockGetAuthUser = jest.fn();
const mockConnFindUnique = jest.fn();
const mockConnUpdate = jest.fn();

jest.mock('@composio/core', () => ({
  Composio: jest.fn().mockImplementation(() => ({
    create: jest.fn().mockResolvedValue({ execute: mockExecute }),
    connectedAccounts: { list: jest.fn() },
  })),
}));

jest.mock('@/lib/auth', () => ({
  getAuthUser: (...args: unknown[]) => mockGetAuthUser(...args),
}));

jest.mock('@/lib/prisma', () => ({
  prisma: {
    platformConnection: {
      findUnique: (...args: unknown[]) => mockConnFindUnique(...args),
      update: (...args: unknown[]) => mockConnUpdate(...args),
    },
  },
}));

import { createPinterestBoard } from '@/lib/composio';
import {
  extractDefaultBoardFromMetadata,
  setDefaultPinterestBoard,
} from '@/lib/pinterest-boards';
import { GET, POST, PATCH } from '@/app/api/platforms/pinterest/boards/route';

describe('Pinterest board helpers & API routes', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetAuthUser.mockResolvedValue({ id: 'user-pin-1', email: 'pin@example.com' });
    mockConnFindUnique.mockResolvedValue({
      id: 'conn-1',
      status: 'CONNECTED',
      metadata: { username: 'creator', defaultBoardId: 'b-old', defaultBoardName: 'Old Board' },
    });
    mockConnUpdate.mockResolvedValue({});
  });

  it('extracts default board metadata safely', () => {
    expect(extractDefaultBoardFromMetadata(null)).toEqual({
      defaultBoardId: null,
      defaultBoardName: null,
    });
    expect(
      extractDefaultBoardFromMetadata({ defaultBoardId: 'b-1', defaultBoardName: 'Tech Finds' })
    ).toEqual({
      defaultBoardId: 'b-1',
      defaultBoardName: 'Tech Finds',
    });
  });

  it('preserves existing metadata when updating default Pinterest board', async () => {
    const res = await setDefaultPinterestBoard('user-pin-1', {
      id: 'b-new',
      name: 'Tech & Everyday Finds',
    });
    expect(res).toEqual({
      defaultBoardId: 'b-new',
      defaultBoardName: 'Tech & Everyday Finds',
    });
    expect(mockConnUpdate).toHaveBeenCalledWith({
      where: { id: 'conn-1' },
      data: {
        metadata: {
          username: 'creator',
          defaultBoardId: 'b-new',
          defaultBoardName: 'Tech & Everyday Finds',
        },
      },
    });
  });

  it('creates a Pinterest board via Composio and retries without privacy if rejected', async () => {
    mockExecute
      .mockResolvedValueOnce({ error: 'Unknown parameter privacy' })
      .mockResolvedValueOnce({
        data: { id: 'board-99', name: 'Tech Finds', description: 'Gear picks' },
      });

    const board = await createPinterestBoard('user-pin-1', {
      name: 'Tech Finds',
      description: 'Gear picks',
      privacy: 'PUBLIC',
    });
    expect(board.id).toBe('board-99');
    expect(board.name).toBe('Tech Finds');
    expect(mockExecute).toHaveBeenCalledTimes(2);
    expect(mockExecute.mock.calls[1][1]).not.toHaveProperty('privacy');
  });

  it('handles GET, POST, and PATCH on /api/platforms/pinterest/boards', async () => {
    mockExecute.mockResolvedValueOnce({
      data: { items: [{ id: 'b-old', name: 'Old Board', pin_count: 3 }] },
    });
    const getRes = await GET();
    const getData = await getRes.json();
    expect(getRes.status).toBe(200);
    expect(getData.defaultBoardId).toBe('b-old');
    expect(getData.boards).toHaveLength(1);

    mockExecute.mockResolvedValueOnce({
      data: { id: 'b-created', name: 'New Finds', privacy: 'PUBLIC' },
    });
    const postReq = new NextRequest('http://localhost:3000/api/platforms/pinterest/boards', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'New Finds', setAsDefault: true }),
    });
    const postRes = await POST(postReq);
    const postData = await postRes.json();
    expect(postRes.status).toBe(201);
    expect(postData.board.id).toBe('b-created');
    expect(postData.defaultBoardId).toBe('b-created');

    const patchReq = new NextRequest('http://localhost:3000/api/platforms/pinterest/boards', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ boardId: 'b-old', boardName: 'Old Board' }),
    });
    const patchRes = await PATCH(patchReq);
    const patchData = await patchRes.json();
    expect(patchRes.status).toBe(200);
    expect(patchData.defaultBoardId).toBe('b-old');
  });
});
