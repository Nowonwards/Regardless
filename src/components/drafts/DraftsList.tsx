'use client';

import { useState, useMemo, useEffect, useRef } from 'react';
import {
  Filter,
  Search,
  Plus,
  LayoutGrid,
  List,
  X,
  Calendar as CalendarIcon,
  ChevronRight,
  Clock,
  Video,
  Play,
  Instagram,
  Linkedin,
  Layers,
  Image as ImageIcon,
  Check,
  Trash2,
  AlertCircle,
  ShieldCheck,
  AlertTriangle,
  ShieldAlert,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { DraftPreview } from './DraftPreview';
import { Platform, PostStatus, PostWithRelations } from '@/types';
import { cn } from '@/lib/utils';
import { format } from 'date-fns';

interface PostWithRelationsExtended extends PostWithRelations {
  ideaTitle?: string;
}

interface DraftsListProps {
  posts: PostWithRelationsExtended[];
  initialPostId?: string | null;
  onRevise: (postId: string, feedback: string) => void | Promise<void>;
  onApprove: (postId: string) => void;
  onSchedule: (postId: string, date: Date) => void;
  onPublish?: (postId: string) => void;
  onDelete?: (postId: string) => void;
  onCreateNew?: () => void;
}

const STATUS_FILTERS: { value: PostStatus | 'all'; label: string }[] = [
  { value: 'all', label: 'All Drafts' },
  { value: 'DRAFTED', label: 'Drafted' },
  { value: 'IN_REVISION', label: 'In Revision' },
  { value: 'APPROVED', label: 'Approved' },
  { value: 'SCHEDULED', label: 'Scheduled' },
  { value: 'FAILED', label: 'Failed' },
];

const PLATFORM_FILTERS: { value: Platform | 'all'; label: string }[] = [
  { value: 'all', label: 'All Platforms' },
  { value: 'INSTAGRAM', label: 'Instagram' },
  { value: 'PINTEREST', label: 'Pinterest' },
  { value: 'LINKEDIN', label: 'LinkedIn' },
];

const SORT_OPTIONS: { value: string; label: string }[] = [
  { value: 'updated-desc', label: 'Recently Updated' },
  { value: 'updated-asc', label: 'Oldest First' },
  { value: 'title-asc', label: 'Title A-Z' },
  { value: 'title-desc', label: 'Title Z-A' },
];

const statusConfig: Record<PostStatus, { label: string; className: string; stripeClass: string }> = {
  IDEA: { label: 'Idea', className: 'badge-idea', stripeClass: 'bg-border/35' },
  SELECTED: { label: 'Selected', className: 'badge-selected', stripeClass: 'bg-border/35' },
  DRAFTED: { label: 'Drafted', className: 'badge-drafted', stripeClass: 'bg-border/35' },
  IN_REVISION: { label: 'In Revision', className: 'badge-in_revision', stripeClass: 'bg-highlight' },
  APPROVED: { label: 'Approved', className: 'badge-approved', stripeClass: 'bg-accent' },
  SCHEDULED: { label: 'Scheduled', className: 'badge-scheduled', stripeClass: 'bg-primary' },
  POSTED: { label: 'Published', className: 'badge-posted', stripeClass: 'bg-foreground' },
  FAILED: { label: 'Failed', className: 'badge-failed', stripeClass: 'bg-destructive' },
};

const platformBadgeConfig: Record<Platform, { label: string; className: string; icon: React.ReactNode }> = {
  INSTAGRAM: {
    label: 'Instagram',
    className: 'badge-instagram',
    icon: <Instagram className="h-3.5 w-3.5 shrink-0" />,
  },
  PINTEREST: {
    label: 'Pinterest',
    className: 'badge-pinterest',
    icon: (
      <span className="inline-flex items-center justify-center w-3.5 h-3.5 border border-current font-mono font-bold text-[9px] leading-none shrink-0">
        P
      </span>
    ),
  },
  LINKEDIN: {
    label: 'LinkedIn',
    className: 'badge-linkedin',
    icon: <Linkedin className="h-3.5 w-3.5 shrink-0" />,
  },
};

export function DraftsList({
  posts,
  initialPostId,
  onRevise,
  onApprove,
  onSchedule,
  onPublish,
  onDelete,
  onCreateNew,
}: DraftsListProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<PostStatus | 'all'>('all');
  const [platformFilter, setPlatformFilter] = useState<Platform | 'all'>('all');
  const [sortBy, setSortBy] = useState('updated-desc');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [selectedPost, setSelectedPost] = useState<PostWithRelationsExtended | null>(null);
  const [failedImageIds, setFailedImageIds] = useState<Record<string, boolean>>({});
  const consumedInitialPostIdRef = useRef<string | null>(null);

  const handleImageError = (postId: string) => {
    setFailedImageIds((prev) => (prev[postId] ? prev : { ...prev, [postId]: true }));
  };

  useEffect(() => {
    if (!initialPostId || consumedInitialPostIdRef.current === initialPostId) return;
    const match = posts.find((p) => p.id === initialPostId);
    if (match) {
      consumedInitialPostIdRef.current = initialPostId;
      setSelectedPost(match);
    }
  }, [initialPostId, posts]);

  const filteredPosts = useMemo(() => {
    let result = posts.filter((post) => {
      const matchesSearch =
        post.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (post.content?.caption && post.content.caption.toLowerCase().includes(searchQuery.toLowerCase())) ||
        (post.ideaTitle && post.ideaTitle.toLowerCase().includes(searchQuery.toLowerCase()));

      const matchesStatus = statusFilter === 'all' ? post.status !== 'POSTED' : post.status === statusFilter;
      const matchesPlatform = platformFilter === 'all' || post.platform === platformFilter;

      return matchesSearch && matchesStatus && matchesPlatform;
    });

    result.sort((a, b) => {
      switch (sortBy) {
        case 'updated-desc':
          return new Date(b.updatedAt || 0).getTime() - new Date(a.updatedAt || 0).getTime();
        case 'updated-asc':
          return new Date(a.updatedAt || 0).getTime() - new Date(b.updatedAt || 0).getTime();
        case 'title-asc':
          return a.title.localeCompare(b.title);
        case 'title-desc':
          return b.title.localeCompare(a.title);
        default:
          return 0;
      }
    });

    return result;
  }, [posts, searchQuery, statusFilter, platformFilter, sortBy]);

  const platformCounts = useMemo(() => {
    const counts: Record<Platform | 'all', number> = {
      all: posts.filter((p) => p.status !== 'POSTED').length,
      INSTAGRAM: 0,
      LINKEDIN: 0,
      PINTEREST: 0,
    };
    posts.forEach((p) => {
      if (p.status !== 'POSTED' && p.platform in counts) {
        counts[p.platform] += 1;
      }
    });
    return counts;
  }, [posts]);

  const filterCount = (statusFilter !== 'all' ? 1 : 0) + (platformFilter !== 'all' ? 1 : 0) + (searchQuery ? 1 : 0);

  if (selectedPost) {
    const currentPost = posts.find((p) => p.id === selectedPost.id) || selectedPost;
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <Button variant="ghost" size="sm" onClick={() => setSelectedPost(null)}>
            ← Back to all drafts
          </Button>
        </div>
        <DraftPreview
          post={{
            id: currentPost.id,
            platform: currentPost.platform,
            title: currentPost.title,
            status: currentPost.status,
            content: currentPost.content,
            scheduledAt: currentPost.scheduledAt,
            currentVersion: currentPost.currentVersion,
            versions: currentPost.versions || [],
            ideaTitle: currentPost.ideaTitle,
          }}
          onRevise={onRevise}
          onApprove={onApprove}
          onSchedule={onSchedule}
          onPublish={async (id) => {
            if (onPublish) {
              await onPublish(id);
              setSelectedPost(null);
            }
          }}
          onDelete={(id) => {
            setSelectedPost(null);
            onDelete?.(id);
          }}
        />
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col space-y-4">
      {/* 1-click platform queue tabs */}
      <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Filter drafts by platform">
        {PLATFORM_FILTERS.map((tab) => {
          const isActive = platformFilter === tab.value;
          return (
            <button
              key={tab.value}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setPlatformFilter(tab.value)}
              className={cn(
                'inline-flex items-center gap-1.5 px-3 py-1.5 border-2 font-mono text-xs font-bold uppercase tracking-wider transition-none',
                isActive
                  ? 'bg-foreground text-background border-border'
                  : 'bg-card text-foreground border-border hover:bg-muted'
              )}
            >
              <span>{tab.label}</span>
              <span
                className={cn(
                  'tabular-nums text-[10px] px-1 py-0.5 border leading-none',
                  isActive ? 'border-background/40 text-background' : 'border-border text-muted-foreground'
                )}
              >
                {platformCounts[tab.value] ?? 0}
              </span>
            </button>
          );
        })}
      </div>

      <div className="flex flex-col gap-3 border-b-2 border-border pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <Badge variant="outline" className="text-xs font-mono gap-1 tabular-nums">
            <span>{filteredPosts.length}</span>
            <span className="text-muted-foreground">of {posts.length}</span>
          </Badge>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-auto">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search drafts..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="h-9 w-full pl-9 text-sm sm:w-64"
              onKeyDown={(e) => e.key === 'Escape' && setSearchQuery('')}
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-muted-foreground hover:text-foreground"
                aria-label="Clear search"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <Select value={statusFilter} onValueChange={(val) => setStatusFilter(val as PostStatus | 'all')}>
            <SelectTrigger className="h-9 w-[145px] text-sm">
              <SelectValue placeholder="All Statuses" />
            </SelectTrigger>
            <SelectContent>
              {STATUS_FILTERS.map((filter) => (
                <SelectItem key={filter.value} value={filter.value}>
                  {filter.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={platformFilter} onValueChange={(val) => setPlatformFilter(val as Platform | 'all')}>
            <SelectTrigger className="h-9 w-[155px] text-sm">
              <SelectValue placeholder="All Platforms" />
            </SelectTrigger>
            <SelectContent>
              {PLATFORM_FILTERS.map((filter) => (
                <SelectItem key={filter.value} value={filter.value}>
                  {filter.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={sortBy} onValueChange={setSortBy}>
            <SelectTrigger className="h-9 w-[178px] text-sm">
              <SelectValue placeholder="Sort" />
            </SelectTrigger>
            <SelectContent>
              {SORT_OPTIONS.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <div className="flex h-9 items-center rounded-none border-2 border-border bg-surface p-0.5">
            <Button
              variant="ghost"
              size="sm"
              className={cn(
                'h-7 px-2.5 rounded-none font-mono text-xs font-semibold',
                viewMode === 'grid' ? 'bg-primary text-primary-foreground border border-primary' : 'text-muted-foreground hover:text-foreground'
              )}
              onClick={() => setViewMode('grid')}
              aria-label="Grid view"
              aria-pressed={viewMode === 'grid'}
            >
              <LayoutGrid className="h-4 w-4" />
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className={cn(
                'h-7 px-2.5 rounded-none font-mono text-xs font-semibold',
                viewMode === 'list' ? 'bg-primary text-primary-foreground border border-primary' : 'text-muted-foreground hover:text-foreground'
              )}
              onClick={() => setViewMode('list')}
              aria-label="List view"
              aria-pressed={viewMode === 'list'}
            >
              <List className="h-4 w-4" />
            </Button>
          </div>

          {filterCount > 0 && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setSearchQuery('');
                setStatusFilter('all');
                setPlatformFilter('all');
              }}
              className="text-xs text-muted-foreground hover:text-foreground h-9"
            >
              <X className="h-3 w-3 mr-1" />
              Clear
            </Button>
          )}

          {onCreateNew && (
            <Button onClick={onCreateNew} size="sm" className="h-9">
              <Plus className="h-4 w-4 mr-1" />
              New Draft
            </Button>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-auto">
        {filteredPosts.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center text-muted-foreground border border-border rounded-none bg-card">
            <Filter className="h-10 w-10 mb-3 text-muted-foreground" />
            <h3 className="font-display text-lg font-bold mb-1 text-foreground">
              {searchQuery || statusFilter !== 'all' || platformFilter !== 'all'
                ? 'No drafts match your filters'
                : 'No drafts yet'}
            </h3>
            <p className="text-xs font-mono text-muted-foreground max-w-sm mb-4">
              {searchQuery || statusFilter !== 'all' || platformFilter !== 'all'
                ? 'Try adjusting your filters or search terms.'
                : 'Generate drafts from your ideation sessions to get started.'}
            </p>
            {filterCount > 0 ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setSearchQuery('');
                  setStatusFilter('all');
                  setPlatformFilter('all');
                }}
              >
                <X className="h-3 w-3 mr-1" />
                Clear all filters
              </Button>
            ) : onCreateNew ? (
              <Button size="sm" onClick={onCreateNew}>
                <Plus className="h-4 w-4 mr-1" />
                New Draft
              </Button>
            ) : null}
          </div>
        ) : viewMode === 'grid' ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-5 pt-1 px-1.5 pb-6">
            {filteredPosts.map((post) => {
              const firstSlide = post.content?.slides?.[0];
              const slideCount = post.content?.slides?.length || 1;
              const status = statusConfig[post.status] || statusConfig.DRAFTED;
              const platform = platformBadgeConfig[post.platform] || platformBadgeConfig.INSTAGRAM;
              const isVideo = post.content?.format === 'video' || Boolean(post.content?.reel);
              const isSingleImage = post.content?.format === 'single-image' || (!isVideo && slideCount <= 1);
              const durationSec = post.content?.reel?.durationSeconds || 45;
              const hasValidImage = Boolean(firstSlide?.imageUrl) && !failedImageIds[post.id];
              const hashtags = Array.isArray(post.content?.hashtags) ? post.content.hashtags.filter(Boolean) : [];
              const visibleTags = hashtags.slice(0, 2);
              const extraTagsCount = Math.max(0, hashtags.length - visibleTags.length);
              const canQuickApprove = post.status === 'DRAFTED' || post.status === 'IN_REVISION';
              const isFailed = post.status === 'FAILED';
              const tickCount = Math.min(slideCount, 6);

              return (
                <article
                  key={post.id}
                  onClick={() => setSelectedPost(post)}
                  className="cursor-pointer overflow-hidden rounded-none border-2 border-border bg-card shadow-[2px_2px_0_0_var(--border)] transition-all duration-100 hover:-translate-x-[2px] hover:-translate-y-[2px] hover:shadow-[6px_6px_0_0_var(--border)] active:translate-x-0 active:translate-y-0 active:shadow-[1px_1px_0_0_var(--border)] group flex flex-col"
                >
                  {/* 4px top status stripe */}
                  <div className={cn('h-1 w-full shrink-0', status.stripeClass)} aria-hidden="true" />

                  {/* Header strip */}
                  <div className="px-3.5 py-2 border-b-2 border-border bg-surface flex items-center justify-between gap-2 shrink-0">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-mono font-bold uppercase tracking-wider text-foreground min-w-0">
                      {platform.icon}
                      <span className="truncate">{platform.label}</span>
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {post.content?.critique && (
                        <span
                          title={`Fact-check score: ${post.content.critique.overallScore}/100 (${post.content.critique.verdict})`}
                          className={cn(
                            'inline-flex items-center gap-0.5 text-[10px] font-mono font-bold tabular-nums px-1.5 py-0.5 border leading-none',
                            post.content.critique.verdict === 'PASS'
                              ? 'border-emerald-600/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                              : post.content.critique.verdict === 'HIGH_RISK'
                                ? 'border-destructive/50 bg-destructive/10 text-destructive'
                                : 'border-amber-600/40 bg-amber-500/10 text-amber-700 dark:text-amber-400'
                          )}
                        >
                          {post.content.critique.verdict === 'PASS' ? (
                            <ShieldCheck className="h-2.5 w-2.5" />
                          ) : post.content.critique.verdict === 'HIGH_RISK' ? (
                            <ShieldAlert className="h-2.5 w-2.5" />
                          ) : (
                            <AlertTriangle className="h-2.5 w-2.5" />
                          )}
                          {post.content.critique.overallScore}
                        </span>
                      )}
                      {post.currentVersion > 1 && (
                        <span className="text-[10px] font-mono font-bold tabular-nums text-muted-foreground bg-muted border border-border px-1.5 py-0.5 leading-none">
                          v{post.currentVersion}
                        </span>
                      )}
                      <Badge
                        variant="outline"
                        className={cn(
                          'text-[10px] font-mono font-bold uppercase px-2 py-0.5 leading-none rounded-none border whitespace-nowrap',
                          status.className
                        )}
                      >
                        {status.label}
                      </Badge>
                    </div>
                  </div>

                  {/* Full-bleed 16:10 media stage */}
                  <div className="relative w-full aspect-[16/10] bg-[#0E0E11] border-b-2 border-border overflow-hidden shrink-0 group/thumb">
                    {hasValidImage ? (
                      <>
                        <img
                          src={firstSlide!.imageUrl}
                          alt={firstSlide?.headline || post.title}
                          className="w-full h-full object-cover transition-transform duration-150 group-hover:scale-[1.03]"
                          loading="lazy"
                          onError={() => handleImageError(post.id)}
                        />
                        <div
                          className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/70 via-black/15 to-transparent pointer-events-none"
                          aria-hidden="true"
                        />
                      </>
                    ) : (
                      <div className="w-full h-full flex flex-col justify-between p-4 bg-card text-foreground bg-[radial-gradient(var(--border)_0.75px,transparent_0.75px)] [background-size:14px_14px]">
                        <div className="flex items-center justify-between gap-2">
                          <span className="block w-8 h-1 bg-primary" aria-hidden="true" />
                          <span className="inline-flex items-center gap-1 font-mono text-[10px] font-bold uppercase tracking-wider text-muted-foreground bg-card/90 px-1.5 py-0.5 border border-border">
                            {isVideo ? <Video className="h-3 w-3" /> : isSingleImage ? <ImageIcon className="h-3 w-3" /> : <Layers className="h-3 w-3" />}
                            {isVideo ? 'Reel' : isSingleImage ? 'Image' : 'Carousel'}
                          </span>
                        </div>
                        <p className="font-sans text-sm font-extrabold leading-snug tracking-tight line-clamp-3 bg-card/90 px-2 py-1 border border-border/60 w-fit max-w-full">
                          {firstSlide?.headline || post.title}
                        </p>
                      </div>
                    )}

                    {/* Play Button Overlay for Reels */}
                    {isVideo && (
                      <div className="absolute inset-0 flex items-center justify-center bg-black/25 group-hover/thumb:bg-black/10 transition-colors pointer-events-none">
                        <div className="w-11 h-11 rounded-none bg-primary text-primary-foreground border-2 border-[#0B0B0C] flex items-center justify-center shadow-[3px_3px_0_0_#0B0B0C] transform group-hover/thumb:scale-105 transition-transform">
                          <Play className="h-4 w-4 fill-current ml-0.5" />
                        </div>
                      </div>
                    )}

                    {/* Carousel slide-tick progress indicator */}
                    {!isVideo && !isSingleImage && slideCount > 1 && (
                      <div className="absolute bottom-2.5 left-2.5 flex items-center gap-1" aria-hidden="true">
                        {Array.from({ length: tickCount }).map((_, idx) => (
                          <span
                            key={idx}
                            className={cn(
                              'h-1 block',
                              idx === 0 ? 'w-4 bg-primary' : 'w-2.5 bg-white/45'
                            )}
                          />
                        ))}
                      </div>
                    )}

                    {/* Slide Count / Reel Format Overlay Pill */}
                    <div className="absolute bottom-2 right-2 bg-[#0B0B0C]/90 border border-white/20 text-white text-[10px] font-mono font-semibold px-2 py-0.5 rounded-none flex items-center gap-1.5 tabular-nums">
                      {isVideo ? (
                        <>
                          <Video className="h-3 w-3 text-primary" />
                          <span>Reel · {durationSec}s</span>
                        </>
                      ) : isSingleImage ? (
                        <>
                          <ImageIcon className="h-3 w-3 text-white/75" />
                          <span>1 slide · Image</span>
                        </>
                      ) : (
                        <>
                          <Layers className="h-3 w-3 text-white/75" />
                          <span>{slideCount} slides · Carousel</span>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Body */}
                  <div className="p-4 flex-1 flex flex-col gap-2">
                    <h3 className="font-sans font-extrabold text-[15px] text-foreground leading-snug tracking-tight">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedPost(post);
                        }}
                        className="text-left w-full line-clamp-2 group-hover:text-primary transition-colors focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2"
                      >
                        {post.title}
                      </button>
                    </h3>
                    <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed font-sans">
                      {post.content?.caption || <span className="italic opacity-60">No caption provided</span>}
                    </p>

                    {/* Compact hashtag chips */}
                    {visibleTags.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1 pt-0.5">
                        {visibleTags.map((tag, idx) => (
                          <span
                            key={`${post.id}-tag-${idx}`}
                            className="font-mono text-[10px] px-1.5 py-0.5 border border-border/60 bg-surface text-muted-foreground truncate max-w-[110px]"
                          >
                            {tag.startsWith('#') ? tag : `#${tag}`}
                          </span>
                        ))}
                        {extraTagsCount > 0 && (
                          <span className="font-mono text-[10px] px-1.5 py-0.5 border border-border/60 bg-muted text-muted-foreground tabular-nums">
                            +{extraTagsCount}
                          </span>
                        )}
                      </div>
                    )}

                    {/* Inline failure callout */}
                    {isFailed && (
                      <div className="mt-auto pt-1">
                        <p className="border border-destructive bg-destructive/10 text-destructive px-2 py-1 text-[11px] font-mono flex items-center gap-1.5 leading-tight">
                          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                          <span className="truncate">{post.errorMessage || 'Publish failed — inspect to retry'}</span>
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Action Footer */}
                  <div className="px-3.5 py-2.5 border-t-2 border-border bg-surface/70 flex items-center justify-between gap-2 text-[11px] font-mono shrink-0">
                    {post.scheduledAt ? (
                      <span className="flex items-center gap-1.5 min-w-0 truncate whitespace-nowrap tabular-nums text-foreground font-semibold">
                        <CalendarIcon className="h-3 w-3 shrink-0" />
                        <span className="truncate">{format(new Date(post.scheduledAt), 'MMM d, h:mm a')}</span>
                      </span>
                    ) : (
                      <span className="flex items-center gap-1.5 min-w-0 truncate whitespace-nowrap tabular-nums text-muted-foreground">
                        <Clock className="h-3 w-3 shrink-0" />
                        <span className="truncate">{format(new Date(post.updatedAt || new Date()), 'MMM d, yyyy')}</span>
                      </span>
                    )}

                    <div className="shrink-0 flex items-center gap-1.5">
                      {canQuickApprove && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onApprove(post.id);
                          }}
                          title="Quick approve"
                          aria-label={`Approve ${post.title}`}
                          className="h-6 w-6 inline-flex items-center justify-center border border-border bg-card text-foreground hover:bg-accent hover:text-accent-foreground transition-colors focus-visible:outline-2 focus-visible:outline-accent"
                        >
                          <Check className="h-3.5 w-3.5" />
                        </button>
                      )}
                      {onDelete && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDelete(post.id);
                          }}
                          title="Delete draft"
                          aria-label={`Delete ${post.title}`}
                          className="h-6 w-6 inline-flex items-center justify-center border border-border bg-card text-muted-foreground hover:bg-destructive hover:text-destructive-foreground hover:border-destructive transition-colors focus-visible:outline-2 focus-visible:outline-accent"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <span className="inline-flex items-center gap-0.5 pl-1 whitespace-nowrap shrink-0 text-foreground group-hover:text-primary font-bold uppercase tracking-wider">
                        <span>Inspect</span>
                        <ChevronRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                      </span>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="space-y-3 pt-1 px-1.5 pb-6">
            {filteredPosts.map((post) => {
              const firstSlide = post.content?.slides?.[0];
              const status = statusConfig[post.status] || statusConfig.DRAFTED;
              const platform = platformBadgeConfig[post.platform] || platformBadgeConfig.INSTAGRAM;
              const slideCount = post.content?.slides?.length || 1;
              const isVideo = post.content?.format === 'video' || Boolean(post.content?.reel);
              const hasValidImage = Boolean(firstSlide?.imageUrl) && !failedImageIds[post.id];
              const canQuickApprove = post.status === 'DRAFTED' || post.status === 'IN_REVISION';
              const isFailed = post.status === 'FAILED';

              return (
                <article
                  key={post.id}
                  onClick={() => setSelectedPost(post)}
                  className="cursor-pointer rounded-none border-2 border-border bg-card shadow-[2px_2px_0_0_var(--border)] hover:shadow-[4px_4px_0_0_var(--border)] hover:-translate-x-[1px] hover:-translate-y-[1px] transition-all duration-100 group flex overflow-hidden"
                >
                  {/* 4px left status stripe */}
                  <div className={cn('w-1 shrink-0', status.stripeClass)} aria-hidden="true" />

                  <div className="flex-1 min-w-0 p-3 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="relative h-[54px] w-[72px] shrink-0 overflow-hidden border-2 border-border bg-[#0E0E11] flex items-center justify-center">
                        {hasValidImage ? (
                          <img
                            src={firstSlide!.imageUrl}
                            alt={firstSlide?.headline || post.title}
                            className="h-full w-full object-cover"
                            loading="lazy"
                            onError={() => handleImageError(post.id)}
                          />
                        ) : isVideo ? (
                          <Video className="h-5 w-5 text-white/70" />
                        ) : (
                          <ImageIcon className="h-5 w-5 text-white/70" />
                        )}
                        {isVideo && (
                          <span
                            className="absolute inset-0 flex items-center justify-center bg-black/25 pointer-events-none"
                            aria-hidden="true"
                          >
                            <span className="h-6 w-6 bg-primary text-primary-foreground border border-[#0B0B0C] flex items-center justify-center">
                              <Play className="h-3 w-3 fill-current ml-0.5" />
                            </span>
                          </span>
                        )}
                      </div>

                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="inline-flex items-center gap-1 text-[10px] font-mono font-bold uppercase tracking-wider text-muted-foreground shrink-0">
                            {platform.icon}
                            <span>{platform.label}</span>
                          </span>
                          <h3 className="font-sans font-extrabold text-sm min-w-0 truncate">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedPost(post);
                              }}
                              className="text-left truncate max-w-full text-foreground group-hover:text-primary transition-colors focus-visible:outline-2 focus-visible:outline-accent"
                            >
                              {post.title}
                            </button>
                          </h3>
                        </div>
                        <p className="text-xs text-muted-foreground truncate max-w-xl">
                          {post.content?.caption || 'No caption'}
                        </p>
                        {isFailed && (
                          <p className="text-[11px] font-mono text-destructive truncate flex items-center gap-1">
                            <AlertCircle className="h-3 w-3 shrink-0" />
                            <span className="truncate">{post.errorMessage || 'Publish failed — inspect to retry'}</span>
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 text-xs text-muted-foreground shrink-0">
                      <span className="font-mono font-medium text-[11px] tabular-nums whitespace-nowrap bg-surface border border-border px-2 py-0.5 rounded-none hidden sm:inline">
                        {isVideo ? 'Reel' : `${slideCount} slide${slideCount > 1 ? 's' : ''}`}
                      </span>
                      <Badge className={cn('font-mono font-bold text-[10px] px-2 py-0.5 rounded-none border whitespace-nowrap', status.className)} variant="outline">
                        {status.label}
                      </Badge>
                      {post.scheduledAt && (
                        <span className="items-center gap-1 hidden md:inline-flex whitespace-nowrap tabular-nums text-[11px] font-mono text-foreground font-medium">
                          <CalendarIcon className="h-3 w-3 shrink-0" />
                          {format(new Date(post.scheduledAt), 'MMM d, h:mm a')}
                        </span>
                      )}
                      {canQuickApprove && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onApprove(post.id);
                          }}
                          title="Quick approve"
                          aria-label={`Approve ${post.title}`}
                          className="h-7 w-7 inline-flex items-center justify-center border border-border bg-card text-foreground hover:bg-accent hover:text-accent-foreground transition-colors focus-visible:outline-2 focus-visible:outline-accent"
                        >
                          <Check className="h-3.5 w-3.5" />
                        </button>
                      )}
                      {onDelete && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDelete(post.id);
                          }}
                          title="Delete draft"
                          aria-label={`Delete ${post.title}`}
                          className="h-7 w-7 inline-flex items-center justify-center border border-border bg-card text-muted-foreground hover:bg-destructive hover:text-destructive-foreground hover:border-destructive transition-colors focus-visible:outline-2 focus-visible:outline-accent"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground group-hover:text-primary group-hover:translate-x-0.5 transition-all" />
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
