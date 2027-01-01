import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { ThinkingBlock } from '@/components/chat/ThinkingBlock';

describe('ThinkingBlock Component', () => {
  it('returns null when there are no steps or thinking and not streaming', () => {
    const { container } = render(
      <ThinkingBlock
        isStreaming={false}
        isDone={false}
        steps={[]}
        thinking=""
      />
    );
    expect(container.firstChild).toBeNull();
  });

  it('renders Thinking header, running steps, and elapsed timer while streaming', () => {
    render(
      <ThinkingBlock
        isStreaming={true}
        isDone={false}
        steps={[
          {
            id: 'search',
            label: 'Searching live tech news',
            status: 'running',
            detail: 'Query: "AI models"',
          },
        ]}
        thinking="Considering latest benchmark releases..."
      />
    );

    // Header label
    expect(screen.getByText('Thinking')).toBeInTheDocument();

    // Step label & detail
    expect(screen.getByText('Searching live tech news')).toBeInTheDocument();
    expect(screen.getByText('Query: "AI models"')).toBeInTheDocument();

    // Reasoning text
    expect(
      screen.getByText('Considering latest benchmark releases...')
    ).toBeInTheDocument();

    // Accessible region
    const region = screen.getByRole('region', {
      name: /model thinking and execution steps/i,
    });
    expect(region).toBeInTheDocument();
  });

  it('collapses to "Thought for Ns" when isDone is true, and re-expands on click', () => {
    const { rerender } = render(
      <ThinkingBlock
        isStreaming={true}
        isDone={false}
        steps={[
          {
            id: 'draft',
            label: 'Writing post draft',
            status: 'running',
          },
        ]}
        thinking="Drafting content..."
      />
    );

    expect(screen.getByText('Thinking')).toBeInTheDocument();

    // Complete stream
    rerender(
      <ThinkingBlock
        isStreaming={false}
        isDone={true}
        thinkingMs={12000}
        steps={[
          {
            id: 'draft',
            label: 'Writing post draft',
            status: 'done',
          },
        ]}
        thinking="Drafting content..."
      />
    );

    // Collapsed header
    expect(screen.getByText('Thought for 12s')).toBeInTheDocument();
    // In collapsed state, details are hidden
    expect(screen.queryByText('Drafting content...')).not.toBeInTheDocument();

    // Click header button to re-expand
    const headerBtn = screen.getByRole('button', { name: /thought for 12s/i });
    fireEvent.click(headerBtn);

    // Re-expanded
    expect(screen.getByText('Drafting content...')).toBeInTheDocument();
    expect(screen.getByText('Writing post draft')).toBeInTheDocument();
  });

  it('renders step status icons for running, done, and error states', () => {
    render(
      <ThinkingBlock
        isStreaming={true}
        isDone={false}
        steps={[
          { id: '1', label: 'Step Running', status: 'running' },
          { id: '2', label: 'Step Done', status: 'done' },
          { id: '3', label: 'Step Failed', status: 'error', detail: 'Timeout' },
        ]}
        thinking=""
      />
    );

    expect(screen.getByLabelText('Running')).toBeInTheDocument();
    expect(screen.getByLabelText('Completed')).toBeInTheDocument();
    expect(screen.getByLabelText('Failed')).toBeInTheDocument();
  });
});
