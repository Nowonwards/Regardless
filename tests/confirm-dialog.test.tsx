import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';

describe('ConfirmDialog', () => {
  it('renders title, description, and triggers onConfirm and cancel handlers', () => {
    // Arrange
    const onConfirm = jest.fn();
    const onOpenChange = jest.fn();

    render(
      <ConfirmDialog
        open
        onOpenChange={onOpenChange}
        title="Delete draft?"
        description="This action cannot be undone."
        confirmLabel="Delete draft"
        variant="destructive"
        onConfirm={onConfirm}
      />
    );

    // Assert content
    expect(screen.getByText('Delete draft?')).toBeInTheDocument();
    expect(screen.getByText('This action cannot be undone.')).toBeInTheDocument();

    // Act
    fireEvent.click(screen.getByRole('button', { name: 'Delete draft' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('disables buttons while loading', () => {
    // Arrange & Act
    render(
      <ConfirmDialog
        open
        onOpenChange={jest.fn()}
        title="Disconnect Instagram?"
        description="You can reconnect later."
        confirmLabel="Disconnect"
        isLoading
        onConfirm={jest.fn()}
      />
    );

    // Assert
    expect(screen.getByRole('button', { name: 'Disconnect' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
  });
});
