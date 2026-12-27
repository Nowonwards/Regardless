'use client';

import { useState, useEffect } from 'react';
import {
  Loader2,
  Hash,
  MessageSquare,
  Check,
  Eye,
  FileText,
  Clock,
  RotateCcw,
  Trash2,
  Calendar,
  RefreshCw,
  Sparkles,
  Edit3,
  Send,
  Camera,
  Briefcase,
  Pin,
  Video,
  Download,
  Mic,
} from 'lucide-react';
import Image from 'next/image';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { Platform, PostContent, PostStatus } from '@/types';
import { CreativeDirection, parseCreativeDirection } from '@/lib/creative-direction';
import { ScheduleModal } from './ScheduleModal';
import { CreativeDirectionPanel } from './preview/CreativeDirectionPanel';
import { InstagramPreviewCard } from './preview/InstagramPreviewCard';
import { ReelActionControls, ReelPreviewCard } from './preview/ReelPreviewCard';
import { LinkedInPreviewCard, PinterestPreviewCard } from './preview/LinkedInPinterestPreview';
import { CaptionEditorCard } from './preview/CaptionEditorCard';

interface DraftPreviewProps {
  post: {
    id: string;
    platform: Platform;
    title: string;
    status: PostStatus;
    content: PostContent;
    scheduledAt?: Date | string | null;
    currentVersion: number;
    versions: Array<{ version: number; content: PostContent; feedback?: string | null; createdAt: Date | string }>;
    ideaTitle?: string;
  };
  onRevise: (postId: string, feedback: string) => void;
  onApprove: (postId: string) => void;
  onSchedule: (postId: string, date: Date) => void;
  onPublish?: (postId: string) => void;
  onDelete?: (postId: string) => void;
}

const PLATFORM_COLORS: Record<Platform, string> = {
  INSTAGRAM: 'badge-instagram',
  PINTEREST: 'badge-pinterest',
  LINKEDIN: 'badge-linkedin',
};

const STATUS_CONFIG: Record<PostStatus, { label: string; className: string }> = {
  IDEA: { label: 'Idea', className: 'badge-idea' },
  SELECTED: { label: 'Selected', className: 'badge-selected' },
  DRAFTED: { label: 'Drafted', className: 'badge-drafted' },
  IN_REVISION: { label: 'In Revision', className: 'badge-in_revision' },
  APPROVED: { label: 'Approved', className: 'badge-approved' },
  SCHEDULED: { label: 'Scheduled', className: 'badge-scheduled' },
  POSTED: { label: 'Published', className: 'badge-posted' },
  FAILED: { label: 'Failed', className: 'badge-failed' },
};

const PLATFORM_ICONS: Record<Platform, React.ReactNode> = {
  INSTAGRAM: <Camera className="h-3 w-3 mr-1 inline" />,
  PINTEREST: <Pin className="h-3 w-3 mr-1 inline" />,
  LINKEDIN: <Briefcase className="h-3 w-3 mr-1 inline" />,
};

export function DraftPreview({
  post: initialPost,
  onRevise,
  onApprove,
  onSchedule,
  onPublish,
  onDelete,
}: DraftPreviewProps) {
  const [post, setPost] = useState(initialPost);
  const [activeSlide, setActiveSlide] = useState(0);
  const [showRevisionInput, setShowRevisionInput] = useState(false);
  const [revisionFeedback, setRevisionFeedback] = useState('');
  const [imageLoading, setImageLoading] = useState<Record<string, boolean>>({});
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [generatingSlideId, setGeneratingSlideId] = useState<string | null>(null);
  const [showEditSlide, setShowEditSlide] = useState(false);
  const [showScheduleModal, setShowScheduleModal] = useState(false);
  const [customHeadline, setCustomHeadline] = useState('');
  const [customTake, setCustomTake] = useState('');
  const [isPublishing, setIsPublishing] = useState(false);
  const [isReelPlaying, setIsReelPlaying] = useState(false);
  const [isReelMuted, setIsReelMuted] = useState(false);
  const [reelCurrentTime, setReelCurrentTime] = useState(0);

  const [direction, setDirection] = useState<CreativeDirection>(() =>
    parseCreativeDirection(initialPost.content?.creativeDirection)
  );
  const [showDirectionPanel, setShowDirectionPanel] = useState(false);
  const [isSavingDirection, setIsSavingDirection] = useState(false);
  const [isRegeneratingReel, setIsRegeneratingReel] = useState(false);

  const [isEditingCaption, setIsEditingCaption] = useState(false);
  const [editedCaptionText, setEditedCaptionText] = useState(post.content?.caption || '');
  const [editedHashtagsText, setEditedHashtagsText] = useState((post.content?.hashtags || []).join(' '));
  const [isSavingCaption, setIsSavingCaption] = useState(false);
  const [showRegenerateCaptionPrompt, setShowRegenerateCaptionPrompt] = useState(false);
  const [captionAiComment, setCaptionAiComment] = useState('');
  const [isRegeneratingCaption, setIsRegeneratingCaption] = useState(false);

  const { slides, caption, hashtags, format, altTexts } = post.content;
  const scheduledDate = post.scheduledAt ? new Date(post.scheduledAt) : null;
  const reelStatus = post.content?.assetStatus?.reel?.status;
  const reelError = post.content?.assetStatus?.reel?.error;
  const isVideo = post.content?.format === 'video' || !!post.content?.reel;
  const isSingleImage = post.content?.format === 'single-image' || (!isVideo && slides.length <= 1);
  const isCurrentSlideGenerating =
    generatingSlideId === 'ALL' || generatingSlideId === slides[activeSlide]?.id;

  useEffect(() => {
    setPost(initialPost);
    setDirection(parseCreativeDirection(initialPost.content?.creativeDirection));
  }, [initialPost]);

  useEffect(() => {
    if (reelStatus !== 'queued' && reelStatus !== 'rendering') return;
    const timer = setInterval(async () => {
      try {
        const res = await fetch(`/api/drafts?postId=${encodeURIComponent(post.id)}`);
        if (!res.ok) return;
        const data = await res.json();
        const latest = data.post || data.posts?.[0];
        if (latest) setPost(latest);
      } catch (err) {
        console.warn('Reel status poll error:', err);
      }
    }, 3000);
    return () => clearInterval(timer);
  }, [post.id, reelStatus]);

  useEffect(() => {
    if (post.content?.caption) setEditedCaptionText(post.content.caption);
    if (post.content?.hashtags) setEditedHashtagsText(post.content.hashtags.join(' '));
  }, [post.content?.caption, post.content?.hashtags]);

  useEffect(() => {
    if (slides[activeSlide]) {
      setCustomHeadline(slides[activeSlide].headline || (activeSlide === 0 ? post.title : ''));
      setCustomTake(slides[activeSlide].body || slides[activeSlide].text || '');
    }
  }, [activeSlide, post, slides]);

  const handleImageLoad = (slideId: string) => {
    setImageLoading((prev) => ({ ...prev, [slideId]: false }));
  };

  const handleImageError = (slideId: string) => {
    setImageLoading((prev) => ({ ...prev, [slideId]: false }));
  };

  const copyToClipboard = (text: string, field: string) => {
    navigator.clipboard.writeText(text);
    setCopiedField(field);
    setTimeout(() => setCopiedField(null), 2000);
  };

  const handleSaveEditedCaption = async () => {
    setIsSavingCaption(true);
    try {
      const parsedHashtags = editedHashtagsText
        .split(/[\s,]+/)
        .map((t) => t.trim())
        .filter(Boolean)
        .map((t) => (t.startsWith('#') ? t : `#${t}`));

      const res = await fetch('/api/drafts', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          postId: post.id,
          action: 'update_caption',
          caption: editedCaptionText,
          hashtags: parsedHashtags,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.post) setPost(data.post);
        setIsEditingCaption(false);
      }
    } catch (err) {
      console.error('Failed to save caption:', err);
    } finally {
      setIsSavingCaption(false);
    }
  };

  const handleRegenerateCaption = async (commentOverride?: string) => {
    const userComment = commentOverride !== undefined ? commentOverride : captionAiComment;
    setIsRegeneratingCaption(true);
    try {
      const res = await fetch('/api/drafts', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          postId: post.id,
          action: 'regenerate_caption',
          comment: userComment,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.post) {
          setPost(data.post);
          setEditedCaptionText(data.post.content.caption);
          setEditedHashtagsText((data.post.content.hashtags || []).join(' '));
        }
        setShowRegenerateCaptionPrompt(false);
        setCaptionAiComment('');
      }
    } catch (err) {
      console.error('Failed to regenerate caption:', err);
    } finally {
      setIsRegeneratingCaption(false);
    }
  };

  const handleGenerateImage = async (
    slideId?: string,
    prompt?: string,
    generateAll?: boolean,
    mode: 'template' | 'ai' = 'template',
    headlineOverride?: string,
    takeOverride?: string,
    directionOverride?: CreativeDirection
  ) => {
    setGeneratingSlideId(generateAll ? 'ALL' : slideId || slides[activeSlide]?.id || 'SINGLE');
    try {
      const res = await fetch('/api/images/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          postId: post.id,
          slideId: slideId || slides[activeSlide]?.id,
          prompt,
          generateAll,
          mode,
          headline: headlineOverride,
          take: takeOverride,
          creativeDirection: directionOverride || direction,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data?.code === 'CLOUDINARY_REQUIRED' && typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('regardless:cloudinary-required', {
              detail: { message: data.error },
            })
          );
        }
        return;
      }
      if (data.post) {
        setPost(data.post);
        setShowEditSlide(false);
      }
    } catch (err) {
      console.error('Image generation failed:', err);
    } finally {
      setGeneratingSlideId(null);
    }
  };

  const handleSaveDirectionAndRender = async () => {
    setIsSavingDirection(true);
    try {
      const resolved = parseCreativeDirection(direction, direction.userOverrides);
      setDirection(resolved);
      const res = await fetch('/api/drafts', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          postId: post.id,
          action: 'update_creative_direction',
          creativeDirection: resolved,
          userOverrides: resolved.userOverrides,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.post) setPost(data.post);
      }
      if (!isVideo) {
        const mode = resolved.visualMode === 'typography' ? 'template' : 'ai';
        await handleGenerateImage(undefined, undefined, true, mode, undefined, undefined, resolved);
      }
    } catch (err) {
      console.error('Failed to update creative direction:', err);
    } finally {
      setIsSavingDirection(false);
    }
  };

  const handleRegenerateReel = async () => {
    if (isRegeneratingReel) return;
    setIsRegeneratingReel(true);
    try {
      const resolved = parseCreativeDirection(direction, direction.userOverrides);
      const res = await fetch('/api/drafts', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          postId: post.id,
          action: 'regenerate_reel',
          creativeDirection: resolved,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.post) setPost(data.post);
      }
    } catch (err) {
      console.error('Failed to regenerate reel:', err);
    } finally {
      setIsRegeneratingReel(false);
    }
  };

  const handleUnscheduleClick = async () => {
    try {
      const res = await fetch('/api/drafts', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ postId: post.id, action: 'unschedule' }),
      });
      if (res.ok) setPost((prev) => ({ ...prev, status: 'APPROVED', scheduledAt: null }));
    } catch (err) {
      console.error('Unschedule failed:', err);
    }
  };

  const handlePublishClick = async () => {
    if (!onPublish || isPublishing) return;
    setIsPublishing(true);
    try {
      await onPublish(post.id);
    } finally {
      setIsPublishing(false);
    }
  };

  const renderPreview = () => (
    <div className="flex flex-col items-center">
      {post.platform === 'INSTAGRAM' &&
        (isVideo ? (
          <ReelPreviewCard
            postId={post.id}
            title={post.title}
            caption={caption}
            posterSlide={slides[0]}
            reel={post.content?.reel}
            reelStatus={reelStatus}
            reelError={reelError}
            isPlaying={isReelPlaying}
            isMuted={isReelMuted}
            currentTime={reelCurrentTime}
            onSetPlaying={setIsReelPlaying}
            onSetMuted={setIsReelMuted}
            onSetCurrentTime={setReelCurrentTime}
          />
        ) : (
          <InstagramPreviewCard
            title={post.title}
            slides={slides}
            activeSlide={activeSlide}
            onSelectSlide={setActiveSlide}
            altTexts={altTexts}
            caption={caption}
            hashtags={hashtags}
            scheduledAt={post.scheduledAt}
            isSingleImage={isSingleImage}
            isGenerating={isCurrentSlideGenerating}
            imageLoading={imageLoading}
            generatingSlideId={generatingSlideId}
            onImageLoad={handleImageLoad}
            onImageError={handleImageError}
            onRenderSlide={(slideId) => handleGenerateImage(slideId)}
          />
        ))}
      {post.platform === 'PINTEREST' && (
        <PinterestPreviewCard
          slides={slides}
          altTexts={altTexts}
          imageLoading={imageLoading}
          onImageLoad={handleImageLoad}
          onImageError={handleImageError}
        />
      )}
      {post.platform === 'LINKEDIN' && (
        <LinkedInPreviewCard
          title={post.title}
          format={format}
          slides={slides}
          activeSlide={activeSlide}
          onSelectSlide={setActiveSlide}
          altTexts={altTexts}
          caption={caption}
          hashtags={hashtags}
          copiedField={copiedField}
          onCopy={copyToClipboard}
          isCurrentSlideGenerating={isCurrentSlideGenerating}
          imageLoading={imageLoading}
          generatingSlideId={generatingSlideId}
          onImageLoad={handleImageLoad}
          onImageError={handleImageError}
          onRenderSlide={(slideId) => handleGenerateImage(slideId)}
        />
      )}

      <CreativeDirectionPanel
        direction={direction}
        onChangeDirection={setDirection}
        showPanel={showDirectionPanel}
        onTogglePanel={() => setShowDirectionPanel(!showDirectionPanel)}
        isSaving={isSavingDirection}
        isBusy={generatingSlideId !== null}
        isVideo={isVideo}
        onSaveAndRender={handleSaveDirectionAndRender}
      />

      {isVideo ? (
        <ReelActionControls
          postId={post.id}
          reel={post.content?.reel}
          reelStatus={reelStatus}
          reelError={reelError}
          isRegeneratingReel={isRegeneratingReel}
          isPosterBusy={generatingSlideId !== null}
          onRegenerateReel={handleRegenerateReel}
          onRegeneratePoster={() => handleGenerateImage(slides[0]?.id, undefined, false, 'template')}
        />
      ) : (
        <div className="mt-4 w-full max-w-sm flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => handleGenerateImage(slides[activeSlide]?.id, undefined, false, 'template')}
              disabled={generatingSlideId !== null}
              className="text-xs gap-1.5 flex-1 bg-muted/40 hover:bg-muted"
            >
              {generatingSlideId === slides[activeSlide]?.id ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              Regenerate Card
            </Button>

            <Button
              size="sm"
              variant="outline"
              onClick={() => handleGenerateImage(slides[activeSlide]?.id, undefined, false, 'ai')}
              disabled={generatingSlideId !== null}
              className="text-xs gap-1.5 flex-1 border-border dark:border-primary/30 text-foreground dark:text-primary hover:bg-muted dark:hover:bg-primary/10"
            >
              {generatingSlideId === slides[activeSlide]?.id ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              AI Graphic (Gemini)
            </Button>

            <Button
              size="sm"
              variant="ghost"
              onClick={() => setShowEditSlide(!showEditSlide)}
              className="text-xs gap-1 px-2.5 text-muted-foreground hover:text-foreground"
            >
              <Edit3 className="h-3.5 w-3.5" />
              Edit Text
            </Button>
          </div>

          {showEditSlide && (
            <div className="p-3 bg-surface border border-border rounded-none space-y-2.5 text-left font-mono">
              <div>
                <label className="text-[11px] font-mono font-bold uppercase tracking-wider text-muted-foreground">
                  Slide {activeSlide + 1} Headline
                </label>
                <input
                  type="text"
                  value={customHeadline}
                  onChange={(e) => setCustomHeadline(e.target.value)}
                  className="w-full mt-1 px-2.5 py-1.5 text-xs font-mono bg-background border border-border rounded-none focus:outline-none focus:ring-1 focus:ring-primary"
                  placeholder="Headline..."
                />
              </div>
              <div>
                <label className="text-[11px] font-mono font-bold uppercase tracking-wider text-muted-foreground">
                  Slide {activeSlide + 1} Take / Insight
                </label>
                <textarea
                  value={customTake}
                  onChange={(e) => setCustomTake(e.target.value)}
                  rows={2}
                  className="w-full mt-1 px-2.5 py-1.5 text-xs font-mono bg-background border border-border rounded-none resize-none focus:outline-none focus:ring-1 focus:ring-primary"
                  placeholder="Insight..."
                />
              </div>
              <Button
                size="sm"
                onClick={() =>
                  handleGenerateImage(
                    slides[activeSlide]?.id,
                    undefined,
                    false,
                    'template',
                    customHeadline,
                    customTake
                  )
                }
                disabled={generatingSlideId !== null}
                className="w-full text-xs gap-1.5 bg-primary"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Update Copy & Re-render Image
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );

  return (
    <TooltipProvider>
      <Card className="h-full flex flex-col" elevation="raised">
        <CardHeader className="pb-3" padding="comfortable">
          <div className="flex items-start justify-between gap-4">
            <div className="flex-1 min-w-0">
              <div className="flex items-center flex-wrap gap-2 mb-2">
                <CardTitle className="text-lg truncate">{post.title}</CardTitle>
                <Badge
                  variant="outline"
                  className={cn('font-mono text-[10px] font-medium', STATUS_CONFIG[post.status].className)}
                >
                  {STATUS_CONFIG[post.status].label}
                </Badge>
                <Badge
                  variant="outline"
                  className={cn(
                    'font-mono text-[10px] font-semibold uppercase tracking-wider',
                    PLATFORM_COLORS[post.platform]
                  )}
                >
                  {PLATFORM_ICONS[post.platform]}
                  {post.platform}
                </Badge>
                <Badge variant="outline" className="font-mono text-[10px] font-medium text-muted-foreground">
                  v{post.currentVersion}
                </Badge>
              </div>
              <div className="flex items-center flex-wrap gap-3 text-xs text-muted-foreground">
                {post.ideaTitle && (
                  <span className="flex items-center gap-1">
                    <FileText className="h-3 w-3" />
                    From: {post.ideaTitle}
                  </span>
                )}
                {isVideo ? (
                  <span className="flex items-center gap-1 font-mono text-[11px] text-primary">
                    <Video className="h-3 w-3" />
                    Reel ({post.content?.reel?.durationSeconds || 45}s • max 1m)
                  </span>
                ) : (
                  <span className="flex items-center gap-1 font-mono text-[11px]">
                    <FileText className="h-3 w-3" />
                    {slides.length} slide{slides.length !== 1 ? 's' : ''}
                  </span>
                )}
                <span className="capitalize">{isVideo ? 'Reel' : isSingleImage ? 'Single Image' : format}</span>
              </div>
              {post.status === 'SCHEDULED' && scheduledDate ? (
                <div className="mt-3 flex items-center justify-between p-3 rounded-none bg-primary text-primary-foreground border border-primary">
                  <div className="flex items-center gap-2 text-xs font-semibold">
                    <Calendar className="h-4 w-4 text-primary-foreground shrink-0" />
                    <span>
                      Auto-publishing scheduled for{' '}
                      <strong className="font-mono">
                        {scheduledDate.toLocaleDateString(undefined, {
                          weekday: 'short',
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric',
                        })}{' '}
                        at {scheduledDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </strong>
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setShowScheduleModal(true)}
                      className="h-7 text-xs font-mono font-bold bg-background text-foreground border-border hover:bg-muted shadow-none"
                    >
                      Change Time
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={handleUnscheduleClick}
                      className="h-7 text-xs font-mono font-semibold text-primary-foreground hover:bg-primary-foreground/15 hover:border-transparent"
                    >
                      Cancel
                    </Button>
                  </div>
                </div>
              ) : scheduledDate ? (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Badge variant="outline" className="shrink-0 gap-1 mt-2 rounded-none font-mono">
                      <Calendar className="h-3 w-3" />
                      <span>
                        {scheduledDate.toLocaleDateString()} at{' '}
                        {scheduledDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </Badge>
                  </TooltipTrigger>
                  <TooltipContent side="bottom" align="end">
                    Scheduled
                  </TooltipContent>
                </Tooltip>
              ) : null}
            </div>
          </div>
        </CardHeader>

        <CardContent className="flex-1 p-0">
          <Tabs defaultValue="preview" className="h-full" onValueChange={() => setActiveSlide(0)}>
            <TabsList className="border-b p-1 bg-muted/30 grid grid-cols-4">
              <TabsTrigger value="preview" className="flex items-center gap-2 px-3 py-2 text-sm font-medium" data-orientation="horizontal">
                <Eye className="h-4 w-4" />
                Preview
              </TabsTrigger>
              <TabsTrigger value="slides" className="flex items-center gap-2 px-3 py-2 text-sm font-medium" data-orientation="horizontal">
                {isVideo ? (
                  <>
                    <Video className="h-4 w-4 text-primary" />
                    Reel Script
                  </>
                ) : isSingleImage ? (
                  <>
                    <FileText className="h-4 w-4" />
                    Slide (1)
                  </>
                ) : (
                  <>
                    <FileText className="h-4 w-4" />
                    Slides ({slides.length})
                  </>
                )}
              </TabsTrigger>
              <TabsTrigger value="caption" className="flex items-center gap-2 px-3 py-2 text-sm font-medium" data-orientation="horizontal">
                <Hash className="h-4 w-4" />
                Caption
              </TabsTrigger>
              <TabsTrigger value="versions" className="flex items-center gap-2 px-3 py-2 text-sm font-medium" data-orientation="horizontal">
                <Clock className="h-4 w-4" />
                History ({post.versions.length})
              </TabsTrigger>
            </TabsList>

            <TabsContent value="preview" className="flex-1 p-4 overflow-auto">
              <div className="max-w-3xl mx-auto">{renderPreview()}</div>
            </TabsContent>

            <TabsContent value="slides" className="flex-1 p-4 overflow-auto">
              {isVideo ? (
                <div className="space-y-4">
                  <div className="flex items-center justify-between pb-2 border-b flex-wrap gap-2">
                    <div>
                      <h3 className="text-sm font-semibold flex items-center gap-2">
                        <Video className="h-4 w-4 text-primary" />
                        Instagram Reel Breakdown ({post.content?.reel?.scenes?.length || 4} Scenes)
                      </h3>
                      <p className="text-xs text-muted-foreground">
                        Duration: {post.content?.reel?.durationSeconds || 45}s • Max 1 minute duration
                      </p>
                    </div>
                    {post.content?.reel?.videoUrl && (
                      <a href={post.content.reel.videoUrl} download={`reel-${post.id}.mp4`}>
                        <Button size="sm" className="gap-1.5 text-xs font-bold bg-primary text-primary-foreground rounded-none">
                          <Download className="h-3.5 w-3.5" />
                          Download .MP4
                        </Button>
                      </a>
                    )}
                  </div>
                  {(post.content?.reel?.scenes || []).map((scene, idx) => (
                    <Card key={idx} className="border border-border bg-card">
                      <CardContent className="p-4 space-y-3">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-mono font-bold text-primary">
                              SCENE {scene.sceneNumber || idx + 1}
                            </span>
                            <Badge variant="outline" className="text-[10px] font-mono border-border">
                              {scene.timeRange || `Beat ${idx + 1}`}
                            </Badge>
                          </div>
                          <span className="text-xs font-semibold text-foreground">{scene.headline}</span>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                          <div className="p-3 bg-muted/40 border border-border rounded-none space-y-1">
                            <span className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground flex items-center gap-1.5 font-bold">
                              <Mic className="h-3 w-3 text-foreground" />
                              Spoken Voiceover Narration
                            </span>
                            <p className="text-foreground leading-relaxed font-sans">{scene.spokenNarration}</p>
                          </div>
                          <div className="p-3 bg-muted/40 border border-border rounded-none space-y-1">
                            <span className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground flex items-center gap-1.5 font-bold">
                              <MessageSquare className="h-3 w-3 text-foreground" />
                              On-Screen Subtitle Text
                            </span>
                            <p className="text-foreground leading-relaxed font-mono">{scene.onScreenText}</p>
                          </div>
                        </div>
                        {scene.visualCue && (
                          <div className="text-[11px] text-muted-foreground flex items-center gap-1.5">
                            <span className="font-mono text-primary font-bold">Visual Cue:</span>
                            <span>{scene.visualCue}</span>
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  ))}
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex items-center justify-between pb-2 border-b flex-wrap gap-2">
                    <div>
                      <h3 className="text-sm font-semibold">Post Slides ({slides.length})</h3>
                      <p className="text-xs text-muted-foreground">Manage slide visuals and text copy</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleGenerateImage(undefined, undefined, true, 'template')}
                        disabled={generatingSlideId !== null}
                        className="gap-1.5 text-xs rounded-none border border-border"
                      >
                        {generatingSlideId === 'ALL' ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <RefreshCw className="h-3.5 w-3.5" />
                        )}
                        Re-render All Cards
                      </Button>
                      <Button
                        size="sm"
                        onClick={() => handleGenerateImage(undefined, undefined, true, 'ai')}
                        disabled={generatingSlideId !== null}
                        className="gap-1.5 text-xs rounded-none bg-primary text-primary-foreground font-bold hover:opacity-90 border border-primary"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        AI Graphics (Gemini)
                      </Button>
                    </div>
                  </div>
                  {slides.map((slide, idx) => {
                    const slideStatus = post.content?.assetStatus?.slides?.[slide.id];
                    return (
                      <Card key={slide.id} className={cn(activeSlide === idx && 'ring-2 ring-primary')}>
                        <CardContent className="p-4">
                          <div className="flex items-start justify-between gap-4 mb-4">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-xs text-muted-foreground font-mono">Slide {idx + 1}</span>
                              <Badge variant="outline" className="text-xs capitalize">
                                {slide.type}
                              </Badge>
                              {slideStatus?.status === 'failed' && (
                                <Badge variant="outline" className="text-[10px] font-mono border-destructive text-destructive">
                                  AI Failed (Fallback Ready)
                                </Badge>
                              )}
                            </div>
                            <div className="flex items-center gap-1.5">
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => handleGenerateImage(slide.id, undefined, false, 'template')}
                                disabled={generatingSlideId !== null}
                                className="text-xs gap-1 h-7"
                              >
                                {generatingSlideId === slide.id ? (
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                ) : (
                                  <RefreshCw className="h-3 w-3" />
                                )}
                                Re-render Card
                              </Button>
                              <Button
                                size="sm"
                                onClick={() => handleGenerateImage(slide.id, slide.imagePrompt, false, 'ai')}
                                disabled={generatingSlideId !== null}
                                className="text-xs gap-1 h-7 rounded-none bg-primary text-primary-foreground font-bold hover:opacity-90 border border-primary"
                              >
                                <Sparkles className="h-3 w-3" />
                                AI Visual
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => setActiveSlide(idx)}
                                className={cn(
                                  'text-xs h-7 px-2',
                                  activeSlide === idx &&
                                    'bg-foreground text-primary dark:bg-primary/10 dark:text-primary'
                                )}
                              >
                                {activeSlide === idx ? 'Viewing' : 'Select'}
                              </Button>
                            </div>
                          </div>
                          {slide.imageUrl && (
                            <div className="relative aspect-video rounded-none overflow-hidden bg-surface mb-3 border border-border">
                              {imageLoading[slide.id] ? (
                                <div className="absolute inset-0 flex items-center justify-center">
                                  <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
                                </div>
                              ) : (
                                <Image
                                  src={slide.imageUrl}
                                  alt={altTexts[idx] || `Slide ${idx + 1}`}
                                  fill
                                  className="object-cover"
                                  onLoad={() => handleImageLoad(slide.id)}
                                  onError={() => handleImageError(slide.id)}
                                />
                              )}
                            </div>
                          )}
                          <div className="space-y-3">
                            {slide.headline && (
                              <div>
                                <p className="text-xs font-medium text-muted-foreground">Headline</p>
                                <p className="font-medium">{slide.headline}</p>
                              </div>
                            )}
                            {slide.body && (
                              <div>
                                <p className="text-xs font-medium text-muted-foreground">Body</p>
                                <p>{slide.body}</p>
                              </div>
                            )}
                            {slide.text && !slide.headline && !slide.body && (
                              <div>
                                <p className="text-xs font-medium text-muted-foreground">Text Overlay</p>
                                <p>{slide.text}</p>
                              </div>
                            )}
                          </div>
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              )}
            </TabsContent>

            <TabsContent value="caption" className="flex-1 p-4 overflow-auto">
              <CaptionEditorCard
                caption={caption}
                hashtags={hashtags}
                altTexts={altTexts}
                isEditing={isEditingCaption}
                onToggleEditing={() => {
                  setIsEditingCaption(!isEditingCaption);
                  if (showRegenerateCaptionPrompt) setShowRegenerateCaptionPrompt(false);
                }}
                editedCaption={editedCaptionText}
                onChangeEditedCaption={setEditedCaptionText}
                editedHashtags={editedHashtagsText}
                onChangeEditedHashtags={setEditedHashtagsText}
                isSaving={isSavingCaption}
                onSaveCaption={handleSaveEditedCaption}
                onCancelEdit={() => {
                  setEditedCaptionText(caption);
                  setEditedHashtagsText(hashtags.join(' '));
                  setIsEditingCaption(false);
                }}
                showRegeneratePrompt={showRegenerateCaptionPrompt}
                onToggleRegeneratePrompt={() => {
                  setShowRegenerateCaptionPrompt(!showRegenerateCaptionPrompt);
                  if (isEditingCaption) setIsEditingCaption(false);
                }}
                aiComment={captionAiComment}
                onChangeAiComment={setCaptionAiComment}
                isRegenerating={isRegeneratingCaption}
                onRegenerateCaption={handleRegenerateCaption}
                copiedField={copiedField}
                onCopy={copyToClipboard}
              />
            </TabsContent>

            <TabsContent value="versions" className="flex-1 p-4 overflow-auto">
              <div className="space-y-3">
                {post.versions
                  .slice()
                  .sort((a, b) => b.version - a.version)
                  .map((version) => (
                    <Card key={version.version}>
                      <CardContent className="p-4">
                        <div className="flex items-center gap-2 mb-1">
                          <span className="font-medium">Version {version.version}</span>
                          {version.version === post.currentVersion && (
                            <Badge variant="default" className="text-xs">
                              Current
                            </Badge>
                          )}
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {new Date(version.createdAt).toLocaleString()}
                        </p>
                        {version.feedback && (
                          <p className="text-xs font-mono text-foreground dark:text-primary mt-1 bg-surface p-2 rounded-none border border-border dark:border-primary/30">
                            Feedback: {version.feedback}
                          </p>
                        )}
                      </CardContent>
                    </Card>
                  ))}
              </div>
            </TabsContent>
          </Tabs>
        </CardContent>

        <Separator />
        <CardContent className="p-4 space-y-3">
          {showRevisionInput ? (
            <div className="space-y-3">
              <label htmlFor="revision-feedback" className="block text-sm font-medium mb-1">
                Revision Feedback
              </label>
              <textarea
                id="revision-feedback"
                value={revisionFeedback}
                onChange={(e) => setRevisionFeedback(e.target.value)}
                placeholder="Describe what you'd like to change (e.g., 'make slide 3 punchier', 'different angle for the hook')..."
                className="w-full min-h-[80px] p-3 border border-border rounded-none text-xs font-mono focus:ring-1 focus:ring-primary focus:outline-none bg-surface text-foreground"
                rows={3}
              />
              <div className="flex justify-end gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setShowRevisionInput(false);
                    setRevisionFeedback('');
                  }}
                >
                  Cancel
                </Button>
                <Button
                  size="sm"
                  onClick={() => {
                    setPost((prev) => ({ ...prev, status: 'IN_REVISION' }));
                    onRevise(post.id, revisionFeedback);
                    setShowRevisionInput(false);
                    setRevisionFeedback('');
                  }}
                  disabled={!revisionFeedback.trim()}
                >
                  Submit Revision
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              {post.status === 'DRAFTED' || post.status === 'IN_REVISION' ? (
                <>
                  <Button variant="outline" onClick={() => setShowRevisionInput(true)} className="flex-1 sm:flex-initial gap-1">
                    <MessageSquare className="h-4 w-4" />
                    Request Revision
                  </Button>
                  <Button
                    onClick={() => {
                      setPost((prev) => ({ ...prev, status: 'APPROVED' }));
                      onApprove(post.id);
                    }}
                    className="flex-1 sm:flex-initial gap-1"
                  >
                    <Check className="h-4 w-4" />
                    Approve
                  </Button>
                </>
              ) : post.status === 'APPROVED' ? (
                <>
                  {onPublish && (
                    <Button
                      onClick={handlePublishClick}
                      disabled={isPublishing}
                      className="flex-1 sm:flex-initial gap-1.5 bg-primary text-primary-foreground font-bold hover:opacity-90 border border-primary rounded-none"
                    >
                      {isPublishing ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Publishing to {post.platform}...
                        </>
                      ) : (
                        <>
                          <Send className="h-4 w-4" />
                          Publish to {post.platform}
                        </>
                      )}
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    className="flex-1 sm:flex-initial gap-1 rounded-none border border-border"
                    disabled={isPublishing}
                    onClick={() => setShowScheduleModal(true)}
                  >
                    <Calendar className="h-4 w-4" />
                    Schedule Post
                  </Button>
                  <Button
                    variant="outline"
                    disabled={isPublishing}
                    onClick={() => setShowRevisionInput(true)}
                    className="gap-1 rounded-none border border-border"
                  >
                    <RotateCcw className="h-4 w-4" />
                    Revise
                  </Button>
                </>
              ) : post.status === 'SCHEDULED' ? (
                <>
                  <Button
                    onClick={() => setShowScheduleModal(true)}
                    disabled={isPublishing}
                    className="flex-1 sm:flex-initial gap-1.5 bg-primary text-primary-foreground font-bold hover:opacity-90 border border-primary rounded-none"
                  >
                    <Calendar className="h-4 w-4" />
                    Reschedule
                  </Button>
                  <Button
                    variant="outline"
                    onClick={handleUnscheduleClick}
                    disabled={isPublishing}
                    className="flex-1 sm:flex-initial gap-1 text-muted-foreground hover:text-foreground rounded-none border border-border"
                  >
                    Cancel Schedule
                  </Button>
                  {onPublish && (
                    <Button
                      variant="ghost"
                      onClick={handlePublishClick}
                      disabled={isPublishing}
                      className="flex-1 sm:flex-initial gap-1.5 text-xs text-muted-foreground hover:text-foreground rounded-none"
                    >
                      {isPublishing ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          Publishing...
                        </>
                      ) : (
                        <>
                          <Send className="h-3.5 w-3.5" />
                          Publish Immediately Instead
                        </>
                      )}
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    disabled={isPublishing}
                    onClick={() => setShowRevisionInput(true)}
                    className="gap-1 rounded-none border border-border"
                  >
                    <RotateCcw className="h-4 w-4" />
                    Revise
                  </Button>
                </>
              ) : post.status === 'POSTED' ? (
                <Badge className="badge-posted gap-1">
                  <Check className="h-3 w-3" />
                  Published
                </Badge>
              ) : post.status === 'FAILED' ? (
                <Button variant="outline" disabled={isPublishing} onClick={handlePublishClick} className="gap-1">
                  {isPublishing ? <Loader2 className="h-4 w-4 animate-spin" /> : <RotateCcw className="h-4 w-4" />}
                  Retry Publish
                </Button>
              ) : (
                <Button
                  disabled={isPublishing}
                  onClick={() => {
                    setPost((prev) => ({ ...prev, status: 'APPROVED' }));
                    onApprove(post.id);
                  }}
                >
                  Approve
                </Button>
              )}

              {onDelete && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="text-destructive hover:bg-destructive/10 ml-auto"
                  onClick={() => onDelete(post.id)}
                  title="Delete draft"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              )}
            </div>
          )}
        </CardContent>

        <ScheduleModal
          open={showScheduleModal}
          onClose={() => setShowScheduleModal(false)}
          onConfirm={(date) => {
            setPost((prev) => ({ ...prev, status: 'SCHEDULED', scheduledAt: date }));
            onSchedule(post.id, date);
          }}
          platform={post.platform}
          postTitle={post.title}
          initialDate={post.scheduledAt}
        />
      </Card>
    </TooltipProvider>
  );
}
