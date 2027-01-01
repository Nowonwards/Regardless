/** @jest-environment jsdom */
import React from 'react';
import { render, screen, fireEvent, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import type { AnalyticsSummary, PostWithRelations } from '@/types';

jest.mock('next/navigation', () => ({
  usePathname: () => '/history',
}));

jest.mock('next/link', () => {
  return function MockLink({ href, children, ...rest }: any) {
    return (
      <a href={href} {...rest}>
        {children}
      </a>
    );
  };
});

jest.mock('next/image', () => {
  return function MockImage({ src, alt, unoptimized: _u, fill: _f, sizes: _s, ...rest }: any) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt={alt} {...rest} />;
  };
});

const mockSetTheme = jest.fn();
jest.mock('@/components/theme-provider', () => ({
  useTheme: () => ({ isDark: false, setTheme: mockSetTheme }),
}));

import { Sidebar } from '@/components/layout/Sidebar';
import { HistoryView } from '@/components/history/HistoryView';

const mockSummary: AnalyticsSummary = {
  totalPublished: 3,
  trackedPosts: 2,
  totals: {
    views: 63,
    impressions: 63,
    reach: 50,
    likes: 10,
    comments: 2,
    shares: 1,
    saves: 4,
    clicks: 3,
    outboundClicks: 0,
  },
  byPlatform: {
    INSTAGRAM: {
      platform: 'INSTAGRAM',
      publishedCount: 2,
      trackedCount: 2,
      views: 63,
      likes: 10,
      comments: 2,
      shares: 1,
      saves: 4,
      clicks: 0,
      outboundClicks: 0,
    },
    LINKEDIN: {
      platform: 'LINKEDIN',
      publishedCount: 1,
      trackedCount: 0,
      views: 0,
      likes: 0,
      comments: 0,
      shares: 0,
      saves: 0,
      clicks: 0,
      outboundClicks: 0,
    },
    PINTEREST: {
      platform: 'PINTEREST',
      publishedCount: 0,
      trackedCount: 0,
      views: 0,
      likes: 0,
      comments: 0,
      shares: 0,
      saves: 0,
      clicks: 0,
      outboundClicks: 0,
    },
  },
  lastSyncedAt: '2026-12-27T10:58:00.000Z',
};

const samplePosts: PostWithRelations[] = [
  {
    id: 'post-ig-carousel',
    userId: 'u1',
    ideaId: null,
    platform: 'INSTAGRAM',
    status: 'POSTED',
    title: 'The AI Existential Crisis',
    content: {
      format: 'carousel',
      caption: 'Wait... is my AI gaslighting me or looking out for me?',
      hashtags: ['#ai', 'tech'],
      altTexts: ['Slide 1', 'Slide 2'],
      slides: [
        {
          id: 's1',
          type: 'mixed',
          order: 1,
          headline: 'Slide one hook',
          imageUrl: 'https://example.com/slide1.jpg',
        },
        {
          id: 's2',
          type: 'mixed',
          order: 2,
          headline: 'Slide two insight',
          imageUrl: 'https://example.com/slide2.jpg',
        },
      ],
      analytics: {
        views: 42,
        impressions: 42,
        reach: 35,
        likes: 8,
        comments: 2,
        shares: 1,
        saves: 4,
        clicks: null,
        outboundClicks: null,
        engagementRate: 35.7,
        platformPostId: 'ig-1',
        platformUrl: 'https://instagram.com/p/ig-1/',
        fetchedAt: '2026-12-27T10:58:00.000Z',
        source: 'live',
      },
    },
    scheduledAt: null,
    publishedAt: new Date('2026-09-02T10:00:00.000Z'),
    errorMessage: null,
    currentVersion: 1,
    createdAt: new Date('2026-09-02T09:00:00.000Z'),
    updatedAt: new Date('2026-09-02T10:00:00.000Z'),
    versions: [],
    publishAttempts: [],
  },
  {
    id: 'post-li-text',
    userId: 'u1',
    ideaId: null,
    platform: 'LINKEDIN',
    status: 'FAILED',
    title: 'Engineering Tradeoffs',
    content: {
      format: 'text',
      caption: 'Shipping simple systems beats clever ones.',
      hashtags: ['#engineering'],
      altTexts: [],
      slides: [],
    },
    scheduledAt: null,
    publishedAt: new Date('2026-10-20T10:00:00.000Z'),
    errorMessage: 'Auth expired',
    currentVersion: 1,
    createdAt: new Date('2026-10-20T09:00:00.000Z'),
    updatedAt: new Date('2026-10-20T10:00:00.000Z'),
    versions: [],
    publishAttempts: [],
  },
  {
    id: 'post-pin-single',
    userId: 'u1',
    ideaId: null,
    platform: 'PINTEREST',
    status: 'POSTED',
    title: 'Minimalist Desk Setup',
    content: {
      format: 'single-image',
      caption: 'Clean monitor riser upgrade.',
      hashtags: ['desksetup'],
      altTexts: ['Desk'],
      slides: [
        {
          id: 'p1',
          type: 'image',
          order: 1,
          imageUrl: 'https://example.com/desk.jpg',
        },
      ],
    },
    scheduledAt: null,
    publishedAt: new Date('2026-10-25T10:00:00.000Z'),
    errorMessage: null,
    currentVersion: 1,
    createdAt: new Date('2026-10-25T09:00:00.000Z'),
    updatedAt: new Date('2026-10-25T10:00:00.000Z'),
    versions: [],
    publishAttempts: [],
  },
];

describe('Sidebar collapse control placement', () => {
  it('places the desktop collapse button above Appearance and not in the header when expanded', () => {
    const onToggleCollapse = jest.fn();
    const { container } = render(
      <Sidebar collapsed={false} onToggleCollapse={onToggleCollapse} />
    );

    const collapseBtn = screen.getByRole('button', { name: 'Collapse sidebar' });
    const appearanceLabel = screen.getByText('Appearance');
    const nav = container.querySelector('nav');
    expect(nav).not.toBeNull();

    // Collapse button comes after nav and before Appearance label in DOM order
    expect(nav!.compareDocumentPosition(collapseBtn) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(
      collapseBtn.compareDocumentPosition(appearanceLabel) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();

    fireEvent.click(collapseBtn);
    expect(onToggleCollapse).toHaveBeenCalledTimes(1);
  });

  it('places the desktop expand button directly above the compact theme toggle when collapsed', () => {
    const onToggleCollapse = jest.fn();
    render(<Sidebar collapsed={true} onToggleCollapse={onToggleCollapse} />);

    const expandBtn = screen.getByRole('button', { name: 'Expand sidebar' });
    const themeBtn = screen.getByRole('button', { name: 'Toggle theme' });

    expect(expandBtn.compareDocumentPosition(themeBtn) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    fireEvent.click(expandBtn);
    expect(onToggleCollapse).toHaveBeenCalledTimes(1);
  });
});

describe('HistoryView polished layout and modal', () => {
  it('renders KPI ledger, clean slide labels, hides repetitive POSTED badge, and switches to Grid view', () => {
    render(
      <HistoryView
        posts={samplePosts}
        isLoading={false}
        onRetryPublish={jest.fn()}
        analyticsSummary={mockSummary}
        onSyncAllAnalytics={jest.fn()}
        onSyncPostAnalytics={jest.fn()}
      />
    );

    expect(screen.getByText('2/3 tracked')).toBeInTheDocument();
    expect(screen.getByText('63')).toBeInTheDocument();
    expect(screen.getByText('· 2 slides')).toBeInTheDocument();
    expect(screen.getByText('· Text post')).toBeInTheDocument();
    expect(screen.getByText('· 1 slide')).toBeInTheDocument();
    expect(screen.queryByText('POSTED')).not.toBeInTheDocument();
    expect(screen.getByText('FAILED')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Grid view' }));
    expect(screen.getByRole('button', { name: 'Grid view' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('The AI Existential Crisis')).toBeInTheDocument();
  });

  it('opens 2-column modal with Instagram-specific metrics, below-frame slide controls, and refresh action', () => {
    const onSyncPostAnalytics = jest.fn();
    render(
      <HistoryView
        posts={samplePosts}
        isLoading={false}
        onRetryPublish={jest.fn()}
        analyticsSummary={mockSummary}
        onSyncPostAnalytics={onSyncPostAnalytics}
      />
    );

    fireEvent.click(screen.getByText('The AI Existential Crisis'));
    const dialog = screen.getByRole('dialog', { name: 'The AI Existential Crisis' });
    const scoped = within(dialog);

    // Instagram-specific metric tiles (no irrelevant Outbound or Pin Clicks tiles)
    expect(scoped.getByText('Saves')).toBeInTheDocument();
    expect(scoped.getByText('Shares')).toBeInTheDocument();
    expect(scoped.getByText('35.7%')).toBeInTheDocument();
    expect(scoped.queryByText('Outbound')).not.toBeInTheDocument();
    expect(scoped.queryByText('Pin Clicks')).not.toBeInTheDocument();

    // Slide counter & controls advance slide cleanly
    expect(scoped.getByText('1 / 2')).toBeInTheDocument();
    fireEvent.click(scoped.getByRole('button', { name: 'Next slide' }));
    expect(scoped.getByText('2 / 2')).toBeInTheDocument();

    // Refresh triggers callback
    fireEvent.click(scoped.getByRole('button', { name: 'Refresh' }));
    expect(onSyncPostAnalytics).toHaveBeenCalledWith('post-ig-carousel');
  });
});
