import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { PaginationBar } from '@/components/ui/pagination-bar';

describe('PaginationBar Component', () => {
  it('renders counts and triggers page navigation callbacks', () => {
    const onPageChange = jest.fn();

    render(
      <PaginationBar
        page={2}
        totalPages={4}
        total={35}
        limit={10}
        onPageChange={onPageChange}
        itemLabel="posts"
      />
    );

    expect(screen.getByTestId('pagination-bar')).toBeInTheDocument();
    expect(screen.getByText(/11–20/)).toBeInTheDocument();
    expect(screen.getByText('35')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
    expect(onPageChange).toHaveBeenCalledWith(3);

    fireEvent.click(screen.getByRole('button', { name: 'Previous page' }));
    expect(onPageChange).toHaveBeenCalledWith(1);

    fireEvent.click(screen.getByRole('button', { name: '4' }));
    expect(onPageChange).toHaveBeenCalledWith(4);
  });
});
