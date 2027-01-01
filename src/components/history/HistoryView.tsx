'use client';

import { useState, useEffect, useCallback } from 'react';
import {
  Calendar,
  Instagram,
  Linkedin,
  RefreshCw,
  Copy,
  Check,
  Eye,
  Search,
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
  LayoutGrid,
  List as ListIcon,
  FileText,
  Layers,
  Video,
} from 'lucide-react';
import Image from 'next/image';
import { format } from 'date-fns';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { PaginationBar, PaginationMetadata } from '@/components/ui/pagination-bar';
import { cn } from '@/lib/utils';
import {
  AnalyticsSummary,
  Platform,
  PostAnalytics,
  PostWithRelations,
} from '@/types';

const PLATFORM_ICONS: Record<Platform, React.ReactNode> = {
  INSTAGRAM: <Instagram className="h-3 w-3 shrink-0" aria-hidden="true" />,
  PINTEREST: (
    <span
      className="inline-flex items-center justify-center w-3 h-3 border border-current font-mono font-bold text-[8px] leading-none shrink-0"
      aria-hidden="true"
    >
      P
    </span>
  ),
  LINKEDIN: <Linkedin className="h-3 w-3 shrink-0" aria-hidden="true" />,
};

const PLATFORM_COLORS: Record<Platform, { badge: string; border: string }> = {
  INSTAGRAM: { badge: 'badge-instagram border', border: 'border-l-[4px] border-l-[#E1306C]' },
  PINTEREST: { badge: 'badge-pinterest border', border: 'border-l-[4px] border-l-[#E60023]' },
  LINKEDIN: { badge: 'badge-linkedin border', border: 'border-l-[4px] border-l-[#0A66C2]' },
};

const MODAL_ASPECT_CLASSES: Record<Platform, string> = {
  INSTAGRAM: 'aspect-[4/5]',
  PINTEREST: 'aspect-[2/3]',
  LINKEDIN: 'aspect-[16/9]',
};

function formatMetricCount(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return String(Math.round(value));
}

function formatSlideLabel(post: PostWithRelations): string {
  const fmt = post.content?.format;
  const count = post.content?.slides?.length ?? 0;
  if (fmt === 'video') return 'Reel';
  if (fmt === 'pin') return 'Pin';
  if (fmt === 'text' && count === 0) return 'Text post';
  if (count === 0) return 'Text post';
  return count === 1 ? '1 slide' : `${count} slides`;
}

function getFormatIcon(post: PostWithRelations) {
  const fmt = post.content?.format;
  const count = post.content?.slides?.length ?? 0;
  if (fmt === 'video') return <Video className="h-3 w-3 shrink-0" aria-hidden="true" />;
  if (count > 1) return <Layers className="h-3 w-3 shrink-0" aria-hidden="true" />;
  if (count === 0 || (fmt === 'text' && !post.content?.slides?.[0]?.imageUrl)) {
    return <FileText className="h-3 w-3 shrink-0" aria-hidden="true" />;
  }
  return <ImageIcon className="h-3 w-3 shrink-0" aria-hidden="true" />;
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
    typeof a.views === 'number' ||
    typeof a.impressions === 'number' ||
    typeof a.likes === 'number' ||
    typeof a.comments === 'number' ||
    typeof a.saves === 'number' ||
    typeof a.shares === 'number' ||
    typeof a.clicks === 'number' ||
    typeof a.outboundClicks === 'number'
  );
}

function getPlatformPerformanceTiles(
  platform: Platform,
  analytics?: PostAnalytics | null
): Array<{ label: string; value: string; icon: React.ReactNode }> {
  const engRate =
    analytics?.engagementRate !== null && analytics?.engagementRate !== undefined
      ? `${analytics.engagementRate}%`
      : '—';

  if (platform === 'PINTEREST') {
    return [
      { label: 'Views', value: formatMetricCount(analytics?.views), icon: <Eye className="h-3 w-3" /> },
      { label: 'Saves', value: formatMetricCount(analytics?.saves), icon: <Bookmark className="h-3 w-3" /> },
      { label: 'Pin Clicks', value: formatMetricCount(analytics?.clicks), icon: <MousePointerClick className="h-3 w-3" /> },
      { label: 'Outbound', value: formatMetricCount(analytics?.outboundClicks), icon: <ExternalLink className="h-3 w-3" /> },
      { label: 'Likes', value: formatMetricCount(analytics?.likes), icon: <Heart className="h-3 w-3" /> },
      { label: 'Eng. Rate', value: engRate, icon: <BarChart3 className="h-3 w-3" /> },
    ];
  }

  if (platform === 'LINKEDIN') {
    return [
      { label: 'Views', value: formatMetricCount(analytics?.views), icon: <Eye className="h-3 w-3" /> },
      { label: 'Likes', value: formatMetricCount(analytics?.likes), icon: <Heart className="h-3 w-3" /> },
      { label: 'Comments', value: formatMetricCount(analytics?.comments), icon: <MessageCircle className="h-3 w-3" /> },
      { label: 'Shares', value: formatMetricCount(analytics?.shares), icon: <Share2 className="h-3 w-3" /> },
      { label: 'Clicks', value: formatMetricCount(analytics?.clicks), icon: <MousePointerClick className="h-3 w-3" /> },
      { label: 'Eng. Rate', value: engRate, icon: <BarChart3 className="h-3 w-3" /> },
    ];
  }

  return [
    { label: 'Views', value: formatMetricCount(analytics?.views), icon: <Eye className="h-3 w-3" /> },
    { label: 'Likes', value: formatMetricCount(analytics?.likes), icon: <Heart className="h-3 w-3" /> },
    { label: 'Comments', value: formatMetricCount(analytics?.comments), icon: <MessageCircle className="h-3 w-3" /> },
    { label: 'Saves', value: formatMetricCount(analytics?.saves), icon: <Bookmark className="h-3 w-3" /> },
    { label: 'Shares', value: formatMetricCount(analytics?.shares), icon: <Share2 className="h-3 w-3" /> },
    { label: 'Eng. Rate', value: engRate, icon: <BarChart3 className="h-3 w-3" /> },
  ];
}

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
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  const activePost = selectedPost
    ? posts.find((p) => p.id === selectedPost.id) ?? selectedPost
    : null;

  const markImageFailed = useCallback((key: string) => {
    setFailedImages((prev) => (prev[key] ? prev : { ...prev, [key]: true }));
  }, []);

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

  const totalCount = pagination ? pagination.total : posts.length;
  const activeSlides = activePost?.content?.slides ?? [];
  const hasVisualMedia = activeSlides.length > 0;
  const currentSlide = activeSlides[activeSlide];
  const currentSlideKey = activePost ? `${activePost.id}:slide:${activeSlide}` : '';
  const activeExternalUrl = activePost ? getPostExternalUrl(activePost) : null;

  return (
    <div className="flex flex-col space-y-5 pb-4">
      {/* Cohesive Cross-Platform Performance Ledger */}
      {(posts.length > 0 || analyticsSummary) && (
        <section
          aria-label="Cross-platform performance summary"
          className="border-2 border-border bg-card"
        >
          <div className="px-4 py-2.5 border-b border-border/20 flex flex-wrap items-center justify-between gap-2 bg-secondary/25">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="inline-flex items-center gap-1.5">
                <BarChart3 className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-foreground">
                  Performance
                </span>
              </div>
              {analyticsSummary && (
                <span className="font-mono text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 border border-border/40 bg-background text-foreground tabular-nums">
                  {analyticsSummary.trackedPosts}/{analyticsSummary.totalPublished} tracked
                </span>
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
                className="h-8 gap-1.5 px-3 rounded-none border border-border bg-background hover:bg-secondary font-mono text-[11px] font-bold uppercase tracking-wider"
              >
                {isSyncingAnalytics ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {isSyncingAnalytics ? 'Syncing...' : 'Sync Metrics'}
              </Button>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-border/15">
            {[
              {
                label: 'Views',
                value: analyticsSummary?.totals.views ?? 0,
                icon: <Eye className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />,
              },
              {
                label: 'Likes',
                value: analyticsSummary?.totals.likes ?? 0,
                icon: <Heart className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />,
              },
              {
                label: 'Comments',
                value: analyticsSummary?.totals.comments ?? 0,
                icon: <MessageCircle className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />,
              },
              {
                label: 'Saves & Shares',
                value:
                  (analyticsSummary?.totals.saves ?? 0) +
                  (analyticsSummary?.totals.shares ?? 0),
                icon: <Bookmark className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />,
              },
              {
                label: 'Link Clicks',
                value: (() => {
                  const byPlatform = analyticsSummary?.byPlatform;
                  if (byPlatform) {
                    const pinClicks =
                      byPlatform.PINTEREST.outboundClicks || byPlatform.PINTEREST.clicks;
                    if (platformFilter === 'PINTEREST') return pinClicks;
                    return (
                      pinClicks +
                      byPlatform.LINKEDIN.clicks +
                      byPlatform.INSTAGRAM.clicks
                    );
                  }
                  return (
                    (analyticsSummary?.totals.outboundClicks ?? 0) ||
                    (analyticsSummary?.totals.clicks ?? 0)
                  );
                })(),
                icon: <MousePointerClick className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />,
              },
            ].map((stat, idx) => (
              <div
                key={stat.label}
                className={cn(
                  'px-4 py-3',
                  idx === 4 && 'col-span-2 sm:col-span-1'
                )}
              >
                <div className="flex items-center justify-between text-[10px] font-mono font-bold uppercase tracking-wider text-muted-foreground">
                  <span>{stat.label}</span>
                  {stat.icon}
                </div>
                <p
                  className={cn(
                    'mt-1.5 font-sans text-2xl font-extrabold tabular-nums leading-none',
                    stat.value === 0 ? 'text-muted-foreground/50' : 'text-foreground'
                  )}
                >
                  {formatMetricCount(stat.value)}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Streamlined Filter & View Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
          <div className="relative flex-1 min-w-[200px] sm:max-w-xs">
            <Search
              className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none"
              aria-hidden="true"
            />
            <Input
              placeholder="Search published posts..."
              value={searchQuery}
              onChange={(e) => handleSearchInput(e.target.value)}
              aria-label="Search published posts"
              className="pl-8 h-9 text-xs font-sans bg-card rounded-none border border-border"
            />
          </div>

          <Select
            value={platformFilter}
            onValueChange={(value) => handlePlatformSelect(value as Platform | 'all')}
          >
            <SelectTrigger
              aria-label="Filter by platform"
              className="w-[156px] h-9 border border-border bg-card text-xs font-mono rounded-none"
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

          <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-muted-foreground tabular-nums px-1">
            {totalCount} {totalCount === 1 ? 'post' : 'posts'}
          </span>
        </div>

        <div className="inline-flex items-stretch border border-border bg-card self-start sm:self-auto shrink-0">
          <button
            type="button"
            aria-pressed={viewMode === 'grid'}
            aria-label="Grid view"
            onClick={() => setViewMode('grid')}
            className={cn(
              'h-9 px-3 inline-flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase tracking-wider border-r border-border transition-colors',
              viewMode === 'grid'
                ? 'bg-foreground text-background'
                : 'bg-card text-muted-foreground hover:text-foreground hover:bg-secondary/50'
            )}
          >
            <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Grid</span>
          </button>
          <button
            type="button"
            aria-pressed={viewMode === 'list'}
            aria-label="List view"
            onClick={() => setViewMode('list')}
            className={cn(
              'h-9 px-3 inline-flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase tracking-wider transition-colors',
              viewMode === 'list'
                ? 'bg-foreground text-background'
                : 'bg-card text-muted-foreground hover:text-foreground hover:bg-secondary/50'
            )}
          >
            <ListIcon className="h-3.5 w-3.5" aria-hidden="true" />
            <span>List</span>
          </button>
        </div>
      </div>

      {/* Posts Content */}
      <div>
        {isLoading && filteredPosts.length === 0 ? (
          <div className="space-y-3 animate-pulse" aria-busy="true" aria-label="Loading published posts">
            {[1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="h-[76px] border border-border bg-card p-3 flex items-center gap-3.5"
              >
                <div className="h-[52px] w-[52px] bg-muted shrink-0" />
                <div className="space-y-2 flex-1 min-w-0">
                  <div className="h-3 w-36 bg-muted/80" />
                  <div className="h-4 w-64 max-w-full bg-muted" />
                </div>
                <div className="h-7 w-28 bg-muted/70 shrink-0 hidden md:block" />
              </div>
            ))}
          </div>
        ) : filteredPosts.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center text-muted-foreground border-2 border-border bg-card">
            <Calendar className="h-10 w-10 mb-3 text-muted-foreground" aria-hidden="true" />
            <h3 className="font-sans text-lg font-bold mb-1 text-foreground">
              No published posts found
            </h3>
            <p className="text-xs font-sans max-w-sm">
              {searchQuery || platformFilter !== 'all'
                ? 'Try adjusting your search or platform filter.'
                : 'Posts you publish to Instagram, LinkedIn, or Pinterest will appear here.'}
            </p>
          </div>
        ) : viewMode === 'grid' ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 pr-1 pb-1">
            {filteredPosts.map((post) => {
              const firstSlide = post.content?.slides?.[0];
              const thumbKey = `${post.id}:thumb`;
              const hasValidImage = Boolean(firstSlide?.imageUrl && !failedImages[thumbKey]);
              const isFailed = post.status === 'FAILED';
              const slideLabel = formatSlideLabel(post);
              const metricsReady = hasAnyAnalyticsValue(post);

              return (
                <article
                  key={post.id}
                  onClick={() => {
                    setSelectedPost(post);
                    setActiveSlide(0);
                  }}
                  className={cn(
                    'group flex flex-col border border-border bg-card overflow-hidden cursor-pointer transition-all duration-150 hover:shadow-[4px_4px_0_0_var(--border)] hover:-translate-x-[1px] hover:-translate-y-[1px]',
                    PLATFORM_COLORS[post.platform]?.border
                  )}
                >
                  {/* 16:10 Visual Cover Stage */}
                  <div className="relative aspect-[16/10] w-full border-b border-border/20 overflow-hidden bg-secondary/30 shrink-0">
                    {hasValidImage ? (
                      <>
                        <Image
                          unoptimized
                          src={firstSlide!.imageUrl!}
                          alt={firstSlide?.altText || firstSlide?.headline || post.title}
                          fill
                          sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
                          className="object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                          onError={() => markImageFailed(thumbKey)}
                        />
                        <div
                          className="absolute inset-x-0 top-0 h-14 bg-gradient-to-b from-black/45 to-transparent pointer-events-none"
                          aria-hidden="true"
                        />
                      </>
                    ) : (
                      <div className="w-full h-full flex flex-col justify-between p-4 bg-card text-foreground bg-[radial-gradient(var(--border)_0.75px,transparent_0.75px)] [background-size:14px_14px]">
                        <span className="block w-7 h-1 bg-primary mt-7" aria-hidden="true" />
                        <p className="font-sans text-sm font-extrabold leading-snug tracking-tight line-clamp-3 bg-card/95 px-2.5 py-1.5 border border-border/50 w-fit max-w-full">
                          {firstSlide?.headline || post.content?.caption || post.title}
                        </p>
                      </div>
                    )}

                    {/* Floating Cover Chips */}
                    <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2">
                      <Badge
                        variant="outline"
                        className={cn(
                          'text-[10px] font-mono font-bold uppercase tracking-wider gap-1 rounded-none px-1.5 py-0.5 bg-card/95',
                          PLATFORM_COLORS[post.platform]?.badge
                        )}
                      >
                        {PLATFORM_ICONS[post.platform]}
                        {post.platform}
                      </Badge>

                      <div className="flex items-center gap-1.5">
                        {isFailed && (
                          <Badge
                            variant="outline"
                            className="badge-failed text-[10px] font-mono font-bold uppercase rounded-none border px-1.5 py-0.5"
                          >
                            FAILED
                          </Badge>
                        )}
                        <span className="inline-flex items-center gap-1 font-mono text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 bg-card/95 text-foreground border border-border">
                          {getFormatIcon(post)}
                          {slideLabel}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Card Body */}
                  <div className="flex-1 flex flex-col justify-between p-4 gap-3">
                    <div className="space-y-1.5">
                      <h3 className="font-sans font-bold text-[15px] leading-snug text-foreground line-clamp-2 group-hover:text-primary transition-colors">
                        {post.title}
                      </h3>
                      <p className="font-sans text-xs text-muted-foreground leading-relaxed line-clamp-2">
                        {post.content?.caption || 'No caption available'}
                      </p>
                    </div>

                    <div className="pt-2.5 border-t border-border/15 flex items-center justify-between gap-2">
                      {metricsReady ? (
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-foreground tabular-nums">
                          <span className="inline-flex items-center gap-1" title="Views">
                            <Eye className="h-3 w-3 text-muted-foreground" aria-hidden="true" />
                            {formatMetricCount(post.content.analytics?.views)}
                          </span>
                          <span className="inline-flex items-center gap-1" title="Likes">
                            <Heart className="h-3 w-3 text-muted-foreground" aria-hidden="true" />
                            {formatMetricCount(post.content.analytics?.likes)}
                          </span>
                          <span className="inline-flex items-center gap-1" title="Comments">
                            <MessageCircle className="h-3 w-3 text-muted-foreground" aria-hidden="true" />
                            {formatMetricCount(post.content.analytics?.comments)}
                          </span>
                          {post.platform === 'PINTEREST' &&
                            (post.content.analytics?.outboundClicks ??
                              post.content.analytics?.clicks) !== null && (
                              <span className="inline-flex items-center gap-1" title="Clicks">
                                <MousePointerClick
                                  className="h-3 w-3 text-muted-foreground"
                                  aria-hidden="true"
                                />
                                {formatMetricCount(
                                  post.content.analytics?.outboundClicks ??
                                    post.content.analytics?.clicks
                                )}
                              </span>
                            )}
                          {post.platform !== 'LINKEDIN' &&
                            post.content.analytics?.saves !== null &&
                            post.content.analytics?.saves !== undefined && (
                              <span className="inline-flex items-center gap-1" title="Saves">
                                <Bookmark
                                  className="h-3 w-3 text-muted-foreground"
                                  aria-hidden="true"
                                />
                                {formatMetricCount(post.content.analytics?.saves)}
                              </span>
                            )}
                        </div>
                      ) : (
                        <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                          Not synced
                        </span>
                      )}

                      {post.publishedAt && (
                        <span className="font-mono text-[11px] text-muted-foreground whitespace-nowrap shrink-0">
                          {format(new Date(post.publishedAt), 'MMM d, yyyy')}
                        </span>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="space-y-2.5 pr-1 pb-1">
            {filteredPosts.map((post) => {
              const firstSlide = post.content?.slides?.[0];
              const thumbKey = `${post.id}:list-thumb`;
              const hasValidImage = Boolean(firstSlide?.imageUrl && !failedImages[thumbKey]);
              const isFailed = post.status === 'FAILED';
              const externalUrl = getPostExternalUrl(post);
              const metricsReady = hasAnyAnalyticsValue(post);

              return (
                <article
                  key={post.id}
                  onClick={() => {
                    setSelectedPost(post);
                    setActiveSlide(0);
                  }}
                  className={cn(
                    'group flex items-center gap-3.5 p-3 border border-border bg-card cursor-pointer transition-all duration-150 hover:shadow-[4px_4px_0_0_var(--border)] hover:-translate-x-[1px] hover:-translate-y-[1px]',
                    PLATFORM_COLORS[post.platform]?.border
                  )}
                >
                  {/* 52x52 Thumbnail */}
                  <div className="relative h-[52px] w-[52px] shrink-0 border border-border overflow-hidden bg-secondary/30 flex items-center justify-center">
                    {hasValidImage ? (
                      <Image
                        unoptimized
                        src={firstSlide!.imageUrl!}
                        alt={firstSlide?.altText || post.title}
                        fill
                        sizes="52px"
                        className="object-cover"
                        onError={() => markImageFailed(thumbKey)}
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center bg-card bg-[radial-gradient(var(--border)_0.75px,transparent_0.75px)] [background-size:8px_8px] text-muted-foreground">
                        {getFormatIcon(post)}
                      </div>
                    )}
                  </div>

                  {/* Center Metadata + Copy */}
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <Badge
                        variant="outline"
                        className={cn(
                          'text-[9px] font-mono font-bold uppercase tracking-wider gap-1 rounded-none px-1.5 py-0.5 leading-none',
                          PLATFORM_COLORS[post.platform]?.badge
                        )}
                      >
                        {PLATFORM_ICONS[post.platform]}
                        {post.platform}
                      </Badge>
                      {post.publishedAt && (
                        <span className="font-mono text-[10px] text-muted-foreground">
                          {format(new Date(post.publishedAt), 'MMM d, yyyy')}
                        </span>
                      )}
                      <span className="font-mono text-[10px] text-muted-foreground">
                        · {formatSlideLabel(post)}
                      </span>
                      {isFailed && (
                        <Badge
                          variant="outline"
                          className="badge-failed text-[9px] font-mono font-bold uppercase rounded-none border px-1.5 py-0.5 leading-none"
                        >
                          FAILED
                        </Badge>
                      )}
                    </div>

                    <h3 className="font-sans font-bold text-sm sm:text-[15px] text-foreground truncate group-hover:text-primary transition-colors">
                      {post.title}
                    </h3>

                    <p className="font-sans text-xs text-muted-foreground line-clamp-1">
                      {post.content?.caption || 'No caption available'}
                    </p>
                  </div>

                  {/* Right Metrics Strip & External Link */}
                  <div className="shrink-0 flex items-center gap-2">
                    {metricsReady ? (
                      <div className="hidden md:flex items-center gap-3 px-2.5 py-1.5 border border-border/20 bg-secondary/20 font-mono text-[11px] text-foreground tabular-nums">
                        <span className="inline-flex items-center gap-1" title="Views">
                          <Eye className="h-3 w-3 text-muted-foreground" aria-hidden="true" />
                          {formatMetricCount(post.content.analytics?.views)}
                        </span>
                        <span className="inline-flex items-center gap-1" title="Likes">
                          <Heart className="h-3 w-3 text-muted-foreground" aria-hidden="true" />
                          {formatMetricCount(post.content.analytics?.likes)}
                        </span>
                        <span className="inline-flex items-center gap-1" title="Comments">
                          <MessageCircle className="h-3 w-3 text-muted-foreground" aria-hidden="true" />
                          {formatMetricCount(post.content.analytics?.comments)}
                        </span>
                        {post.platform === 'PINTEREST' &&
                          post.content.analytics?.outboundClicks !== null &&
                          post.content.analytics?.outboundClicks !== undefined && (
                            <span className="inline-flex items-center gap-1" title="Outbound Clicks">
                              <MousePointerClick className="h-3 w-3 text-muted-foreground" aria-hidden="true" />
                              {formatMetricCount(post.content.analytics?.outboundClicks)}
                            </span>
                          )}
                        {post.platform === 'INSTAGRAM' &&
                          post.content.analytics?.saves !== null &&
                          post.content.analytics?.saves !== undefined && (
                            <span className="inline-flex items-center gap-1" title="Saves">
                              <Bookmark className="h-3 w-3 text-muted-foreground" aria-hidden="true" />
                              {formatMetricCount(post.content.analytics?.saves)}
                            </span>
                          )}
                      </div>
                    ) : (
                      <span className="hidden md:inline-flex font-mono text-[10px] uppercase tracking-wider px-2 py-1 border border-dashed border-border/40 text-muted-foreground">
                        Unsynced
                      </span>
                    )}

                    {externalUrl && (
                      <a
                        href={externalUrl}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={`Open ${post.title} live post`}
                        title="Open live post"
                        onClick={(e) => e.stopPropagation()}
                        className="h-8 w-8 inline-flex items-center justify-center border border-transparent hover:border-border hover:bg-secondary/50 text-muted-foreground hover:text-foreground transition-colors"
                      >
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      </a>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {isServerPaginated && pagination ? (
          <div className="mt-5">
            <PaginationBar
              page={pagination.page}
              totalPages={pagination.totalPages}
              total={pagination.total}
              limit={pagination.limit}
              onPageChange={onPageChange!}
              onPageSizeChange={onPageSizeChange}
              pageSizeOptions={[10, 20, 25]}
              itemLabel="posts"
            />
          </div>
        ) : (
          hasMore &&
          onLoadMore && (
            <div className="mt-5 text-center">
              <Button
                variant="outline"
                onClick={onLoadMore}
                disabled={isLoading}
                className="w-full sm:w-auto rounded-none border border-border font-mono text-xs font-bold uppercase tracking-wider"
              >
                {isLoading ? 'Loading...' : 'Load More'}
              </Button>
            </div>
          )
        )}
      </div>

      {/* 2-Column Editorial Preview Modal */}
      {activePost && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 animate-in fade-in duration-100"
          onClick={() => setSelectedPost(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={activePost.title}
            className="w-full max-w-4xl max-h-[90vh] bg-background border-2 border-border rounded-none shadow-[6px_6px_0_0_var(--border)] overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="px-5 py-3.5 border-b border-border flex items-start justify-between gap-4 bg-card shrink-0">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge
                    variant="outline"
                    className={cn(
                      'text-[10px] font-mono font-bold uppercase tracking-wider gap-1 rounded-none px-1.5 py-0.5',
                      PLATFORM_COLORS[activePost.platform]?.badge
                    )}
                  >
                    {PLATFORM_ICONS[activePost.platform]}
                    {activePost.platform}
                  </Badge>
                  <span className="font-mono text-[11px] text-muted-foreground">
                    {formatSlideLabel(activePost)}
                  </span>
                  {activePost.publishedAt && (
                    <span className="font-mono text-[11px] text-muted-foreground">
                      · {format(new Date(activePost.publishedAt), 'MMM d, yyyy • p')}
                    </span>
                  )}
                  {activePost.status === 'FAILED' && (
                    <Badge
                      variant="outline"
                      className="badge-failed text-[10px] font-mono font-bold uppercase rounded-none border px-1.5 py-0.5"
                    >
                      FAILED
                    </Badge>
                  )}
                </div>
                <h3 className="font-sans font-extrabold text-lg leading-tight text-foreground truncate">
                  {activePost.title}
                </h3>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {activeExternalUrl && (
                  <a
                    href={activeExternalUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="hidden sm:inline-flex items-center gap-1.5 px-3 h-8 border border-border bg-background hover:bg-secondary font-mono text-[11px] font-bold uppercase tracking-wider transition-colors"
                  >
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    Open Live Post
                  </a>
                )}
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Close preview"
                  className="h-8 w-8 rounded-none border border-border"
                  onClick={() => setSelectedPost(null)}
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
            </div>

            {/* Modal Body */}
            <div className="flex-1 min-h-0 overflow-y-auto">
              <div
                className={cn(
                  hasVisualMedia
                    ? 'grid grid-cols-1 md:grid-cols-12 divide-y md:divide-y-0 md:divide-x divide-border/20'
                    : 'p-6 space-y-5'
                )}
              >
                {/* Left Column: Native Aspect-Ratio Artwork + Below-Frame Controls */}
                {hasVisualMedia && (
                  <div className="md:col-span-5 p-5 bg-secondary/20 flex flex-col items-center justify-start gap-3">
                    <div
                      className={cn(
                        'relative w-full max-w-[320px] bg-card border border-border overflow-hidden flex items-center justify-center',
                        MODAL_ASPECT_CLASSES[activePost.platform]
                      )}
                    >
                      {currentSlide?.imageUrl && !failedImages[currentSlideKey] ? (
                        <Image
                          unoptimized
                          src={currentSlide.imageUrl}
                          alt={currentSlide.altText || `Slide ${activeSlide + 1}`}
                          fill
                          sizes="320px"
                          className="object-contain bg-black/5"
                          onError={() => markImageFailed(currentSlideKey)}
                        />
                      ) : (
                        <div className="p-6 text-center text-muted-foreground flex flex-col items-center gap-2 bg-[radial-gradient(var(--border)_0.75px,transparent_0.75px)] [background-size:14px_14px] w-full h-full justify-center">
                          <ImageIcon className="h-8 w-8 opacity-40" aria-hidden="true" />
                          <p className="font-sans text-xs text-foreground max-w-[24ch]">
                            {currentSlide?.headline || currentSlide?.text || 'Text-only slide'}
                          </p>
                        </div>
                      )}
                    </div>

                    {/* Slide Controls Strictly Below Artwork */}
                    {activeSlides.length > 1 && (
                      <div className="w-full max-w-[320px] flex items-center justify-between gap-2 pt-1">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          aria-label="Previous slide"
                          className="h-8 px-2.5 rounded-none border border-border bg-card font-mono text-[11px] font-bold uppercase"
                          onClick={() =>
                            setActiveSlide((prev) =>
                              prev === 0 ? activeSlides.length - 1 : prev - 1
                            )
                          }
                        >
                          <ChevronLeft className="h-3.5 w-3.5 mr-0.5" aria-hidden="true" />
                          Prev
                        </Button>

                        <div className="flex flex-col items-center gap-1">
                          <div className="flex items-center gap-1.5">
                            {activeSlides.map((_, idx) => (
                              <button
                                key={idx}
                                type="button"
                                aria-label={`Go to slide ${idx + 1}`}
                                onClick={() => setActiveSlide(idx)}
                                className={cn(
                                  'h-1.5 transition-all',
                                  idx === activeSlide
                                    ? 'w-5 bg-primary'
                                    : 'w-1.5 bg-muted-foreground/30 hover:bg-muted-foreground/60'
                                )}
                              />
                            ))}
                          </div>
                          <span className="font-mono text-[10px] text-muted-foreground tabular-nums">
                            {activeSlide + 1} / {activeSlides.length}
                          </span>
                        </div>

                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          aria-label="Next slide"
                          className="h-8 px-2.5 rounded-none border border-border bg-card font-mono text-[11px] font-bold uppercase"
                          onClick={() =>
                            setActiveSlide((prev) =>
                              prev === activeSlides.length - 1 ? 0 : prev + 1
                            )
                          }
                        >
                          Next
                          <ChevronRight className="h-3.5 w-3.5 ml-0.5" aria-hidden="true" />
                        </Button>
                      </div>
                    )}
                  </div>
                )}

                {/* Right Column: Platform-Aware Performance, Caption, Tags & Metadata */}
                <div className={cn(hasVisualMedia ? 'md:col-span-7 p-5 space-y-5' : 'space-y-5')}>
                  {/* Post Performance Block */}
                  <section aria-label="Post performance" className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <BarChart3 className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                        <h4 className="font-mono text-[11px] font-bold uppercase tracking-wider text-foreground">
                          Post Performance
                        </h4>
                        <Badge
                          variant="outline"
                          className="font-mono text-[9px] font-bold uppercase tracking-wider rounded-none px-1.5 py-0.5"
                        >
                          {activePost.content?.analytics?.source || 'unsynced'}
                        </Badge>
                      </div>

                      {onSyncPostAnalytics && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={syncingPostId === activePost.id}
                          onClick={() => onSyncPostAnalytics(activePost.id)}
                          className="h-7 gap-1.5 px-2.5 rounded-none border border-border bg-card font-mono text-[10px] font-bold uppercase tracking-wider"
                        >
                          {syncingPostId === activePost.id ? (
                            <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                          ) : (
                            <RefreshCw className="h-3 w-3" aria-hidden="true" />
                          )}
                          Refresh
                        </Button>
                      )}
                    </div>

                    <div className="grid grid-cols-3 border border-border divide-x divide-y divide-border/15 bg-card">
                      {getPlatformPerformanceTiles(
                        activePost.platform,
                        activePost.content?.analytics
                      ).map((item) => (
                        <div key={item.label} className="p-3 space-y-1">
                          <div className="flex items-center justify-between font-mono text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                            <span>{item.label}</span>
                            {item.icon}
                          </div>
                          <p
                            className={cn(
                              'font-sans text-lg font-extrabold tabular-nums leading-none',
                              item.value === '—' || item.value === '0'
                                ? 'text-muted-foreground/60'
                                : 'text-foreground'
                            )}
                          >
                            {item.value}
                          </p>
                        </div>
                      ))}
                    </div>

                    {activePost.content?.analytics?.note && (
                      <p className="px-3 py-2 border border-border/30 bg-secondary/25 font-sans text-xs text-muted-foreground leading-relaxed">
                        {activePost.content.analytics.note}
                      </p>
                    )}

                    {activePost.content?.analytics?.fetchedAt && (
                      <p className="font-mono text-[10px] text-muted-foreground">
                        Last fetched {format(new Date(activePost.content.analytics.fetchedAt), 'PPP p')}
                      </p>
                    )}
                  </section>

                  {/* Caption Section */}
                  {activePost.content?.caption && (
                    <section className="space-y-2">
                      <div className="flex items-center justify-between">
                        <h4 className="font-mono text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                          Caption
                        </h4>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 px-2.5 text-[10px] gap-1 rounded-none border border-border font-mono font-bold uppercase tracking-wider"
                          onClick={() => handleCopyCaption(activePost.content.caption)}
                        >
                          {copied ? (
                            <Check className="h-3 w-3 text-foreground dark:text-primary" aria-hidden="true" />
                          ) : (
                            <Copy className="h-3 w-3" aria-hidden="true" />
                          )}
                          {copied ? 'Copied' : 'Copy'}
                        </Button>
                      </div>
                      <div className="p-3.5 bg-card border border-border/30 font-sans text-[13px] leading-relaxed whitespace-pre-wrap text-foreground">
                        {activePost.content.caption}
                      </div>
                    </section>
                  )}

                  {/* Hashtags Section */}
                  {activePost.content?.hashtags && activePost.content.hashtags.length > 0 && (
                    <section className="space-y-2">
                      <h4 className="font-mono text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                        Hashtags
                      </h4>
                      <div className="flex flex-wrap gap-1.5">
                        {activePost.content.hashtags.map((tag, idx) => (
                          <Badge
                            key={idx}
                            variant="secondary"
                            className="text-[11px] font-mono rounded-none border border-border/40"
                          >
                            {tag.startsWith('#') ? tag : `#${tag}`}
                          </Badge>
                        ))}
                      </div>
                    </section>
                  )}

                  {/* Publishing Info Metadata */}
                  <section className="p-3.5 bg-secondary/20 border border-border/25 text-xs space-y-1.5 font-mono">
                    <div className="flex justify-between gap-4">
                      <span className="text-muted-foreground uppercase text-[10px]">Platform</span>
                      <span className="font-bold">{activePost.platform}</span>
                    </div>
                    <div className="flex justify-between gap-4">
                      <span className="text-muted-foreground uppercase text-[10px]">Format</span>
                      <span className="font-bold">{formatSlideLabel(activePost)}</span>
                    </div>
                    {activePost.publishedAt && (
                      <div className="flex justify-between gap-4">
                        <span className="text-muted-foreground uppercase text-[10px]">Published</span>
                        <span className="font-medium text-right">
                          {format(new Date(activePost.publishedAt), 'PPP p')}
                        </span>
                      </div>
                    )}
                    {activePost.content?.destinationUrl && (
                      <div className="flex justify-between gap-4">
                        <span className="text-muted-foreground uppercase text-[10px] shrink-0">
                          Destination URL
                        </span>
                        <a
                          href={activePost.content.destinationUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="text-primary underline truncate"
                        >
                          {activePost.content.destinationUrl}
                        </a>
                      </div>
                    )}
                    {activeExternalUrl && (
                      <div className="sm:hidden pt-1.5 border-t border-border/20">
                        <a
                          href={activeExternalUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 font-bold text-primary underline"
                        >
                          <ExternalLink className="h-3 w-3" aria-hidden="true" />
                          Open Live Post
                        </a>
                      </div>
                    )}
                  </section>
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="px-5 py-3 border-t border-border flex justify-end gap-2 bg-card shrink-0">
              {activePost.status === 'FAILED' && (
                <Button
                  variant="outline"
                  size="sm"
                  className="rounded-none border border-destructive text-destructive font-mono text-xs font-bold uppercase tracking-wider"
                  onClick={() => {
                    onRetryPublish(activePost.id);
                    setSelectedPost(null);
                  }}
                >
                  <RefreshCw className="h-3.5 w-3.5 mr-1.5" aria-hidden="true" />
                  Retry Publishing
                </Button>
              )}
              <Button
                size="sm"
                className="rounded-none border border-border bg-foreground text-background font-mono text-xs font-bold uppercase tracking-wider"
                onClick={() => setSelectedPost(null)}
              >
                Done
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
