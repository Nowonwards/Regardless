/** @jest-environment jsdom */
import React from 'react';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom';

const mockPush = jest.fn();

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
}));

jest.mock('@clerk/nextjs', () => ({
  SignInButton: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  SignUpButton: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  Show: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  UserButton: () => <div data-testid="user-button" />,
}));

jest.mock('@/components/command-palette/use-command-palette', () => ({
  useCommandPalette: () => ({
    open: jest.fn(),
    setTriggerRef: jest.fn(),
  }),
}));

import { Header } from '@/components/layout/Header';

const makeNotifications = () =>
  Array.from({ length: 12 }, (_, idx) => {
    const isFailure = idx % 3 === 2;
    return {
      id: `notif-${idx + 1}`,
      title: isFailure
        ? `Publishing Failed #${idx + 1}`
        : `Post Published Live #${idx + 1}`,
      message: isFailure
        ? `Failed to publish "Meet Gemini 4 Neon" to INSTAGRAM: Invalid request data provided - Input should be 'REELS', 'CAROUSEL' or 'STORIES' on parameter media_type (${idx + 1}).`
        : `"Wayona 65W 2M USB-C to USB-C Fast Charging Cable (6FT)" has been published to PINTEREST (${idx + 1}).`,
      type: isFailure ? 'POST_FAILED' : 'POST_PUBLISHED',
      platform: isFailure ? 'INSTAGRAM' : 'PINTEREST',
      postId: `post-${idx + 1}`,
      read: idx >= 4,
      createdAt: new Date(Date.now() - (idx + 1) * 60_000).toISOString(),
    };
  });

describe('Header notifications popover', () => {
  const originalFetch = global.fetch;

  beforeAll(() => {
    if (typeof global.ResizeObserver === 'undefined') {
      global.ResizeObserver = class {
        observe() {}
        unobserve() {}
        disconnect() {}
      } as typeof ResizeObserver;
    }
  });

  beforeEach(() => {
    jest.clearAllMocks();
    const notifications = makeNotifications();
    global.fetch = jest.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (url === '/api/notifications' && (!init || !init.method || init.method === 'GET')) {
        return Promise.resolve({
          ok: true,
          json: async () => ({
            notifications,
            unreadCount: notifications.filter((n) => !n.read).length,
          }),
        });
      }
      if (url === '/api/notifications' && init?.method === 'PATCH') {
        return Promise.resolve({
          ok: true,
          json: async () => ({ success: true }),
        });
      }
      return Promise.resolve({ ok: true, json: async () => ({}) });
    }) as jest.Mock;
  });

  afterAll(() => {
    global.fetch = originalFetch;
  });

  it('uses a native vertically scrollable container without Radix ScrollArea clipping', async () => {
    render(<Header onMenuClick={jest.fn()} sidebarCollapsed={false} />);

    const trigger = screen.getByRole('button', { name: 'View notifications' });
    await waitFor(() => {
      expect(trigger).toHaveTextContent('4');
    });

    fireEvent.click(trigger);

    const scrollContainer = await screen.findByTestId('notifications-scroll-container');
    expect(scrollContainer).toHaveClass(
      'flex-1',
      'min-h-0',
      'max-h-[380px]',
      'overflow-y-auto',
      'overflow-x-hidden',
      'overscroll-contain'
    );
    expect(scrollContainer.closest('[data-radix-scroll-area-viewport]')).toBeNull();
    expect(
      scrollContainer.querySelector('[data-radix-scroll-area-viewport]')
    ).toBeNull();

    for (let i = 1; i <= 12; i += 1) {
      expect(
        within(scrollContainer).getByText(new RegExp(`#${i}$`))
      ).toBeInTheDocument();
    }

    const longErrorMessage = within(scrollContainer).getByText(
      /Failed to publish "Meet Gemini 4 Neon" to INSTAGRAM:.*\(3\)\./
    );
    expect(longErrorMessage).toHaveClass('break-words');

    const timestamp = within(scrollContainer).getByText('1m ago');
    expect(timestamp).toHaveClass('shrink-0', 'whitespace-nowrap');
  });

  it('marks all notifications as read via PATCH /api/notifications', async () => {
    render(<Header onMenuClick={jest.fn()} sidebarCollapsed={false} />);

    const trigger = screen.getByRole('button', { name: 'View notifications' });
    await waitFor(() => {
      expect(trigger).toHaveTextContent('4');
    });

    fireEvent.click(trigger);

    const markAllButton = await screen.findByRole('button', { name: /mark all read/i });
    fireEvent.click(markAllButton);

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(
        '/api/notifications',
        expect.objectContaining({
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ markAll: true }),
        })
      );
    });
  });
});
