'use client';

import { useState, useEffect } from 'react';
import {
  Calendar,
  Instagram,
  Linkedin,
  RefreshCw,
  Copy,
  Check,
  Eye,
  Filter,
  X,
  ExternalLink,
  ChevronLeft,
  ChevronRight,
  Image as ImageIcon,
  Heart,
  MessageCircle,
  Bookmark,
  Share2,
  MousePointerClick,
  BarChart3,
  Loader2,
} from 'lucide-react';
import Image from 'next/image';
import { format } from 'date-fns';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { PaginationBar, PaginationMetadata } from '@/components/ui/pagination-bar';
import { cn } from '@/lib/utils';
import { AnalyticsSummary, Platform, PostWithRelations, PostStatus } from '@/types';

function formatMetricCount(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return String(Math.round(value));
}

function getPostExternalUrl(post: PostWithRelations): string | null {
  if (post.content?.analytics?.platformUrl) return post.content.analytics.platformUrl;
  const successAttempt = post.publishAttempts?.find(
    (a) => a.status === 'success' && a.response && typeof a.response === 'object'
  );
  const resp = successAttempt?.response as Record<string, unknown> | undefined;
  const rawUrl = resp?.url ?? resp?.permalink ?? resp?.pin_url ?? resp?.post_url;
  return typeof rawUrl === 'string' && rawUrl.trim() ? rawUrl.trim() : null;
}

function hasAnyAnalyticsValue(post: PostWithRelations): boolean {
  const a = post.content?.analytics;
  if (!a) return false;
  return (
    a.views !== null ||
    a.impressions !== null ||
    a.likes !== null ||
    a.comments !== null ||
    a.saves !== null ||
    a.shares !== null ||
    a.clicks !== null ||
    a.outboundClicks !== null
  );
}

const PLATFORM_ICONS: Record<Platform, React.ReactNode> = {
  INSTAGRAM: <Instagram className="h-3.5 w-3.5" />,
  PINTEREST: <span className="inline-flex items-center justify-center w-3.5 h-3.5 border border-current font-mono font-bold text-[9px] leading-none">P</span>,
  LINKEDIN: <Linkedin className="h-3.5 w-3.5" />,
};

const PLATFORM_COLORS: Record<Platform, { badge: string; border: string }> = {
  INSTAGRAM: { badge: 'badge-instagram border', border: 'border-l-[4px] border-l-[#E1306C]' },
  PINTEREST: { badge: 'badge-pinterest border', border: 'border-l-[4px] border-l-[#E60023]' },
  LINKEDIN: { badge: 'badge-linkedin border', border: 'border-l-[4px] border-l-[#0A66C2]' },
};

const STATUS_COLORS: Record<PostStatus, string> = {
  IDEA: 'badge-idea',
  SELECTED: 'badge-selected',
  DRAFTED: 'badge-drafted',
  IN_REVISION: 'badge-in_revision',
  APPROVED: 'badge-approved',
  SCHEDULED: 'badge-scheduled',
  POSTED: 'badge-posted',
  FAILED: 'badge-failed',
};

interface HistoryViewProps {
  posts: PostWithRelations[];
  onPostClick?: (post: PostWithRelations) => void;
  onRetryPublish: (postId: string) => void;
  onLoadMore?: () => void;
  hasMore?: boolean;
  isLoading: boolean;
  pagination?: PaginationMetadata;
  onPageChange?: (page: number) => void;
  onPageSizeChange?: (limit: number) => void;
  searchQuery?: string;
  onSearchChange?: (query: string) => void;
  platformFilter?: Platform | 'all';
  onPlatformFilterChange?: (platform: Platform | 'all') => void;
  analyticsSummary?: AnalyticsSummary | null;
  isSyncingAnalytics?: boolean;
  syncingPostId?: string | null;
  onSyncAllAnalytics?: () => void;
  onSyncPostAnalytics?: (postId: string) => void;
}

export function HistoryView({
  posts,
  onRetryPublish,
  onLoadMore,
  hasMore,
  isLoading,
  pagination,
  onPageChange,
  onPageSizeChange,
  searchQuery: controlledSearch,
  onSearchChange,
  platformFilter: controlledPlatform,
  onPlatformFilterChange,
  analyticsSummary,
  isSyncingAnalytics = false,
  syncingPostId = null,
  onSyncAllAnalytics,
  onSyncPostAnalytics,
}: HistoryViewProps) {
  const [internalSearch, setInternalSearch] = useState('');
  const [internalPlatform, setInternalPlatform] = useState<Platform | 'all'>('all');
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');
  const [selectedPost, setSelectedPost] = useState<PostWithRelations | null>(null);
  const [activeSlide, setActiveSlide] = useState(0);
  const [copied, setCopied] = useState(false);

  const activePost = selectedPost
    ? posts.find((p) => p.id === selectedPost.id) ?? selectedPost
    : null;

  useEffect(() => {
    if (!selectedPost) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedPost(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedPost]);

  const searchQuery = controlledSearch !== undefined ? controlledSearch : internalSearch;
  const platformFilter =
    controlledPlatform !== undefined ? controlledPlatform : internalPlatform;
  const isServerPaginated = Boolean(pagination && onPageChange);

  const filteredPosts = isServerPaginated
    ? posts
    : posts.filter((post) => {
        const matchesSearch =
          post.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
          (post.content?.caption &&
            post.content.caption.toLowerCase().includes(searchQuery.toLowerCase()));
        const matchesPlatform = platformFilter === 'all' || post.platform === platformFilter;
        return matchesSearch && matchesPlatform;
      });

  const handleCopyCaption = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSearchInput = (value: string) => {
    if (onSearchChange) {
      onSearchChange(value);
    } else {
      setInternalSearch(value);
    }
  };

  const handlePlatformSelect = (value: Platform | 'all') => {
    if (onPlatformFilterChange) {
      onPlatformFilterChange(value);
    } else {
      setInternalPlatform(value);
    }
  };

  return (
    <div className="h-full flex flex-col space-y-4">
      {/* Search and Filters Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 border-2 border-border rounded-none bg-card">
        <div className="flex items-center gap-3">
          <h2 className="font-display text-xl font-bold">Published Posts</h2>
          <Badge variant="outline" className="text-xs font-mono border tabular-nums">
            {pagination ? pagination.total : posts.length} total
          </Badge>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Filter className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search published posts..."
              value={searchQuery}
              onChange={(e) => handleSearchInput(e.target.value)}
              className="pl-9 w-60 h-9 text-xs font-mono rounded-none border border-border"
            />
          </div>

          <Select
            value={platformFilter}
            onValueChange={(value) => handlePlatformSelect(value as Platform | 'all')}
          >
            <SelectTrigger
              aria-label="Filter by platform"
              className="w-[170px] h-9 border border-border bg-background text-xs"
            >
              <SelectValue placeholder="All Platforms" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Platforms</SelectItem>
              <SelectItem value="INSTAGRAM">Instagram</SelectItem>
              <SelectItem value="PINTEREST">Pinterest</SelectItem>
              <SelectItem value="LINKEDIN">LinkedIn</SelectItem>
            </SelectContent>
          </Select>

          <div className="flex items-center bg-surface border border-border rounded-none p-0.5">
            <Button
              variant={viewMode === 'grid' ? 'default' : 'ghost'}
              size="sm"
              aria-pressed={viewMode === 'grid'}
              className={cn(
                'h-8 px-2.5 rounded-none font-mono text-xs font-semibold',
                viewMode === 'grid' ? 'bg-primary text-primary-foreground border border-border' : 'text-muted-foreground'
              )}
              onClick={() => setViewMode('grid')}
              aria-label="Grid view"
            >
              Grid
            </Button>
            <Button
              variant={viewMode === 'list' ? 'default' : 'ghost'}
              size="sm"
              aria-pressed={viewMode === 'list'}
              className={cn(
                'h-8 px-2.5 rounded-none font-mono text-xs font-semibold',
                viewMode === 'list' ? 'bg-primary text-primary-foreground border border-border' : 'text-muted-foreground'
              )}
              onClick={() => setViewMode('list')}
              aria-label="List view"
            >
              List
            </Button>
          </div>
        </div>
      </div>

      {/* Performance Overview Strip */}
      {(posts.length > 0 || analyticsSummary) && (
        <div className="border-2 border-border bg-card p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-primary" />
              <span className="font-mono text-xs font-bold uppercase tracking-wider">
                Cross-Platform Performance
              </span>
              {analyticsSummary && (
                <Badge variant="outline" className="font-mono text-[10px] rounded-none tabular-nums">
                  {analyticsSummary.trackedPosts}/{analyticsSummary.totalPublished} tracked
                </Badge>
              )}
              {analyticsSummary?.lastSyncedAt && (
                <span className="hidden sm:inline font-mono text-[10px] text-muted-foreground">
                  Synced {format(new Date(analyticsSummary.lastSyncedAt), 'MMM d, HH:mm')}
                </span>
              )}
            </div>
            {onSyncAllAnalytics && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onSyncAllAnalytics}
                disabled={isSyncingAnalytics}
                className="h-8 gap-1.5 rounded-none border border-border font-mono text-xs font-bold"
              >
                {isSyncingAnalytics ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )}
                {isSyncingAnalytics ? 'Syncing...' : 'Sync Metrics'}
              </Button>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {[
              {
                label: 'Views',
                value: analyticsSummary?.totals.views ?? 0,
                icon: <Eye className="h-3.5 w-3.5 text-muted-foreground" />,
              },
              {
                label: 'Likes',
                value: analyticsSummary?.totals.likes ?? 0,
                icon: <Heart className="h-3.5 w-3.5 text-muted-foreground" />,
              },
              {
                label: 'Comments',
                value: analyticsSummary?.totals.comments ?? 0,
                icon: <MessageCircle className="h-3.5 w-3.5 text-muted-foreground" />,
              },
              {
                label: 'Saves & Shares',
                value:
                  (analyticsSummary?.totals.saves ?? 0) +
                  (analyticsSummary?.totals.shares ?? 0),
                icon: <Bookmark className="h-3.5 w-3.5 text-muted-foreground" />,
              },
              {
                label: 'Link Clicks',
                value:
                  (analyticsSummary?.totals.outboundClicks ?? 0) ||
                  (analyticsSummary?.totals.clicks ?? 0),
                icon: <MousePointerClick className="h-3.5 w-3.5 text-muted-foreground" />,
              },
            ].map((stat) => (
              <div
                key={stat.label}
                className="p-2.5 border border-border bg-surface/50 space-y-1"
              >
                <div className="flex items-center justify-between text-[10px] font-mono uppercase text-muted-foreground">
                  <span>{stat.label}</span>
                  {stat.icon}
                </div>
                <p className="font-display text-lg font-bold tabular-nums leading-none">
                  {formatMetricCount(stat.value)}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Posts Content */}
      <div className="flex-1 overflow-auto">
        {isLoading && filteredPosts.length === 0 ? (
          <div className="space-y-3 animate-pulse" aria-busy="true" aria-label="Loading published posts">
            {[1, 2, 3].map((idx) => (
              <div key={idx} className="h-20 border-2 border-border bg-card p-4 flex items-center justify-between gap-4">
                <div className="space-y-2 flex-1">
                  <div className="h-4 w-48 bg-muted" />
                  <div className="h-3 w-80 max-w-full bg-muted/70" />
                </div>
                <div className="h-6 w-20 bg-muted shrink-0" />
              </div>
            ))}
          </div>
        ) : filteredPosts.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center text-muted-foreground border-2 border-border rounded-none bg-card">
            <Calendar className="h-10 w-10 mb-3 text-muted-foreground" />
            <h3 className="font-display text-lg font-bold mb-1 text-foreground">No published posts found</h3>
            <p className="text-xs font-mono max-w-sm">
              {searchQuery || platformFilter !== 'all'
                ? 'Try adjusting your search filters'
                : 'Posts you publish to Instagram, LinkedIn, or Pinterest will appear here.'}
            </p>
          </div>
        ) : viewMode === 'grid' ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredPosts.map((post) => (
              <Card
                key={post.id}
                onClick={() => {
                  setSelectedPost(post);
                  setActiveSlide(0);
                }}
                className={cn(
                  'cursor-pointer transition-all duration-100 hover:shadow-[4px_4px_0_0_var(--border)] group overflow-hidden rounded-none border border-border bg-card',
                  PLATFORM_COLORS[post.platform]?.border
                )}
                elevation="none"
              >
                <CardHeader className="p-4 pb-2 flex flex-row items-center justify-between space-y-0">
                  <Badge variant="outline" className={cn('text-[10px] font-mono font-semibold uppercase tracking-wider gap-1 rounded-none', PLATFORM_COLORS[post.platform]?.badge)}>
                    {PLATFORM_ICONS[post.platform]}
                    {post.platform}
                  </Badge>
                  <Badge className={cn('text-[10px] font-mono font-medium rounded-none border', STATUS_COLORS[post.status])} variant="outline">
                    {post.status}
                  </Badge>
                </CardHeader>
                <CardContent className="p-4 pt-2 space-y-2">
                  <h3 className="font-semibold text-base group-hover:text-primary transition-colors line-clamp-1">
                    {post.title}
                  </h3>
                  <p className="text-xs text-muted-foreground line-clamp-2">
                    {post.content?.caption || 'No caption available'}
                  </p>
                  {hasAnyAnalyticsValue(post) ? (
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1.5 font-mono text-[11px] text-foreground tabular-nums">
                      <span className="inline-flex items-center gap-1" title="Views / Impressions">
                        <Eye className="h-3 w-3 text-muted-foreground" />
                        {formatMetricCount(post.content.analytics?.views)}
                      </span>
                      <span className="inline-flex items-center gap-1" title="Likes">
                        <Heart className="h-3 w-3 text-muted-foreground" />
                        {formatMetricCount(post.content.analytics?.likes)}
                      </span>
                      <span className="inline-flex items-center gap-1" title="Comments">
                        <MessageCircle className="h-3 w-3 text-muted-foreground" />
                        {formatMetricCount(post.content.analytics?.comments)}
                      </span>
                      {(post.content.analytics?.outboundClicks ?? post.content.analytics?.clicks) !== null && (
                        <span className="inline-flex items-center gap-1" title="Clicks">
                          <MousePointerClick className="h-3 w-3 text-muted-foreground" />
                          {formatMetricCount(
                            post.content.analytics?.outboundClicks ?? post.content.analytics?.clicks
                          )}
                        </span>
                      )}
                      {post.content.analytics?.saves !== null && post.content.analytics?.saves !== undefined && (
                        <span className="inline-flex items-center gap-1" title="Saves">
                          <Bookmark className="h-3 w-3 text-muted-foreground" />
                          {formatMetricCount(post.content.analytics?.saves)}
                        </span>
                      )}
                    </div>
                  ) : (
                    <div className="pt-1 font-mono text-[10px] uppercase text-muted-foreground">
                      No metrics synced yet
                    </div>
                  )}
                  <div className="pt-2 flex items-center justify-between text-xs text-muted-foreground border-t border-border/60">
                    <span className="font-mono text-[11px]">{post.content?.slides?.length || 1} slide(s)</span>
                    {post.publishedAt && (
                      <span className="font-mono text-[11px]">{format(new Date(post.publishedAt), 'MMM d, yyyy')}</span>
                    )}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        ) : (
          <div className="space-y-3">
            {filteredPosts.map((post) => (
              <Card
                key={post.id}
                onClick={() => {
                  setSelectedPost(post);
                  setActiveSlide(0);
                }}
                className={cn(
                  'cursor-pointer transition-all duration-100 rounded-none border border-border hover:shadow-[4px_4px_0_0_var(--border)] bg-card',
                  PLATFORM_COLORS[post.platform]?.border
                )}
                elevation="none"
              >
                <CardContent className="p-4 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <Badge variant="outline" className={cn('text-[10px] font-mono font-semibold uppercase tracking-wider gap-1 shrink-0 rounded-none', PLATFORM_COLORS[post.platform]?.badge)}>
                      {PLATFORM_ICONS[post.platform]}
                      {post.platform}
                    </Badge>
                    <div className="min-w-0">
                      <h3 className="font-display font-bold text-sm truncate">{post.title}</h3>
                      <p className="text-xs font-mono text-muted-foreground truncate">
                        {post.content?.caption || 'No caption'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 text-xs text-muted-foreground shrink-0">
                    {hasAnyAnalyticsValue(post) ? (
                      <div className="hidden md:flex items-center gap-2.5 px-2.5 py-1 border border-border bg-surface/60 font-mono text-[11px] text-foreground tabular-nums">
                        <span className="inline-flex items-center gap-1" title="Views / Impressions">
                          <Eye className="h-3 w-3 text-muted-foreground" />
                          {formatMetricCount(post.content.analytics?.views)}
                        </span>
                        <span className="inline-flex items-center gap-1" title="Likes">
                          <Heart className="h-3 w-3 text-muted-foreground" />
                          {formatMetricCount(post.content.analytics?.likes)}
                        </span>
                        <span className="inline-flex items-center gap-1" title="Comments">
                          <MessageCircle className="h-3 w-3 text-muted-foreground" />
                          {formatMetricCount(post.content.analytics?.comments)}
                        </span>
                      </div>
                    ) : (
                      <span className="hidden lg:inline-flex font-mono text-[10px] uppercase px-2 py-0.5 border border-dashed border-border text-muted-foreground">
                        Unsynced
                      </span>
                    )}
                    <Badge className={cn('font-mono font-medium text-[10px] rounded-none border', STATUS_COLORS[post.status])} variant="outline">
                      {post.status}
                    </Badge>
                    {post.publishedAt && (
                      <span className="flex items-center gap-1 hidden sm:inline-flex font-mono text-[11px]">
                        <Calendar className="h-3 w-3" />
                        {format(new Date(post.publishedAt), 'MMM d, yyyy')}
                      </span>
                    )}
                    <Button variant="ghost" size="icon" className="h-8 w-8 rounded-none border border-transparent hover:border-border">
                      <Eye className="h-4 w-4" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}

        {isServerPaginated && pagination ? (
          <PaginationBar
            page={pagination.page}
            totalPages={pagination.totalPages}
            total={pagination.total}
            limit={pagination.limit}
            onPageChange={onPageChange!}
            onPageSizeChange={onPageSizeChange}
            itemLabel="posts"
          />
        ) : (
          hasMore &&
          onLoadMore && (
            <div className="p-4 text-center">
              <Button
                variant="outline"
                onClick={onLoadMore}
                disabled={isLoading}
                className="w-full sm:w-auto rounded-none border border-border font-mono text-xs font-semibold"
              >
                {isLoading ? 'Loading...' : 'Load More'}
              </Button>
            </div>
          )
        )}
      </div>

      {/* Full Preview Modal */}
      {activePost && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 animate-in fade-in duration-100"
          onClick={() => setSelectedPost(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={activePost.title}
            className="w-full max-w-2xl max-h-[90vh] bg-background border-2 border-border rounded-none shadow-[6px_6px_0_0_var(--border)] overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="p-4 border-b border-border flex items-center justify-between bg-surface">
              <div className="flex items-center gap-2 min-w-0">
                <Badge variant="secondary" className={cn('text-xs gap-1 rounded-none border shrink-0', PLATFORM_COLORS[activePost.platform]?.badge)}>
                  {PLATFORM_ICONS[activePost.platform]}
                  {activePost.platform}
                </Badge>
                <h3 className="font-display font-bold text-base truncate">{activePost.title}</h3>
              </div>
              <Button variant="ghost" size="icon" className="h-8 w-8 rounded-none border border-border shrink-0" onClick={() => setSelectedPost(null)}>
                <X className="h-4 w-4" />
              </Button>
            </div>

            {/* Modal Body */}
            <ScrollArea className="flex-1 p-6">
              <div className="space-y-6">
                {/* Post Performance Card */}
                <div className="border-2 border-border bg-card p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <BarChart3 className="h-4 w-4 text-primary" />
                      <h4 className="font-mono text-xs font-bold uppercase tracking-wider">
                        Post Performance
                      </h4>
                      {activePost.content?.analytics?.source && (
                        <Badge variant="outline" className="font-mono text-[10px] uppercase rounded-none">
                          {activePost.content.analytics.source}
                        </Badge>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      {getPostExternalUrl(activePost) && (
                        <a
                          href={getPostExternalUrl(activePost)!}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 h-7 border border-border bg-surface font-mono text-[11px] font-bold hover:bg-muted"
                        >
                          <ExternalLink className="h-3 w-3" />
                          View Live Post
                        </a>
                      )}
                      {onSyncPostAnalytics && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={syncingPostId === activePost.id}
                          onClick={() => onSyncPostAnalytics(activePost.id)}
                          className="h-7 gap-1 px-2.5 rounded-none border border-border font-mono text-[11px] font-bold"
                        >
                          {syncingPostId === activePost.id ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <RefreshCw className="h-3 w-3" />
                          )}
                          Refresh Metrics
                        </Button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {[
                      { label: 'Views', value: formatMetricCount(activePost.content?.analytics?.views), icon: <Eye className="h-3 w-3" /> },
                      { label: 'Likes', value: formatMetricCount(activePost.content?.analytics?.likes), icon: <Heart className="h-3 w-3" /> },
                      { label: 'Comments', value: formatMetricCount(activePost.content?.analytics?.comments), icon: <MessageCircle className="h-3 w-3" /> },
                      { label: 'Saves', value: formatMetricCount(activePost.content?.analytics?.saves), icon: <Bookmark className="h-3 w-3" /> },
                      { label: 'Shares', value: formatMetricCount(activePost.content?.analytics?.shares), icon: <Share2 className="h-3 w-3" /> },
                      { label: 'Clicks', value: formatMetricCount(activePost.content?.analytics?.clicks), icon: <MousePointerClick className="h-3 w-3" /> },
                      { label: 'Outbound', value: formatMetricCount(activePost.content?.analytics?.outboundClicks), icon: <ExternalLink className="h-3 w-3" /> },
                      {
                        label: 'Eng. Rate',
                        value:
                          activePost.content?.analytics?.engagementRate !== null &&
                          activePost.content?.analytics?.engagementRate !== undefined
                            ? `${activePost.content.analytics.engagementRate}%`
                            : '—',
                        icon: <BarChart3 className="h-3 w-3" />,
                      },
                    ].map((item) => (
                      <div key={item.label} className="p-2 border border-border bg-surface/50 space-y-0.5">
                        <div className="flex items-center justify-between font-mono text-[10px] uppercase text-muted-foreground">
                          <span>{item.label}</span>
                          {item.icon}
                        </div>
                        <p className="font-display text-base font-bold tabular-nums">{item.value}</p>
                      </div>
                    ))}
                  </div>

                  {activePost.content?.analytics?.note && (
                    <p className="p-2.5 border border-border bg-surface/40 font-mono text-[11px] text-muted-foreground leading-relaxed">
                      {activePost.content.analytics.note}
                    </p>
                  )}
                  {activePost.content?.analytics?.fetchedAt && (
                    <p className="font-mono text-[10px] text-muted-foreground">
                      Last fetched {format(new Date(activePost.content.analytics.fetchedAt), 'PPP p')}
                    </p>
                  )}
                </div>

                {/* Slides / Media Preview */}
                {activePost.content?.slides && activePost.content.slides.length > 0 && (
                  <div className="space-y-3">
                    <div className="relative aspect-square max-w-sm mx-auto bg-surface rounded-none overflow-hidden border border-border flex items-center justify-center">
                      {activePost.content.slides[activeSlide]?.imageUrl ? (
                        <Image
                          src={activePost.content.slides[activeSlide].imageUrl!}
                          alt={activePost.content.slides[activeSlide].altText || `Slide ${activeSlide + 1}`}
                          fill
                          sizes="384px"
                          className="object-cover"
                        />
                      ) : (
                        <div className="p-6 text-center text-muted-foreground flex flex-col items-center">
                          <ImageIcon className="h-10 w-10 mb-2 opacity-40" />
                          <p className="text-xs">{activePost.content.slides[activeSlide]?.text || 'Text-only slide'}</p>
                        </div>
                      )}

                      {/* Carousel controls */}
                      {activePost.content.slides.length > 1 && (
                        <>
                          <Button
                            variant="secondary"
                            size="icon"
                            className="absolute left-2 top-1/2 -translate-y-1/2 h-8 w-8 rounded-none border border-border bg-card text-foreground hover:bg-surface"
                            onClick={() =>
                              setActiveSlide((prev) => (prev === 0 ? activePost.content.slides.length - 1 : prev - 1))
                            }
                          >
                            <ChevronLeft className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="secondary"
                            size="icon"
                            className="absolute right-2 top-1/2 -translate-y-1/2 h-8 w-8 rounded-none border border-border bg-card text-foreground hover:bg-surface"
                            onClick={() =>
                              setActiveSlide((prev) => (prev === activePost.content.slides.length - 1 ? 0 : prev + 1))
                            }
                          >
                            <ChevronRight className="h-4 w-4" />
                          </Button>
                        </>
                      )}
                    </div>

                    {/* Slide Dots */}
                    {activePost.content.slides.length > 1 && (
                      <div className="flex justify-center gap-1.5">
                        {activePost.content.slides.map((_, idx) => (
                          <button
                            key={idx}
                            onClick={() => setActiveSlide(idx)}
                            className={cn(
                              'h-1.5 rounded-none transition-all',
                              idx === activeSlide ? 'w-6 bg-primary' : 'w-2 bg-muted-foreground/30 hover:bg-muted-foreground/50'
                            )}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Caption Section */}
                {activePost.content?.caption && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-mono font-bold uppercase tracking-wider text-muted-foreground">Caption</h4>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 text-xs gap-1 rounded-none border border-border font-mono font-bold"
                        onClick={() => handleCopyCaption(activePost.content.caption)}
                      >
                        {copied ? <Check className="h-3 w-3 text-foreground dark:text-primary" /> : <Copy className="h-3 w-3" />}
                        {copied ? 'Copied' : 'Copy'}
                      </Button>
                    </div>
                    <div className="p-3.5 bg-surface rounded-none text-xs font-mono leading-relaxed whitespace-pre-wrap border border-border">
                      {activePost.content.caption}
                    </div>
                  </div>
                )}

                {/* Hashtags Section */}
                {activePost.content?.hashtags && activePost.content.hashtags.length > 0 && (
                  <div className="space-y-2">
                    <h4 className="text-xs font-mono font-bold uppercase tracking-wider text-muted-foreground">Hashtags</h4>
                    <div className="flex flex-wrap gap-1.5">
                      {activePost.content.hashtags.map((tag, idx) => (
                        <Badge key={idx} variant="secondary" className="text-xs font-mono rounded-none border border-border">
                          {tag.startsWith('#') ? tag : `#${tag}`}
                        </Badge>
                      ))}
                    </div>
                  </div>
                )}

                {/* Publishing Info */}
                <div className="p-4 bg-surface border border-border rounded-none text-xs space-y-1.5 font-mono">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Status</span>
                    <Badge className="badge-posted border">
                      {activePost.status}
                    </Badge>
                  </div>
                  {activePost.publishedAt && (
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Published At</span>
                      <span className="font-medium">{format(new Date(activePost.publishedAt), 'PPP p')}</span>
                    </div>
                  )}
                  {activePost.scheduledAt && (
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Scheduled For</span>
                      <span className="font-medium">{format(new Date(activePost.scheduledAt), 'PPP p')}</span>
                    </div>
                  )}
                </div>
              </div>
            </ScrollArea>

            {/* Modal Footer */}
            <div className="p-4 border-t border-border flex justify-end gap-2 bg-muted/20">
              {activePost.status === 'FAILED' && (
                <Button
                  variant="outline"
                  size="sm"
                  className="rounded-none border border-destructive text-destructive font-mono font-bold"
                  onClick={() => {
                    onRetryPublish(activePost.id);
                    setSelectedPost(null);
                  }}
                >
                  <RefreshCw className="h-4 w-4 mr-2" />
                  Retry Publishing
                </Button>
              )}
              <Button size="sm" className="rounded-none border border-border bg-foreground text-background font-mono font-bold" onClick={() => setSelectedPost(null)}>
                Done
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}