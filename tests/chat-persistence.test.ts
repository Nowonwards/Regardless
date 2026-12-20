/** @jest-environment node */
import { NextRequest } from 'next/server';

const mockGetAuthUser = jest.fn();
const mockGetResolvedAiCredentials = jest.fn();
const mockGenerateStreamCompletion = jest.fn();
const mockGenerateGeminiText = jest.fn();

const mockChatSessionCreate = jest.fn();
const mockChatSessionFindUnique = jest.fn();
const mockChatSessionUpdate = jest.fn();
const mockChatMessageCreate = jest.fn();
const mockChatMessageDelete = jest.fn();

jest.mock('@/lib/auth', () => ({
  getAuthUser: (...args: unknown[]) => mockGetAuthUser(...args),
}));

jest.mock('@/lib/ai-config', () => ({
  getResolvedAiCredentials: (...args: unknown[]) => mockGetResolvedAiCredentials(...args),
}));

jest.mock('@/lib/ollama', () => ({
  generateStreamCompletion: (...args: unknown[]) => mockGenerateStreamCompletion(...args),
}));

jest.mock('@/lib/composio', () => ({
  generateGeminiText: (...args: unknown[]) => mockGenerateGeminiText(...args),
}));

jest.mock('@/lib/agents/tools/tavily-search', () => ({
  executeTavilySearch: jest.fn(),
  formatSearchResultsForPrompt: jest.fn(),
  determineSearchQueryWithLLM: jest.fn().mockResolvedValue({ needed: false }),
  buildTechNewsSearchQuery: jest.fn((q: string) => q),
}));

jest.mock('@/lib/prisma', () => ({
  prisma: {
    chatSession: {
      create: (...args: unknown[]) => mockChatSessionCreate(...args),
      findUnique: (...args: unknown[]) => mockChatSessionFindUnique(...args),
      update: (...args: unknown[]) => mockChatSessionUpdate(...args),
    },
    chatMessage: {
      create: (...args: unknown[]) => mockChatMessageCreate(...args),
      delete: (...args: unknown[]) => mockChatMessageDelete(...args),
    },
  },
}));

import { POST } from '@/app/api/chat/route';

async function readSseEvents(response: Response): Promise<Array<Record<string, unknown>>> {
  const reader = response.body!.getReader();
  const decoder = new TextDecoder();
  let raw = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    raw += decoder.decode(value, { stream: true });
  }
  const events: Array<Record<string, unknown>> = [];
  for (const line of raw.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('data:')) continue;
    events.push(JSON.parse(trimmed.slice(5).trim()));
  }
  return events;
}

describe('Chat API persistence on provider error', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetAuthUser.mockResolvedValue({ id: 'user-1', email: 'test@example.com' });
    mockGetResolvedAiCredentials.mockResolvedValue({
      ollamaApiKey: 'ollama-key',
      ollamaBaseUrl: 'https://api.ollama.com',
      ollamaModel: 'gemma4:31b',
      composioApiKey: null,
      routing: {
        textProvider: 'ollama',
        slideProvider: 'og_typography',
        reelProvider: 'local_motion',
      },
    });
    mockChatSessionCreate.mockResolvedValue({
      id: 'sess-err-1',
      userId: 'user-1',
      title: 'Generate 3 AI Post Ideas',
      messages: [],
    });
    mockChatSessionUpdate.mockResolvedValue({ id: 'sess-err-1' });
    mockChatMessageCreate.mockResolvedValue({ id: 'msg-1' });
  });

  it('persists both user prompt and assistant error notice when AI provider fails', async () => {
    mockGenerateStreamCompletion.mockRejectedValueOnce(
      new Error('Failed to generate stream completion: Add usage credits or subscribe')
    );
    mockGenerateGeminiText.mockResolvedValueOnce(null);

    const request = new NextRequest('http://localhost:3000/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: 'Generate 3 AI post ideas',
        sessionId: 'new',
        platforms: ['INSTAGRAM'],
        searchNews: false,
      }),
    });

    const response = await POST(request);
    expect(response.status).toBe(200);

    const events = await readSseEvents(response);

    // User message was saved before the LLM call failed
    expect(mockChatMessageCreate).toHaveBeenCalledWith({
      data: {
        sessionId: 'sess-err-1',
        role: 'user',
        content: 'Generate 3 AI post ideas',
      },
    });

    // Assistant error message was persisted with error metadata
    expect(mockChatMessageCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        sessionId: 'sess-err-1',
        role: 'assistant',
        content: expect.stringContaining('Add usage credits'),
        metadata: expect.objectContaining({
          error: true,
          errorMessage: expect.stringContaining('Add usage credits'),
        }),
      }),
    });

    // SSE stream emitted both session_info and error
    expect(events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: 'session_info', sessionId: 'sess-err-1' }),
        expect.objectContaining({
          type: 'error',
          message: expect.stringContaining('Add usage credits'),
        }),
      ])
    );
  });

  it('cleans up failed assistant error message and avoids duplicating user message on retry', async () => {
    mockChatSessionFindUnique.mockResolvedValueOnce({
      id: 'sess-retry-1',
      userId: 'user-1',
      title: 'Google Gemini 4 Models',
      messages: [
        {
          id: 'msg-u1',
          role: 'user',
          content: 'post on new gemini 4 models',
          metadata: null,
        },
        {
          id: 'msg-err-1',
          role: 'assistant',
          content: 'Model overloaded (HTTP 503)',
          metadata: { error: true, errorMessage: 'Model overloaded (HTTP 503)' },
        },
      ],
    });
    mockChatMessageDelete.mockResolvedValueOnce({ id: 'msg-err-1' });
    mockGenerateStreamCompletion.mockImplementationOnce(
      async (
        _messages: unknown[],
        _opts: unknown,
        onChunk: (chunk: string) => void
      ) => {
        onChunk('Recovered Gemini 4 ideas');
        return 'Recovered Gemini 4 ideas';
      }
    );

    const request = new NextRequest('http://localhost:3000/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: 'post on new gemini 4 models',
        sessionId: 'sess-retry-1',
        platforms: ['INSTAGRAM'],
        searchNews: false,
        isRetry: true,
      }),
    });

    const response = await POST(request);
    expect(response.status).toBe(200);

    const events = await readSseEvents(response);

    expect(mockChatMessageDelete).toHaveBeenCalledWith({
      where: { id: 'msg-err-1' },
    });
    expect(mockChatMessageCreate).toHaveBeenCalledTimes(1);
    expect(mockChatMessageCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        sessionId: 'sess-retry-1',
        role: 'assistant',
        content: 'Recovered Gemini 4 ideas',
      }),
    });
    expect(events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: 'done', done: true, sessionId: 'sess-retry-1' }),
      ])
    );
  });
});
