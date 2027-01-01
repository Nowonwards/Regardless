/** @jest-environment node */
import { NextRequest } from 'next/server';

const mockGetAuthUser = jest.fn();
const mockPostCount = jest.fn();
const mockPostFindMany = jest.fn();
const mockSessionDeleteMany = jest.fn();
const mockSessionCount = jest.fn();
const mockSessionFindMany = jest.fn();

jest.mock('@/lib/auth', () => ({
  getAuthUser: (...args: unknown[]) => mockGetAuthUser(...args),
}));

jest.mock('@/lib/prisma', () => ({
  prisma: {
    post: {
      count: (...args: unknown[]) => mockPostCount(...args),
      findMany: (...args: unknown[]) => mockPostFindMany(...args),
    },
    chatSession: {
      deleteMany: (...args: unknown[]) => mockSessionDeleteMany(...args),
      count: (...args: unknown[]) => mockSessionCount(...args),
      findMany: (...args: unknown[]) => mockSessionFindMany(...args),
      update: jest.fn(),
    },
  },
}));

import { GET as getHistory } from '@/app/api/history/route';
import { GET as getSessions } from '@/app/api/sessions/route';

describe('History & Sessions pagination API', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetAuthUser.mockResolvedValue({ id: 'user-1', email: 'test@example.com' });
    mockSessionDeleteMany.mockResolvedValue({ count: 0 });
  });

  it('returns numbered pagination metadata for published posts history', async () => {
    mockPostCount.mockResolvedValueOnce(25);
    mockPostFindMany.mockResolvedValueOnce([
      { id: 'post-11', title: 'Post 11' },
      { id: 'post-12', title: 'Post 12' },
    ]);

    const req = new NextRequest(
      'http://localhost:3000/api/history?page=2&limit=10&platform=INSTAGRAM&search=gemini'
    );
    const res = await getHistory(req);
    expect(res.status).toBe(200);

    const data = await res.json();
    expect(data.posts).toHaveLength(2);
    expect(data.pagination).toEqual({
      page: 2,
      limit: 10,
      total: 25,
      totalPages: 3,
      hasNextPage: true,
      hasPrevPage: true,
    });

    expect(mockPostFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        skip: 10,
        take: 10,
        where: expect.objectContaining({
          userId: 'user-1',
          status: 'POSTED',
          platform: 'INSTAGRAM',
          title: { contains: 'gemini', mode: 'insensitive' },
        }),
      })
    );
  });

  it('returns paginated chat sessions when page param is provided', async () => {
    mockSessionCount.mockResolvedValueOnce(14);
    mockSessionFindMany.mockResolvedValueOnce([
      {
        id: 'sess-6',
        title: 'AI Workflows',
        messages: [{ id: 'm1', role: 'user', content: 'AI workflows', metadata: null }],
        ideas: [],
      },
    ]);

    const req = new NextRequest(
      'http://localhost:3000/api/sessions?page=2&limit=5&search=AI'
    );
    const res = await getSessions(req);
    expect(res.status).toBe(200);

    const data = await res.json();
    expect(data.sessions).toHaveLength(1);
    expect(data.pagination).toEqual({
      page: 2,
      limit: 5,
      total: 14,
      totalPages: 3,
      hasNextPage: true,
      hasPrevPage: true,
    });

    expect(mockSessionFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        skip: 5,
        take: 5,
      })
    );
  });
});
