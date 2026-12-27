import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { DraftsList } from '@/components/drafts/DraftsList';
import { PostWithRelations } from '@/types';

jest.mock('@/components/drafts/DraftPreview', () => ({
  DraftPreview: ({ post }: { post: { title: string } }) => (
    <div data-testid="draft-preview">{post.title}</div>
  ),
}));

const MOCK_POSTS: PostWithRelations[] = [
  {
    id: 'post-1',
    userId: 'user-1',
    ideaId: null,
    platform: 'INSTAGRAM',
    status: 'FAILED',
    title: 'Meet Gemini 4 Neon',
    currentVersion: 2,
    scheduledAt: new Date(2026, 10, 24, 10, 0, 0),
    publishedAt: null,
    errorMessage: null,
    createdAt: new Date(2026, 10, 23, 9, 0, 0),
    updatedAt: new Date(2026, 10, 23, 9, 0, 0),
    content: {
      caption: 'Better, cheaper, faster: Is Gemini 4 Neon the new default?',
      hashtags: ['#ai'],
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
  },
];

describe('DraftsList cards', () => {
  it('falls back to a typographic card when a thumbnail image fails to load', () => {
    // Arrange
    render(
      <DraftsList
        posts={MOCK_POSTS}
        onRevise={jest.fn()}
        onApprove={jest.fn()}
        onSchedule={jest.fn()}
      />
    );

    // Act: simulate broken image URL
    const img = screen.getByRole('img', { name: 'Meet Gemini 4 Neon' });
    fireEvent.error(img);

    // Assert: img removed and typographic fallback visible
    expect(screen.queryByRole('img', { name: 'Meet Gemini 4 Neon' })).not.toBeInTheDocument();
    expect(screen.getAllByText('Meet Gemini 4 Neon').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('v2')).toBeInTheDocument();
    expect(screen.getByText('Inspect')).toBeInTheDocument();
  });

  it('supports keyboard Enter to open a draft card and switches between Grid and List views', () => {
    // Arrange
    render(
      <DraftsList
        posts={MOCK_POSTS}
        onRevise={jest.fn()}
        onApprove={jest.fn()}
        onSchedule={jest.fn()}
      />
    );

    // Switch to list view and verify row renders
    fireEvent.click(screen.getByRole('button', { name: 'List view' }));
    const card = screen.getByRole('button', { name: /Meet Gemini 4 Neon/i });

    // Act: press Enter to open preview
    fireEvent.keyDown(card, { key: 'Enter' });

    // Assert
    expect(screen.getByTestId('draft-preview')).toHaveTextContent('Meet Gemini 4 Neon');
  });
});
