import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { DraftsList } from '@/components/drafts/DraftsList';
import { PostWithRelations } from '@/types';

jest.mock('@/components/drafts/DraftPreview', () => ({
  DraftPreview: ({ post }: { post: { title: string } }) => (
    <div data-testid="draft-preview">{post.title}</div>
  ),
}));

const MOCK_FAILED_POST: PostWithRelations = {
  id: 'post-1',
  userId: 'user-1',
  ideaId: null,
  platform: 'INSTAGRAM',
  status: 'FAILED',
  title: 'Meet Gemini 4 Neon',
  currentVersion: 2,
  scheduledAt: new Date(2026, 10, 24, 10, 0, 0),
  publishedAt: null,
  errorMessage: 'Token expired on Instagram',
  createdAt: new Date(2026, 10, 23, 9, 0, 0),
  updatedAt: new Date(2026, 10, 23, 9, 0, 0),
  content: {
    caption: 'Better, cheaper, faster: Is Gemini 4 Neon the new default?',
    hashtags: ['#ai', 'gemini', '#llm'],
    format: 'single-image',
    altTexts: [],
    slides: [
      {
        id: 's-1',
        order: 0,
        type: 'mixed',
        headline: 'Meet Gemini 4 Neon',
        text: 'Summary slide',
        imageUrl: 'https://example.com/broken.png',
      },
    ],
  },
  versions: [],
  publishAttempts: [],
};

const MOCK_DRAFTED_POST: PostWithRelations = {
  ...MOCK_FAILED_POST,
  id: 'post-2',
  status: 'DRAFTED',
  title: 'NVIDIA New CEO',
  errorMessage: null,
  currentVersion: 1,
  content: {
    ...MOCK_FAILED_POST.content,
    format: 'carousel',
    hashtags: ['#nvidia'],
    slides: [
      { id: 's-1', order: 0, type: 'mixed', headline: 'Slide 1', imageUrl: 'https://example.com/1.png' },
      { id: 's-2', order: 1, type: 'mixed', headline: 'Slide 2', imageUrl: 'https://example.com/2.png' },
    ],
  },
};

describe('DraftsList cards', () => {
  it('falls back to a typographic card, renders hashtags, and shows inline error callout', () => {
    // Arrange
    render(
      <DraftsList
        posts={[MOCK_FAILED_POST]}
        onRevise={jest.fn()}
        onApprove={jest.fn()}
        onSchedule={jest.fn()}
      />
    );

    // Act: simulate broken image URL
    const img = screen.getByRole('img', { name: 'Meet Gemini 4 Neon' });
    fireEvent.error(img);

    // Assert
    expect(screen.queryByRole('img', { name: 'Meet Gemini 4 Neon' })).not.toBeInTheDocument();
    expect(screen.getAllByText('Meet Gemini 4 Neon').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('v2')).toBeInTheDocument();
    expect(screen.getByText('#ai')).toBeInTheDocument();
    expect(screen.getByText('#gemini')).toBeInTheDocument();
    expect(screen.getByText('+1')).toBeInTheDocument();
    expect(screen.getByText('Token expired on Instagram')).toBeInTheDocument();
    expect(screen.getByText('Inspect')).toBeInTheDocument();
  });

  it('triggers quick Approve and Delete actions without opening DraftPreview', () => {
    // Arrange
    const onApprove = jest.fn();
    const onDelete = jest.fn();

    render(
      <DraftsList
        posts={[MOCK_DRAFTED_POST]}
        onRevise={jest.fn()}
        onApprove={onApprove}
        onSchedule={jest.fn()}
        onDelete={onDelete}
      />
    );

    // Act
    fireEvent.click(screen.getByRole('button', { name: 'Approve NVIDIA New CEO' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete NVIDIA New CEO' }));

    // Assert
    expect(onApprove).toHaveBeenCalledWith('post-2');
    expect(onDelete).toHaveBeenCalledWith('post-2');
    expect(screen.queryByTestId('draft-preview')).not.toBeInTheDocument();
  });

  it('supports opening a card from the title button in List view', () => {
    // Arrange
    render(
      <DraftsList
        posts={[MOCK_FAILED_POST]}
        onRevise={jest.fn()}
        onApprove={jest.fn()}
        onSchedule={jest.fn()}
      />
    );

    // Switch to list view
    fireEvent.click(screen.getByRole('button', { name: 'List view' }));

    // Act
    fireEvent.click(screen.getByRole('button', { name: 'Meet Gemini 4 Neon' }));

    // Assert
    expect(screen.getByTestId('draft-preview')).toHaveTextContent('Meet Gemini 4 Neon');
  });
});
