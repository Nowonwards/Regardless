import React from 'react';
import { render, screen } from '@testing-library/react';
import { ChatInterface } from '@/components/chat/ChatInterface';

jest.mock('next/navigation', () => ({
  useRouter: () => ({
    push: jest.fn(),
    replace: jest.fn(),
  }),
}));

describe('ChatInterface Component', () => {
  beforeEach(() => {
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
});

