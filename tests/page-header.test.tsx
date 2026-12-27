import React from 'react';
import { render, screen } from '@testing-library/react';
import { PageHeader } from '@/components/layout/PageHeader';

describe('PageHeader', () => {
  it('renders the title, description, badge, and actions', () => {
    // Arrange & Act
    render(
      <PageHeader
        title="Drafts"
        description="Review, revise, and approve your post drafts"
        badge={<span>3 active</span>}
        actions={<button type="button">New Draft</button>}
      />
    );

    // Assert
    expect(screen.getByRole('heading', { level: 1, name: 'Drafts' })).toBeInTheDocument();
    expect(screen.getByText('Review, revise, and approve your post drafts')).toBeInTheDocument();
    expect(screen.getByText('3 active')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'New Draft' })).toBeInTheDocument();
  });

  it('omits optional description, badge, and actions when not provided', () => {
    // Arrange & Act
    render(<PageHeader title="Overview" />);

    // Assert
    expect(screen.getByRole('heading', { level: 1, name: 'Overview' })).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
