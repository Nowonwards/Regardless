'use client';

import { useState } from 'react';
import { format, isPast } from 'date-fns';
import {
  Plus,
  Search,
  Instagram as InstagramIcon,
  Linkedin as LinkedinIcon,
  MoreHorizontal,
  Layers,
  Clock,
  ExternalLink,
  Send,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Calendar,
} from 'lucide-react';
import {
  getKanbanTimelineBounds,
  isCurrentKanbanPeriod,
  KanbanTimelineRange,
  matchesKanbanTimeline,
  shiftKanbanAnchorDate,
} from '@/lib/kanban-timeline';
import {
  DragEndEvent,
  DragStartEvent,
  PointerSensor,
  useSensor,
  useSensors,
  useDroppable,
  DragOverlay,
  KeyboardSensor,
  DndContext,
  closestCorners,
} from '@dnd-kit/core';
import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { SlideOver } from '@/components/ui/slide-over';
import { cn } from '@/lib/utils';
import { Platform, PostWithRelations, PostStatus, KanbanColumn } from '@/types';
import { TooltipProvider } from '@/components/ui/tooltip';

const KANBAN_STATUSES: PostStatus[] = [
  'IDEA',
  'SELECTED',
  'DRAFTED',
  'IN_REVISION',
  'APPROVED',
  'SCHEDULED',
  'POSTED',
  'FAILED',
];

const STATUS_CONFIG: Record<PostStatus, { title: string; dot: string; pill: string }> = {
  IDEA: { title: 'IDEA', dot: 'bg-muted text-muted-foreground', pill: 'badge-drafted' },
  SELECTED: { title: 'SELECTED', dot: 'bg-muted text-muted-foreground', pill: 'badge-drafted' },
  DRAFTED: { title: 'DRAFTED', dot: 'bg-muted text-muted-foreground', pill: 'badge-drafted' },
  IN_REVISION: { title: 'IN REVISION', dot: 'bg-highlight text-highlight-foreground', pill: 'badge-in_revision' },
  APPROVED: { title: 'APPROVED', dot: 'bg-accent text-accent-foreground', pill: 'badge-approved' },
  SCHEDULED: { title: 'SCHEDULED', dot: 'bg-primary text-primary-foreground', pill: 'badge-scheduled' },
  POSTED: { title: 'POSTED', dot: 'bg-foreground text-background', pill: 'badge-posted' },
  FAILED: { title: 'FAILED', dot: 'bg-destructive text-destructive-foreground', pill: 'badge-failed' },
};

const PLATFORM_CONFIG: Record<Platform, { name: string; pill: string; icon: React.ReactNode }> = {
  INSTAGRAM: {
    name: 'Instagram',
    pill: 'badge-instagram',
    icon: <InstagramIcon className="h-3 w-3" />,
  },
  PINTEREST: {
    name: 'Pinterest',
    pill: 'badge-pinterest',
    icon: <span className="inline-flex items-center justify-center w-3 h-3 border border-current font-mono font-bold text-[8px] leading-none">P</span>,
  },
  LINKEDIN: {
    name: 'LinkedIn',
    pill: 'badge-linkedin',
    icon: <LinkedinIcon className="h-3 w-3" />,
  },
};

interface KanbanCardProps {
  post: PostWithRelations;
  onClick: (post: PostWithRelations) => void;
}

function KanbanCard({ post, onClick }: KanbanCardProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: post.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.35 : 1,
  };

  const isOverdue = post.scheduledAt && isPast(new Date(post.scheduledAt)) && post.status !== 'POSTED';

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={cn(
        'group relative bg-card border border-border rounded-none p-3 hover:shadow-[4px_4px_0_0_var(--border)] transition-all duration-100 cursor-grab active:cursor-grabbing text-left space-y-2',
        isDragging && 'scale-[1.02] ring-2 ring-primary z-50 shadow-[4px_4px_0_0_var(--border)]'
      )}
      {...attributes}
      {...listeners}
      onClick={() => onClick(post)}
    >
      <div className="flex items-start justify-between gap-1.5">
        <h4 className="font-sans font-bold text-xs text-foreground leading-snug line-clamp-2">
          {post.title}
        </h4>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onClick(post);
          }}
          className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100 p-1 rounded-none text-muted-foreground hover:text-foreground hover:bg-muted transition-none shrink-0"
          aria-label="Inspect card"
        >
          <MoreHorizontal className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="flex items-center flex-wrap gap-1.5">
        <Badge variant="outline" className={cn('text-[10px] font-mono font-bold uppercase tracking-wider px-1.5 py-0 h-4.5 flex items-center gap-1 rounded-none border', PLATFORM_CONFIG[post.platform].pill)}>
          {PLATFORM_CONFIG[post.platform].icon}
          {PLATFORM_CONFIG[post.platform].name}
        </Badge>

        <div className="flex items-center gap-1 text-[10px] font-mono font-bold text-muted-foreground bg-muted px-1.5 py-0.5 rounded-none border border-border">
          <Layers className="h-3 w-3" />
          <span>{post.content?.slides?.length || 1}</span>
        </div>

        {post.scheduledAt && (
          <Badge
            variant="outline"
            className={cn(
              'text-[10px] font-mono font-bold px-1.5 py-0 h-4.5 flex items-center gap-1 rounded-none border',
              isOverdue
                ? 'bg-destructive text-destructive-foreground border-destructive'
                : 'bg-muted text-foreground border-border'
            )}
          >
            <Clock className="h-2.5 w-2.5" />
            {format(new Date(post.scheduledAt), 'MMM d')}
          </Badge>
        )}
      </div>

      {post.status === 'FAILED' && post.errorMessage && (
        <p className="text-[10px] font-mono text-destructive bg-card p-1.5 rounded-none border border-destructive line-clamp-2 font-bold">
          {post.errorMessage}
        </p>
      )}
    </div>
  );
}

interface KanbanColumnProps {
  column: KanbanColumn;
  onPostClick: (post: PostWithRelations) => void;
  onMovePost: (postId: string, newStatus: PostStatus) => void;
  onCreatePost?: (status: PostStatus) => void;
}

function KanbanColumnComponent({ column, onPostClick, onCreatePost }: KanbanColumnProps) {
  const statusConfig = STATUS_CONFIG[column.id as PostStatus];
  const { setNodeRef, isOver } = useDroppable({ id: column.id });

  return (
    <div className="flex flex-col h-full min-h-0 min-w-[280px] max-w-[280px] rounded-none border border-border bg-card overflow-hidden">
      {/* Column Header */}
      <div className="sticky top-0 z-10 flex items-center justify-between border-b border-border px-3.5 py-2.5 bg-card">
        <div className="flex items-center gap-2">
          <span className={cn('px-1.5 py-0.5 text-[10px] font-mono font-bold border border-border', statusConfig.dot)}>
            {statusConfig.title}
          </span>
          <span className="text-[11px] font-mono font-bold tabular-nums text-muted-foreground bg-muted px-1.5 py-0.5 rounded-none border border-border">
            {column.posts.length}
          </span>
        </div>

        {onCreatePost && (
          <Button
            variant="ghost"
            size="icon"
            onClick={() => onCreatePost(column.id as PostStatus)}
            className="h-6 w-6 rounded-none border border-border text-muted-foreground hover:text-foreground"
            aria-label={`Add card to ${statusConfig.title}`}
          >
            <Plus className="h-3.5 w-3.5" />
          </Button>
        )}
      </div>

      {/* Cards Container */}
      <div
        ref={setNodeRef}
        className={cn(
          'p-2 flex-1 overflow-y-auto bg-background/50 transition-colors',
          isOver && 'bg-primary/10 ring-2 ring-inset ring-primary'
        )}
      >
        <SortableContext
          items={column.posts.map((p) => p.id)}
          strategy={verticalListSortingStrategy}
        >
          <div className="space-y-2 min-h-[160px]">
            {column.posts.length === 0 ? (
              <div className="h-24 border border-dashed border-border rounded-none flex flex-col items-center justify-center text-muted-foreground text-[11px] font-mono uppercase font-bold">
                <span>Empty stage</span>
              </div>
            ) : (
              column.posts.map((post) => (
                <KanbanCard key={post.id} post={post} onClick={onPostClick} />
              ))
            )}
          </div>
        </SortableContext>
      </div>
    </div>
  );
}

export function KanbanBoard({
  posts,
  onPostClick,
  onMovePost,
  onCreatePost,
}: {
  posts: PostWithRelations[];
  onPostClick: (post: PostWithRelations) => void;
  onMovePost: (postId: string, newStatus: PostStatus) => void;
  onCreatePost?: (status: PostStatus) => void;
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [platformFilter, setPlatformFilter] = useState<Platform | 'all'>('all');
  const [timelineRange, setTimelineRange] = useState<KanbanTimelineRange>('week');
  const [anchorDate, setAnchorDate] = useState<Date>(() => new Date());
  const [inspectingPost, setInspectingPost] = useState<PostWithRelations | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8,
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const timelineBounds = getKanbanTimelineBounds(timelineRange, anchorDate);
  const isCurrentPeriod = isCurrentKanbanPeriod(timelineRange, anchorDate);

  const filteredPosts = posts.filter((post) => {
    const matchesTimeline = matchesKanbanTimeline(post, timelineRange, anchorDate);
    const matchesSearch =
      post.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      post.content?.caption?.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesPlatform = platformFilter === 'all' || post.platform === platformFilter;
    return matchesTimeline && matchesSearch && matchesPlatform;
  });

  const columns: KanbanColumn[] = KANBAN_STATUSES.map((status) => ({
    id: status,
    title: STATUS_CONFIG[status].title,
    posts: filteredPosts.filter((p) => p.status === status),
  }));

  const handleDragStart = (event: DragStartEvent) => {
    setActiveId(event.active.id as string);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveId(null);

    if (over && active.id !== over.id) {
      const targetPost = posts.find((p) => p.id === over.id);
      const newStatus = targetPost ? targetPost.status : (over.id as PostStatus);

      if (KANBAN_STATUSES.includes(newStatus)) {
        onMovePost(active.id as string, newStatus);
      }
    }
  };

  return (
    <TooltipProvider>
      <div className="h-full flex flex-col space-y-3">
        {/* Top Timeline, Filter & Action Bar */}
        <div className="border-2 border-border bg-card rounded-none shrink-0 divide-y divide-border/20">
          <div className="flex flex-wrap items-center justify-between gap-2.5 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <div
                role="group"
                aria-label="Kanban timeline range"
                className="inline-flex border border-border bg-card"
              >
                {(
                  [
                    { id: 'day', label: 'Day' },
                    { id: 'week', label: 'Week' },
                    { id: 'month', label: 'Month' },
                    { id: 'all', label: 'All' },
                  ] as Array<{ id: KanbanTimelineRange; label: string }>
                ).map((item, idx) => (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={timelineRange === item.id}
                    onClick={() => {
                      setTimelineRange(item.id);
                      if (item.id !== 'all') {
                        setAnchorDate(new Date());
                      }
                    }}
                    className={cn(
                      'h-8 px-2.5 font-mono text-[11px] font-bold uppercase tracking-wider transition-colors',
                      idx < 3 && 'border-r border-border',
                      timelineRange === item.id
                        ? 'bg-foreground text-background'
                        : 'bg-card text-muted-foreground hover:text-foreground hover:bg-muted'
                    )}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              {timelineRange !== 'all' && timelineBounds && (
                <div className="inline-flex items-center border border-border bg-background">
                  <button
                    type="button"
                    aria-label="Previous period"
                    onClick={() =>
                      setAnchorDate((prev) => shiftKanbanAnchorDate(timelineRange, prev, -1))
                    }
                    className="h-8 w-8 inline-flex items-center justify-center border-r border-border hover:bg-muted text-foreground"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <span className="px-2.5 font-mono text-[11px] font-bold text-foreground inline-flex items-center gap-1.5 whitespace-nowrap">
                    <Calendar className="h-3 w-3 text-muted-foreground" aria-hidden="true" />
                    {timelineBounds.label}
                  </span>
                  <button
                    type="button"
                    aria-label="Next period"
                    onClick={() =>
                      setAnchorDate((prev) => shiftKanbanAnchorDate(timelineRange, prev, 1))
                    }
                    className="h-8 w-8 inline-flex items-center justify-center border-l border-border hover:bg-muted text-foreground"
                  >
                    <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              )}

              {timelineRange !== 'all' && !isCurrentPeriod && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setAnchorDate(new Date())}
                  className="h-8 px-2.5 rounded-none border border-border font-mono text-[10px] font-bold uppercase"
                >
                  Today
                </Button>
              )}

              <Badge variant="outline" className="text-[11px] font-mono font-bold tabular-nums rounded-none">
                {timelineRange === 'all'
                  ? `${filteredPosts.length} post${filteredPosts.length !== 1 ? 's' : ''}`
                  : `${filteredPosts.length} of ${posts.length} posts`}
              </Badge>

              {timelineRange !== 'all' && filteredPosts.length === 0 && posts.length > 0 && (
                <button
                  type="button"
                  onClick={() => setTimelineRange('all')}
                  className="font-mono text-[11px] font-bold text-primary hover:underline"
                >
                  Show all ({posts.length})
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-full sm:w-auto">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  placeholder="Filter posts..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="h-8 w-full pl-8 sm:w-48 text-xs rounded-none font-mono border border-border"
                />
              </div>

              <Select value={platformFilter} onValueChange={(val) => setPlatformFilter(val as Platform | 'all')}>
                <SelectTrigger className="w-[130px] h-8 text-xs font-mono rounded-none border border-border">
                  <SelectValue placeholder="All Platforms" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all" className="text-xs font-mono">All Platforms</SelectItem>
                  <SelectItem value="INSTAGRAM" className="text-xs font-mono">Instagram</SelectItem>
                  <SelectItem value="PINTEREST" className="text-xs font-mono">Pinterest</SelectItem>
                  <SelectItem value="LINKEDIN" className="text-xs font-mono">LinkedIn</SelectItem>
                </SelectContent>
              </Select>

              {onCreatePost && (
                <Button onClick={() => onCreatePost('DRAFTED')} size="sm" className="h-8 text-xs font-mono font-bold gap-1 rounded-none uppercase">
                  <Plus className="h-3.5 w-3.5" />
                  Add Post
                </Button>
              )}
            </div>
          </div>
        </div>

        {/* Board Horizontal Scroll Area */}
        <DndContext
          sensors={sensors}
          collisionDetection={closestCorners}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
        >
          <div className="flex-1 overflow-x-auto pb-4">
            <DragOverlay>
              {activeId ? (() => {
                const activePost = posts.find((p) => p.id === activeId);
                if (!activePost) return null;
                return (
                  <div className="w-[280px] bg-card border border-primary rounded-none p-3 shadow-[4px_4px_0_0_var(--border)]">
                    <h4 className="font-sans font-bold text-xs truncate">{activePost.title}</h4>
                    <div className="mt-1.5 flex items-center gap-1.5">
                      <Badge variant="outline" className={cn('text-[10px] font-mono px-1.5 py-0 h-4.5 rounded-none border', PLATFORM_CONFIG[activePost.platform].pill)}>
                        {PLATFORM_CONFIG[activePost.platform].icon}
                        <span className="ml-1">{activePost.platform}</span>
                      </Badge>
                    </div>
                  </div>
                );
              })() : null}
            </DragOverlay>

            <div className="flex gap-3 min-w-max h-full items-stretch">
              {columns.map((column) => (
                <KanbanColumnComponent
                  key={column.id}
                  column={column}
                  onPostClick={(post) => setInspectingPost(post)}
                  onMovePost={onMovePost}
                  onCreatePost={onCreatePost}
                />
              ))}
            </div>
          </div>
        </DndContext>

        {/* Slide-Over Detail Inspector */}
        <SlideOver
          open={!!inspectingPost}
          onClose={() => setInspectingPost(null)}
          title={
            inspectingPost ? (
              <div className="flex items-center gap-2">
                <Badge variant="outline" className={cn('text-xs font-mono font-bold border', PLATFORM_CONFIG[inspectingPost.platform].pill)}>
                  {PLATFORM_CONFIG[inspectingPost.platform].icon}
                  <span className="ml-1">{inspectingPost.platform}</span>
                </Badge>
                <Badge className={cn('text-xs font-mono font-bold border', STATUS_CONFIG[inspectingPost.status].pill)} variant="outline">
                  {STATUS_CONFIG[inspectingPost.status].title}
                </Badge>
              </div>
            ) : null
          }
          description={
            inspectingPost && (
              <span>
                {inspectingPost.publishedAt
                  ? `Published on ${format(new Date(inspectingPost.publishedAt), 'MMM d, yyyy • h:mm a')}`
                  : inspectingPost.scheduledAt
                  ? `Scheduled for ${format(new Date(inspectingPost.scheduledAt), 'MMM d, yyyy • h:mm a')}`
                  : `Updated on ${format(new Date(inspectingPost.updatedAt || new Date()), 'MMM d, yyyy')}`}
              </span>
            )
          }
          footer={
            inspectingPost && (
              <div className="flex items-center justify-between w-full">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    const post = inspectingPost;
                    setInspectingPost(null);
                    onPostClick(post);
                  }}
                  className="gap-1.5 rounded-none border border-border text-xs font-mono font-bold uppercase"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Open Full Studio
                </Button>

                <div className="flex items-center gap-2">
                  <Select
                    value={inspectingPost.status}
                    onValueChange={(newStatus) => {
                      onMovePost(inspectingPost.id, newStatus as PostStatus);
                      setInspectingPost({ ...inspectingPost, status: newStatus as PostStatus });
                    }}
                  >
                    <SelectTrigger className="h-8 text-xs font-mono rounded-none border border-border w-[140px]">
                      <SelectValue placeholder="Move Stage" />
                    </SelectTrigger>
                    <SelectContent>
                      {KANBAN_STATUSES.map((status) => (
                        <SelectItem key={status} value={status} className="text-xs font-mono font-bold uppercase">
                          {STATUS_CONFIG[status].title}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>

                  <Button
                    size="sm"
                    onClick={() => {
                      const post = inspectingPost;
                      setInspectingPost(null);
                      onPostClick(post);
                    }}
                    className="gap-1.5 rounded-none text-xs font-mono font-bold uppercase"
                  >
                    {inspectingPost.status === 'POSTED' ? (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        View History
                      </>
                    ) : (
                      <>
                        <Send className="h-3.5 w-3.5" />
                        Publish Actions
                      </>
                    )}
                  </Button>
                </div>
              </div>
            )
          }
        >
          {inspectingPost && (
            <div className="space-y-5">
              <div>
                <h3 className="font-sans text-lg font-extrabold text-foreground leading-snug">{inspectingPost.title}</h3>
              </div>

              {/* Carousel Slides */}
              {inspectingPost.content?.slides && inspectingPost.content.slides.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-mono font-bold text-muted-foreground uppercase tracking-wider">
                    Carousel Slides ({inspectingPost.content.slides.length})
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {inspectingPost.content.slides.map((s, idx) => (
                      <div key={idx} className="relative aspect-[4/5] rounded-none overflow-hidden border border-border bg-card">
                        {s.imageUrl ? (
                          <img src={s.imageUrl} alt={s.headline || `Slide ${idx + 1}`} className="w-full h-full object-cover" />
                        ) : (
                          <div className="p-2 flex flex-col justify-between h-full text-[10px]">
                            <span className="font-semibold">{s.headline}</span>
                            <span className="text-muted-foreground">{idx + 1}</span>
                          </div>
                        )}
                        <span className="absolute bottom-1 right-1 bg-black/90 text-white text-[9px] font-mono px-1 rounded-none border border-white/20">
                          {idx + 1}/{inspectingPost.content.slides.length}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Caption */}
              <div className="space-y-2">
                <div className="text-xs font-mono font-bold text-muted-foreground uppercase tracking-wider">Post Caption</div>
                <div className="p-3.5 rounded-none border border-border bg-card text-xs leading-relaxed whitespace-pre-wrap text-foreground font-mono">
                  {inspectingPost.content?.caption || 'No caption text'}
                </div>
              </div>

              {/* Hashtags */}
              {inspectingPost.content?.hashtags && inspectingPost.content.hashtags.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-mono font-bold text-muted-foreground uppercase tracking-wider">Hashtags</div>
                  <div className="flex flex-wrap gap-1.5">
                    {inspectingPost.content.hashtags.map((tag, idx) => (
                      <span key={idx} className="text-xs font-mono font-medium text-foreground bg-card border border-border px-2 py-0.5 rounded-none">
                        {tag.startsWith('#') ? tag : `#${tag}`}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </SlideOver>
      </div>
    </TooltipProvider>
  );
}
