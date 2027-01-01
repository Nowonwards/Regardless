import React from 'react';
import { render, screen } from '@testing-library/react';
import { ChatInterface } from '@/components/chat/ChatInterface';
import { clearSuggestionsCache } from '@/lib/chat/suggestions-cache';

jest.mock('next/navigation', () => ({
  useRouter: () => ({
    push: jest.fn(),
    replace: jest.fn(),
  }),
}));

describe('ChatInterface Component', () => {
  beforeEach(() => {
    clearSuggestionsCache();
    global.fetch = jest.fn().mockImplementation((url: string) => {
      if (typeof url === 'string' && url.includes('/api/chat/suggestions')) {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              suggestions: [
                {
                  id: 'sug-1',
                  title: "Scan today's top AI model releases",
                  description: 'Pulls live headlines and finds the controversial angle.',
                  prompt: "Scan today's top AI model releases, controversies, and product launches.",
                },
                {
                  id: 'sug-2',
                  title: '3 hot-take carousels on developer salaries vs AI tooling',
                  description: 'Opinionated hooks, six slides each.',
                  prompt: 'Brainstorm 3 hot-take carousels on developer salaries vs AI tooling with 6 slides each.',
                },
                {
                  id: 'sug-3',
                  title: '4 practical Docker and Kubernetes tips',
                  description: 'Short, concrete, code-first slides.',
                  prompt: 'Create 4 practical Docker and Kubernetes tips as short, concrete, code-first slides.',
                },
                {
                  id: 'sug-4',
                  title: 'Turn a news URL into a carousel',
                  description: 'Paste a link and get a hook and slide outline.',
                  prompt: 'Help me turn a recent tech news article or URL into an engaging carousel deck.',
                },
              ],
            }),
        });
      }
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ messages: [], usedIdeas: [] }),
      });
    }) as jest.Mock;
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('renders the initial empty state with heading and dynamic suggestion cards', async () => {
    render(
      <ChatInterface
        sessionId="new"
        platforms={['INSTAGRAM']}
        connectedPlatforms={['INSTAGRAM']}
        sessions={[]}
      />
    );

    // Empty state heading
    expect(screen.getByText('What should we post about?')).toBeInTheDocument();
    expect(
      screen.getByText('Ask for ideas, paste a news link, or start from a suggestion.')
    ).toBeInTheDocument();

    // Suggestion cards loaded asynchronously
    expect(await screen.findByText("Scan today's top AI model releases")).toBeInTheDocument();
    expect(
      screen.getByText('3 hot-take carousels on developer salaries vs AI tooling')
    ).toBeInTheDocument();
    expect(screen.getByText('4 practical Docker and Kubernetes tips')).toBeInTheDocument();
    expect(screen.getByText('Turn a news URL into a carousel')).toBeInTheDocument();

    // Shuffle button
    expect(screen.getByRole('button', { name: /shuffle suggestions/i })).toBeInTheDocument();
  });

  it('renders the composer pinned at the bottom with input and send button', () => {
    render(
      <ChatInterface
        sessionId="new"
        platforms={['INSTAGRAM']}
        connectedPlatforms={['INSTAGRAM']}
        sessions={[]}
      />
    );

    const textarea = screen.getByPlaceholderText(
      'Ask for ideas, paste a news link, or start from a suggestion...'
    );
    expect(textarea).toBeInTheDocument();

    const sendButton = screen.getByRole('button', { name: /send message/i });
    expect(sendButton).toBeInTheDocument();
  });

  it('renders Channels, Live tech news, and Recent chats in the right rail with grouping and filtering', () => {
    const { fireEvent } = require('@testing-library/react');

    render(
      <ChatInterface
        sessionId="new"
        platforms={['INSTAGRAM']}
        connectedPlatforms={['INSTAGRAM']}
        sessions={[
          {
            id: 'sess-1',
            title: 'Google Gemini 4 Argon',
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          },
          {
            id: 'sess-2',
            title: 'DeepSeek Inference Scaling',
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          },
        ]}
      />
    );

    // Rail container semantic section
    const railSection = screen.getByRole('region', { name: /chat settings and history/i });
    expect(railSection).toBeInTheDocument();

    expect(screen.getByText('Channels')).toBeInTheDocument();
    expect(screen.getByText('Live tech news search')).toBeInTheDocument();
    expect(screen.getByText('Recent chats')).toBeInTheDocument();
    expect(screen.getByText('Google Gemini 4 Argon')).toBeInTheDocument();
    expect(screen.getByText('DeepSeek Inference Scaling')).toBeInTheDocument();

    // Grouping
    expect(screen.getByText(/^Today$/i)).toBeInTheDocument();

    // Footer
    expect(screen.getByText('2 of 2 chats')).toBeInTheDocument();
    expect(screen.getByText('View all in History')).toBeInTheDocument();

    // Filter chats
    const filterInput = screen.getByPlaceholderText('Filter chats');
    fireEvent.change(filterInput, { target: { value: 'gemini' } });
    expect(screen.getByText('Google Gemini 4 Argon')).toBeInTheDocument();
    expect(screen.queryByText('DeepSeek Inference Scaling')).not.toBeInTheDocument();
    expect(screen.getByText('1 of 2 chats')).toBeInTheDocument();

    // Filter with no match
    fireEvent.change(filterInput, { target: { value: 'kubernetes' } });
    expect(screen.getByText('No chats match "kubernetes".')).toBeInTheDocument();
    expect(screen.getByText('0 of 2 chats')).toBeInTheDocument();
  });

  it('correctly ticks and unticks idea cards on checkbox and card click, updating draft count', () => {
    const mockIdeas = [
      {
        id: 'idea-1',
        title: 'DeepSeek-V3 Architecture Breakthroughs',
        description: 'Analysis of DeepSeek-V3 mixture of experts architecture',
        hook: 'Why mixture of experts changes AI inference economics',
        angle: 'Technical deep-dive into AI economics',
        keyPoints: ['point 1', 'point 2'],
        suggestedFormat: 'carousel' as const,
        hashtags: ['#ai', '#deepseek'],
        platform: 'INSTAGRAM' as const,
      },
      {
        id: 'idea-2',
        title: 'PostgreSQL Vector Search Best Practices',
        description: 'Comprehensive guide to scaling pgvector in production',
        hook: 'Scaling pgvector in production',
        angle: 'Database optimization and vector retrieval',
        keyPoints: ['point 1', 'point 2'],
        suggestedFormat: 'carousel' as const,
        hashtags: ['#postgres', '#vectorsearch'],
        platform: 'LINKEDIN' as const,
      },
    ];

    const { fireEvent } = require('@testing-library/react');

    render(
      <ChatInterface
        sessionId="new"
        platforms={['INSTAGRAM']}
        connectedPlatforms={['INSTAGRAM']}
        sessions={[]}
        injectedIdeas={mockIdeas}
      />
    );

    // Initial state: injectedIdeas are preselected
    const draftButton = screen.getByRole('button', { name: /draft 2 selected/i });
    expect(draftButton).toBeInTheDocument();

    const card1 = screen.getByRole('checkbox', { name: /deepseek-v3 architecture breakthroughs/i });
    expect(card1).toHaveAttribute('aria-checked', 'true');

    const input1 = document.getElementById('idea-checkbox-idea-1') as HTMLInputElement;
    expect(input1.checked).toBe(true);

    // 1. Untick idea-1 by clicking the checkbox tick directly
    fireEvent.click(input1);
    expect(card1).toHaveAttribute('aria-checked', 'false');
    expect(input1.checked).toBe(false);
    expect(screen.getByRole('button', { name: /draft 1 selected/i })).toBeInTheDocument();

    // 2. Tick idea-1 back by clicking the checkbox tick directly
    fireEvent.click(input1);
    expect(card1).toHaveAttribute('aria-checked', 'true');
    expect(input1.checked).toBe(true);
    expect(screen.getByRole('button', { name: /draft 2 selected/i })).toBeInTheDocument();

    // 3. Untick idea-1 by clicking card title
    const cardTitle = screen.getByText('DeepSeek-V3 Architecture Breakthroughs');
    fireEvent.click(cardTitle);
    expect(card1).toHaveAttribute('aria-checked', 'false');
    expect(input1.checked).toBe(false);
    expect(screen.getByRole('button', { name: /draft 1 selected/i })).toBeInTheDocument();

    // 4. Tick idea-1 back by clicking card title
    fireEvent.click(cardTitle);
    expect(card1).toHaveAttribute('aria-checked', 'true');
    expect(input1.checked).toBe(true);
    expect(screen.getByRole('button', { name: /draft 2 selected/i })).toBeInTheDocument();

    // 5. Test keyboard Space on the card
    fireEvent.keyDown(card1, { key: ' ' });
    expect(card1).toHaveAttribute('aria-checked', 'false');
    expect(input1.checked).toBe(false);
    expect(screen.getByRole('button', { name: /draft 1 selected/i })).toBeInTheDocument();

    // 6. Test keyboard Enter on the card
    fireEvent.keyDown(card1, { key: 'Enter' });
    expect(card1).toHaveAttribute('aria-checked', 'true');
    expect(input1.checked).toBe(true);
    expect(screen.getByRole('button', { name: /draft 2 selected/i })).toBeInTheDocument();
  });

  it('renders disabled Send button when textarea is empty, and enabled when text is typed', () => {
    const { fireEvent } = require('@testing-library/react');

    render(
      <ChatInterface
        sessionId="new"
        platforms={['INSTAGRAM']}
        connectedPlatforms={['INSTAGRAM']}
        sessions={[]}
      />
    );

    const textarea = screen.getByPlaceholderText(
      'Ask for ideas, paste a news link, or start from a suggestion...'
    );
    const sendButton = screen.getByRole('button', { name: /send message/i });

    // Initially disabled
    expect(sendButton).toBeDisabled();
    expect(sendButton.className).toContain('cursor-not-allowed');

    // Type input
    fireEvent.change(textarea, { target: { value: 'Generate 3 AI posts' } });
    expect(sendButton).not.toBeDisabled();
    expect(sendButton.className).toContain('bg-primary');
  });

  it('clicking a suggestion card sends its prompt (not the title) and clears empty state', async () => {
    const { fireEvent, waitFor } = require('@testing-library/react');

    render(
      <ChatInterface
        sessionId="new"
        platforms={['INSTAGRAM']}
        connectedPlatforms={['INSTAGRAM']}
        sessions={[]}
      />
    );

    const card = await screen.findByText("Scan today's top AI model releases");
    expect(card).toBeInTheDocument();

    fireEvent.click(card);

    // The user message should be the prompt, NOT the title
    expect(
      await screen.findByText(
        "Scan today's top AI model releases, controversies, and product launches."
      )
    ).toBeInTheDocument();

    // Suggestion grid and heading disappear once messages exist
    await waitFor(() => {
      expect(screen.queryByText('What should we post about?')).not.toBeInTheDocument();
    });
  });

  it('clicking Shuffle button requests fresh suggestions passing exclude parameter', async () => {
    const { fireEvent } = require('@testing-library/react');

    render(
      <ChatInterface
        sessionId="new"
        platforms={['INSTAGRAM']}
        connectedPlatforms={['INSTAGRAM']}
        sessions={[]}
      />
    );

    await screen.findByText("Scan today's top AI model releases");

    const shuffleBtn = screen.getByRole('button', { name: /shuffle suggestions/i });
    fireEvent.click(shuffleBtn);

    expect(global.fetch).toHaveBeenCalledWith(
      expect.stringContaining('/api/chat/suggestions?exclude=')
    );
  });

  it('keeps user message and live Thinking loader visible when sessionId updates mid-stream', async () => {
    const { fireEvent, waitFor } = require('@testing-library/react');
    const { TextEncoder, TextDecoder } = require('util');
    Object.assign(global, { TextEncoder, TextDecoder });
    const encoder = new TextEncoder();

    let releaseSecondChunk!: () => void;
    const secondChunkGate = new Promise<void>((resolve) => {
      releaseSecondChunk = resolve;
    });

    global.fetch = jest.fn().mockImplementation((url: string) => {
      if (typeof url === 'string' && url.includes('/api/chat/suggestions')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ suggestions: [] }),
        });
      }
      if (typeof url === 'string' && url === '/api/chat') {
        let step = 0;
        const stream = {
          getReader: () => ({
            read: async () => {
              if (step === 0) {
                step = 1;
                return {
                  done: false,
                  value: encoder.encode(
                    'data: {"type":"session_info","sessionId":"sess-created-1","title":"Redis"}\n\n'
                  ),
                };
              }
              if (step === 1) {
                step = 2;
                await secondChunkGate;
                return {
                  done: false,
                  value: encoder.encode(
                    'data: {"type":"text","delta":"Here are ideas about Redis."}\n\ndata: {"type":"done","done":true,"sessionId":"sess-created-1"}\n\n'
                  ),
                };
              }
              return { done: true, value: undefined };
            },
          }),
        };
        return Promise.resolve({ ok: true, body: stream });
      }
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ messages: [], usedIdeas: [] }),
      });
    }) as jest.Mock;

    function Wrapper() {
      const [sid, setSid] = React.useState('new');
      return (
        <ChatInterface
          sessionId={sid}
          platforms={['INSTAGRAM']}
          connectedPlatforms={['INSTAGRAM']}
          sessions={[]}
          onSessionUpdate={(_title, newSid) => {
            if (newSid) setSid(newSid);
          }}
        />
      );
    }

    render(<Wrapper />);

    const textarea = screen.getByPlaceholderText(
      'Ask for ideas, paste a news link, or start from a suggestion...'
    );
    fireEvent.change(textarea, { target: { value: 'Redis caching strategies' } });
    fireEvent.click(screen.getByRole('button', { name: /send message/i }));

    // Immediately hides empty suggestion state and shows user message + Thinking loader
    await waitFor(() => {
      expect(screen.queryByText('What should we post about?')).not.toBeInTheDocument();
      expect(screen.getByText('Redis caching strategies')).toBeInTheDocument();
      expect(screen.getByText('Thinking')).toBeInTheDocument();
    });

    // Even after session_info changed sessionId to "sess-created-1", loader & message stay intact
    expect(screen.getByText('Redis caching strategies')).toBeInTheDocument();
    expect(screen.queryByText('What should we post about?')).not.toBeInTheDocument();

    releaseSecondChunk();
    await waitFor(() => {
      expect(screen.getByText('Here are ideas about Redis.')).toBeInTheDocument();
    });
  });

  it('reuses 30-minute client in-memory suggestions cache on remount until Shuffle is clicked', async () => {
    const { fireEvent } = require('@testing-library/react');

    const { unmount } = render(
      <ChatInterface
        sessionId="new"
        platforms={['INSTAGRAM']}
        connectedPlatforms={['INSTAGRAM']}
        sessions={[]}
      />
    );

    await screen.findByText("Scan today's top AI model releases");
    const callsAfterFirstMount = (global.fetch as jest.Mock).mock.calls.filter(([url]) =>
      String(url).includes('/api/chat/suggestions')
    );
    expect(callsAfterFirstMount).toHaveLength(1);

    unmount();

    // Remount within 30m TTL should render immediately from client cache with zero extra fetch
    render(
      <ChatInterface
        sessionId="new"
        platforms={['INSTAGRAM']}
        connectedPlatforms={['INSTAGRAM']}
        sessions={[]}
      />
    );

    expect(screen.getByText("Scan today's top AI model releases")).toBeInTheDocument();
    const callsAfterSecondMount = (global.fetch as jest.Mock).mock.calls.filter(([url]) =>
      String(url).includes('/api/chat/suggestions')
    );
    expect(callsAfterSecondMount).toHaveLength(1);

    // Shuffle bypasses cache and requests with ?exclude=
    fireEvent.click(screen.getByRole('button', { name: /shuffle suggestions/i }));
    const callsAfterShuffle = (global.fetch as jest.Mock).mock.calls.filter(([url]) =>
      String(url).includes('/api/chat/suggestions?exclude=')
    );
    expect(callsAfterShuffle).toHaveLength(1);
  });

  it('renders persisted error notice from chat history and retries with the saved user prompt', async () => {
    const { fireEvent, waitFor } = require('@testing-library/react');
    const { TextEncoder, TextDecoder } = require('util');
    Object.assign(global, { TextEncoder, TextDecoder });
    const encoder = new TextEncoder();

    global.fetch = jest.fn().mockImplementation((url: string) => {
      if (typeof url === 'string' && url.includes('/api/chat/history?sessionId=sess-err-1')) {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              messages: [
                {
                  id: 'm1',
                  role: 'user',
                  content: 'Retryable AI news prompt',
                  createdAt: new Date().toISOString(),
                },
                {
                  id: 'm2',
                  role: 'assistant',
                  content: 'Failed to generate stream completion: Add usage credits',
                  metadata: {
                    error: true,
                    errorMessage: 'Failed to generate stream completion: Add usage credits',
                  },
                  createdAt: new Date().toISOString(),
                },
              ],
              usedIdeas: [],
            }),
        });
      }
      if (typeof url === 'string' && url === '/api/chat') {
        const stream = {
          getReader: () => {
            let sent = false;
            return {
              read: async () => {
                if (!sent) {
                  sent = true;
                  return {
                    done: false,
                    value: encoder.encode(
                      'data: {"type":"text","delta":"Recovered response"}\n\ndata: {"type":"done","done":true,"sessionId":"sess-err-1"}\n\n'
                    ),
                  };
                }
                return { done: true, value: undefined };
              },
            };
          },
        };
        return Promise.resolve({ ok: true, body: stream });
      }
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ suggestions: [] }),
      });
    }) as jest.Mock;

    render(
      <ChatInterface
        sessionId="sess-err-1"
        platforms={['INSTAGRAM']}
        connectedPlatforms={['INSTAGRAM']}
        sessions={[]}
      />
    );

    expect(await screen.findByText('AI Provider Notice')).toBeInTheDocument();
    expect(
      screen.getByText('Failed to generate stream completion: Add usage credits')
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /retry/i }));

    await waitFor(() => {
      const chatCalls = (global.fetch as jest.Mock).mock.calls.filter(
        ([callUrl]) => callUrl === '/api/chat'
      );
      expect(chatCalls.length).toBe(1);
      const sentBody = JSON.parse(chatCalls[0][1].body);
      expect(sentBody.message).toBe('Retryable AI news prompt');
      expect(sentBody.isRetry).toBe(true);
      expect(screen.getByText('Recovered response')).toBeInTheDocument();
      expect(screen.getAllByText('Retryable AI news prompt')).toHaveLength(1);
    });
  });

  it('displays real format badges (Carousel, Single Image, Reel) and lets users switch format before drafting', async () => {
    const { fireEvent, waitFor } = require('@testing-library/react');
    const mixedIdeas = [
      {
        id: 'idea-carousel',
        title: 'Architecture Breakdown Carousel',
        description: 'Carousel post',
        hook: 'How it scales',
        angle: 'Deep dive',
        keyPoints: ['Point 1', 'Point 2', 'Point 3', 'Point 4'],
        suggestedFormat: 'carousel' as const,
        hashtags: ['#arch'],
        platform: 'INSTAGRAM' as const,
      },
      {
        id: 'idea-single',
        title: 'Quick Benchmark Graphic',
        description: 'Single graphic post',
        hook: 'Latency vs Throughput',
        angle: 'Benchmark',
        keyPoints: ['Point 1', 'Point 2'],
        suggestedFormat: 'single-image' as const,
        hashtags: ['#bench'],
        platform: 'INSTAGRAM' as const,
      },
      {
        id: 'idea-reel',
        title: 'Fast Demo Video Reel',
        description: 'Reel video post',
        hook: 'Watch it run in 30s',
        angle: 'Demo',
        keyPoints: ['Point 1', 'Point 2'],
        suggestedFormat: 'video' as const,
        hashtags: ['#demo'],
        platform: 'INSTAGRAM' as const,
      },
    ];

    render(
      <ChatInterface
        sessionId="new"
        platforms={['INSTAGRAM']}
        connectedPlatforms={['INSTAGRAM']}
        sessions={[]}
        injectedIdeas={mixedIdeas}
      />
    );

    // Real badges & metadata instead of hardcoded "N slides"
    expect(screen.getByText('4 slides')).toBeInTheDocument();
    expect(screen.getByText('1 image')).toBeInTheDocument();
    expect(screen.getByText('Short video')).toBeInTheDocument();

    // Switch the Reel idea to Carousel without changing checkbox selection
    const reelCardCheckbox = screen.getByRole('checkbox', { name: /fast demo video reel/i });
    expect(reelCardCheckbox).toHaveAttribute('aria-checked', 'true');

    const formatGroup = screen.getByRole('group', { name: /format for fast demo video reel/i });
    const carouselBtn = Array.from(formatGroup.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Carousel'
    )!;
    fireEvent.click(carouselBtn);

    // Selection count stays 3, format switches from Reel -> Carousel
    expect(reelCardCheckbox).toHaveAttribute('aria-checked', 'true');
    expect(screen.queryByText('Short video')).not.toBeInTheDocument();

    // Drafting sends overridden suggestedFormat = 'carousel'
    fireEvent.click(screen.getByRole('button', { name: /draft 3 selected/i }));
    await waitFor(() => {
      const draftCalls = (global.fetch as jest.Mock).mock.calls.filter(
        ([callUrl]) => callUrl === '/api/drafts'
      );
      expect(draftCalls.length).toBe(1);
      const payload = JSON.parse(draftCalls[0][1].body);
      const draftedReelIdea = payload.ideas.find((i: any) => i.id === 'idea-reel');
      expect(draftedReelIdea.suggestedFormat).toBe('carousel');
    });
  });

  it('shows platform-native format switchers (LinkedIn Text/Image/Carousel and Pinterest Pin badge)', () => {
    const platformIdeas = [
      {
        id: 'idea-li',
        title: 'Engineering Tradeoffs Note',
        description: 'LinkedIn text post',
        hook: 'Why we reverted microservices',
        angle: 'Lessons learned',
        keyPoints: ['Latency', 'Ops cost'],
        suggestedFormat: 'text' as const,
        hashtags: ['#engineering'],
        platform: 'LINKEDIN' as const,
      },
      {
        id: 'idea-pin',
        title: 'Caching Cheat Sheet Pin',
        description: 'Vertical pin guide',
        hook: 'Save this Redis guide',
        angle: 'Reference chart',
        keyPoints: ['TTL', 'LRU'],
        suggestedFormat: 'pin' as const,
        hashtags: ['#redis'],
        platform: 'PINTEREST' as const,
      },
    ];

    render(
      <ChatInterface
        sessionId="new"
        platforms={['LINKEDIN']}
        connectedPlatforms={['LINKEDIN', 'PINTEREST']}
        sessions={[]}
        injectedIdeas={platformIdeas}
      />
    );

    // LinkedIn offers Text Post, Image (16:9), Carousel (no Reel)
    const liGroup = screen.getByRole('group', { name: /format for engineering tradeoffs note/i });
    const liButtons = Array.from(liGroup.querySelectorAll('button')).map((b) => b.textContent?.trim());
    expect(liButtons).toEqual(['Text Post', 'Image (16:9)', 'Carousel']);
    expect(screen.getByText('Copy only')).toBeInTheDocument();

    // Pinterest renders Pin (2:3) badge without a multi-format toggle
    expect(screen.getByText('Pin (2:3)')).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: /format for caching cheat sheet pin/i })).not.toBeInTheDocument();
  });
});

