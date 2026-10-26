'use client';

import { useState, useEffect } from 'react';
import {
  Loader2,
  ChevronLeft,
  ChevronRight,
  Hash,
  MessageSquare,
  Copy,
  Check,
  Image as ImageIcon,
  Eye,
  FileText,
  Clock,
  RotateCcw,
  Trash2,
  Calendar,
  RefreshCw,
  Sparkles,
  Edit3,
  Heart,
  MessageCircle,
  Send,
  Bookmark,
  MoreHorizontal,
  Flame,
  Zap,
  Target,
  TrendingDown,
  Camera,
  Briefcase,
  Pin,
  Video,
  Play,
  Pause,
  Volume2,
  VolumeX,
  Download,
  Mic,
} from 'lucide-react';
import Image from 'next/image';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Separator } from '@/components/ui/separator';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { Platform, PostContent, Slide, PostStatus } from '@/types';
import { ScheduleModal } from './ScheduleModal';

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

  // Caption Editing & AI Regeneration States
  const [isEditingCaption, setIsEditingCaption] = useState(false);
  const [editedCaptionText, setEditedCaptionText] = useState(post.content?.caption || '');
  const [editedHashtagsText, setEditedHashtagsText] = useState((post.content?.hashtags || []).join(' '));
  const [isSavingCaption, setIsSavingCaption] = useState(false);
  const [showRegenerateCaptionPrompt, setShowRegenerateCaptionPrompt] = useState(false);
  const [captionAiComment, setCaptionAiComment] = useState('');
  const [isRegeneratingCaption, setIsRegeneratingCaption] = useState(false);

  const { slides, caption, hashtags, format, altTexts } = post.content;
  const platformConfig = PLATFORM_COLORS[post.platform];
  const statusConfig = STATUS_CONFIG[post.status];
  const scheduledDate = post.scheduledAt ? new Date(post.scheduledAt) : null;

  useEffect(() => {
    setPost(initialPost);
  }, [initialPost]);

  useEffect(() => {
    if (post.content?.caption) {
      setEditedCaptionText(post.content.caption);
    }
    if (post.content?.hashtags) {
      setEditedHashtagsText(post.content.hashtags.join(' '));
    }
  }, [post.content?.caption, post.content?.hashtags]);

  useEffect(() => {
    if (slides[activeSlide]) {
      setCustomHeadline(slides[activeSlide].headline || (activeSlide === 0 ? post.title : ''));
      setCustomTake(slides[activeSlide].body || slides[activeSlide].text || '');
    }
  }, [activeSlide, post, slides]);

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
        if (data.post) {
          setPost(data.post);
        }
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

  const handleApproveClick = () => {
    setPost((prev) => ({ ...prev, status: 'APPROVED' }));
    onApprove(post.id);
  };

  const handleScheduleClick = (date: Date) => {
    setPost((prev) => ({ ...prev, status: 'SCHEDULED', scheduledAt: date }));
    onSchedule(post.id, date);
  };

  const handleUnscheduleClick = async () => {
    try {
      const res = await fetch('/api/drafts', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ postId: post.id, action: 'unschedule' }),
      });
      if (res.ok) {
        setPost((prev) => ({ ...prev, status: 'APPROVED', scheduledAt: null }));
      }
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

  const handleReviseClick = (feedback: string) => {
    setPost((prev) => ({ ...prev, status: 'IN_REVISION' }));
    onRevise(post.id, feedback);
    setShowRevisionInput(false);
    setRevisionFeedback('');
  };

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

  const handleGenerateImage = async (
    slideId?: string,
    prompt?: string,
    generateAll?: boolean,
    mode: 'template' | 'ai' = 'template',
    headlineOverride?: string,
    takeOverride?: string
  ) => {
    setGeneratingSlideId(generateAll ? 'ALL' : (slideId || slides[activeSlide]?.id || 'SINGLE'));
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
        }),
      });
      const data = await res.json();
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

  const isCurrentSlideGenerating = generatingSlideId === 'ALL' || generatingSlideId === slides[activeSlide]?.id;

  const renderInstagramCarousel = () => (
    <div className="w-full max-w-[380px] mx-auto bg-card text-card-foreground rounded-none border border-border shadow-[4px_4px_0_0_var(--border)] overflow-hidden text-left">
      {/* 1. Post Header */}
      <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-border/40 bg-card">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-amber-500 via-rose-500 to-purple-600 p-[1.5px] flex items-center justify-center shrink-0">
            <div className="w-full h-full rounded-full bg-card flex items-center justify-center text-[10px] font-bold text-foreground">
              RG
            </div>
          </div>
          <div className="flex flex-col">
            <span className="text-[13px] font-bold leading-none tracking-tight">regardless.ai</span>
            <span className="text-[10px] text-muted-foreground leading-tight mt-0.5">Original audio</span>
          </div>
        </div>
        <button className="text-muted-foreground hover:text-foreground p-1 transition-colors">
          <MoreHorizontal className="h-4 w-4" />
        </button>
      </div>

      {/* 2. Media Area (4:5 Aspect Ratio Full Bleed) */}
      <div className="relative w-full aspect-[4/5] bg-[#12141C] overflow-hidden">
        {isCurrentSlideGenerating || imageLoading[slides[activeSlide]?.id || ''] ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#12141C]/95 text-white gap-2 z-10">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
            <p className="text-xs text-muted-foreground animate-pulse">Rendering 1080x1350 card template...</p>
          </div>
        ) : slides[activeSlide]?.imageUrl ? (
          <Image
            src={slides[activeSlide].imageUrl!}
            alt={altTexts[activeSlide] || `Slide ${activeSlide + 1}`}
            fill
            sizes="(max-width: 768px) 100vw, 380px"
            className="object-cover"
            onLoad={() => handleImageLoad(slides[activeSlide].id)}
            onError={() => handleImageError(slides[activeSlide].id)}
          />
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#12141C] text-muted-foreground p-6 text-center">
            <ImageIcon className="h-10 w-10 text-muted-foreground/50 mb-2" />
            <p className="text-xs font-medium text-muted-foreground mb-3">No slide card generated yet</p>
            <Button
              size="sm"
              onClick={() => handleGenerateImage(slides[activeSlide]?.id)}
              disabled={generatingSlideId !== null}
              className="gap-1.5 text-xs font-mono font-bold bg-primary text-primary-foreground border border-primary hover:opacity-90 rounded-none"
            >
              <ImageIcon className="h-3.5 w-3.5" />
              Render Slide Card PNG
            </Button>
          </div>
        )}

        {/* Carousel Navigation Arrows Overlayed inside Media */}
        {slides.length > 1 && (
          <>
            <button
              onClick={() => setActiveSlide((prev) => (prev === 0 ? slides.length - 1 : prev - 1))}
              className="absolute left-2 top-1/2 -translate-y-1/2 p-1.5 bg-black/60 hover:bg-black/80 text-white rounded-full shadow-md transition-colors z-20"
              aria-label="Previous slide"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              onClick={() => setActiveSlide((prev) => (prev === slides.length - 1 ? 0 : prev + 1))}
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 bg-black/60 hover:bg-black/80 text-white rounded-full shadow-md transition-colors z-20"
              aria-label="Next slide"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </>
        )}

        {/* Carousel Dot Indicators centered near bottom inside media */}
        {slides.length > 1 && (
          <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-1.5 z-20 bg-black/50 backdrop-blur-xs px-2.5 py-1 rounded-full">
            {slides.map((_, idx) => (
              <button
                key={idx}
                onClick={() => setActiveSlide(idx)}
                className={cn(
                  'rounded-full transition-all',
                  idx === activeSlide ? 'w-2 h-2 bg-[#3897f0]' : 'w-1.5 h-1.5 bg-white/60 hover:bg-white/90'
                )}
                aria-label={`Slide ${idx + 1}`}
              />
            ))}
          </div>
        )}
      </div>

      {/* 3. Action Row */}
      <div className="flex items-center justify-between px-3.5 pt-3 pb-2 bg-card">
        <div className="flex items-center gap-3.5">
          <button className="text-foreground hover:text-red-500 transition-colors p-0.5">
            <Heart className="h-5 w-5 stroke-[1.8]" />
          </button>
          <button className="text-foreground hover:text-primary transition-colors p-0.5">
            <MessageCircle className="h-5 w-5 stroke-[1.8]" />
          </button>
          <button className="text-foreground hover:text-primary transition-colors p-0.5">
            <Send className="h-5 w-5 stroke-[1.8]" />
          </button>
        </div>
        <button className="text-foreground hover:text-primary transition-colors p-0.5">
          <Bookmark className="h-5 w-5 stroke-[1.8]" />
        </button>
      </div>

      {/* 4. Caption Area (Handle inline with caption text) */}
      <div className="px-3.5 pb-3.5 space-y-1.5 bg-card">
        <div className="text-[13px] leading-relaxed text-foreground">
          <span className="font-bold mr-1.5 text-foreground">regardless.ai</span>
          <span className="text-foreground/90 whitespace-pre-line">{caption}</span>
        </div>

        {hashtags.length > 0 && (
          <div className="flex flex-wrap gap-1 pt-0.5">
            {hashtags.map((tag, idx) => (
              <span key={idx} className="text-xs text-[#00376b] dark:text-[#3897f0] hover:underline cursor-pointer">
                {tag.startsWith('#') ? tag : `#${tag}`}
              </span>
            ))}
          </div>
        )}

        <p className="text-[10px] text-muted-foreground uppercase pt-1 tracking-wider">
          {post.scheduledAt ? new Date(post.scheduledAt).toLocaleDateString() : 'Just now'}
        </p>
      </div>
    </div>
  );

  const renderInstagramSingleImage = () => (
    <div className="w-full max-w-[380px] mx-auto bg-card text-card-foreground rounded-none border border-border shadow-[4px_4px_0_0_var(--border)] overflow-hidden text-left">
      {/* 1. Post Header */}
      <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-border/40 bg-card">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-amber-500 via-rose-500 to-purple-600 p-[1.5px] flex items-center justify-center shrink-0">
            <div className="w-full h-full rounded-full bg-card flex items-center justify-center text-[10px] font-bold text-foreground">
              RG
            </div>
          </div>
          <div className="flex flex-col">
            <span className="text-[13px] font-bold leading-none tracking-tight">regardless.ai</span>
            <span className="text-[10px] text-muted-foreground leading-tight mt-0.5">Single image post</span>
          </div>
        </div>
        <button className="text-muted-foreground hover:text-foreground p-1 transition-colors">
          <MoreHorizontal className="h-4 w-4" />
        </button>
      </div>

      {/* 2. Media Area (4:5 Aspect Ratio Full Bleed) */}
      <div className="relative w-full aspect-[4/5] bg-[#12141C] overflow-hidden">
        {isCurrentSlideGenerating || imageLoading[slides[0]?.id || ''] ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#12141C]/95 text-white gap-2 z-10">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
            <p className="text-xs text-muted-foreground animate-pulse">Rendering 1080x1350 card template...</p>
          </div>
        ) : slides[0]?.imageUrl ? (
          <Image
            src={slides[0].imageUrl!}
            alt={altTexts[0] || post.title}
            fill
            sizes="(max-width: 768px) 100vw, 380px"
            className="object-cover"
            onLoad={() => handleImageLoad(slides[0].id)}
            onError={() => handleImageError(slides[0].id)}
          />
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#12141C] text-muted-foreground p-6 text-center">
            <ImageIcon className="h-10 w-10 text-muted-foreground/50 mb-2" />
            <p className="text-xs font-medium text-muted-foreground mb-3">No post image generated yet</p>
            <Button
              size="sm"
              onClick={() => handleGenerateImage(slides[0]?.id)}
              disabled={generatingSlideId !== null}
              className="gap-1.5 text-xs font-mono font-bold bg-primary text-primary-foreground border border-primary hover:opacity-90 rounded-none"
            >
              <ImageIcon className="h-3.5 w-3.5" />
              Render Post Image PNG
            </Button>
          </div>
        )}
      </div>

      {/* 3. Action Row */}
      <div className="flex items-center justify-between px-3.5 pt-3 pb-2 bg-card">
        <div className="flex items-center gap-3.5">
          <button className="text-foreground hover:text-red-500 transition-colors p-0.5">
            <Heart className="h-5 w-5 stroke-[1.8]" />
          </button>
          <button className="text-foreground hover:text-primary transition-colors p-0.5">
            <MessageCircle className="h-5 w-5 stroke-[1.8]" />
          </button>
          <button className="text-foreground hover:text-primary transition-colors p-0.5">
            <Send className="h-5 w-5 stroke-[1.8]" />
          </button>
        </div>
        <button className="text-foreground hover:text-primary transition-colors p-0.5">
          <Bookmark className="h-5 w-5 stroke-[1.8]" />
        </button>
      </div>

      {/* 4. Caption Area */}
      <div className="px-3.5 pb-3.5 space-y-1.5 bg-card">
        <div className="text-[13px] leading-relaxed text-foreground">
          <span className="font-bold mr-1.5 text-foreground">regardless.ai</span>
          <span className="text-foreground/90 whitespace-pre-line">{caption}</span>
        </div>

        {hashtags.length > 0 && (
          <div className="flex flex-wrap gap-1 pt-0.5">
            {hashtags.map((tag, idx) => (
              <span key={idx} className="text-xs text-[#00376b] dark:text-[#3897f0] hover:underline cursor-pointer">
                {tag.startsWith('#') ? tag : `#${tag}`}
              </span>
            ))}
          </div>
        )}

        <p className="text-[10px] text-muted-foreground uppercase pt-1 tracking-wider">
          {post.scheduledAt ? new Date(post.scheduledAt).toLocaleDateString() : 'Just now'}
        </p>
      </div>
    </div>
  );

  const renderInstagramReel = () => {
    const reel = post.content?.reel;
    const videoUrl = reel?.videoUrl;
    const duration = reel?.durationSeconds || 45;

    const handleTogglePlay = (e?: React.MouseEvent) => {
      if (e) e.stopPropagation();
      const vid = document.getElementById(`reel-video-${post.id}`) as HTMLVideoElement | null;
      if (vid) {
        if (vid.paused) {
          // Unmute on explicit user interaction so sound plays clearly
          vid.muted = false;
          setIsReelMuted(false);
          vid.play().then(() => setIsReelPlaying(true)).catch((err) => {
            console.warn('Autoplay with audio blocked, fallback to muted:', err);
            vid.muted = true;
            setIsReelMuted(true);
            vid.play();
            setIsReelPlaying(true);
          });
        } else {
          vid.pause();
          setIsReelPlaying(false);
        }
      }
    };

    return (
      <div className="w-full max-w-[320px] mx-auto bg-black text-white rounded-none border border-border overflow-hidden text-left shadow-[4px_4px_0_0_var(--border)] relative">
        {/* 1. Reel Media Area (9:16 vertical full bleed) */}
        <div className="relative w-full aspect-[9/16] bg-[#0A0B10] overflow-hidden flex flex-col justify-between">
          {videoUrl ? (
            <video
              src={videoUrl}
              poster={slides[0]?.imageUrl}
              className="absolute inset-0 w-full h-full object-cover"
              loop
              playsInline
              muted={isReelMuted}
              autoPlay={false}
              id={`reel-video-${post.id}`}
              onTimeUpdate={(e) => setReelCurrentTime(Math.floor(e.currentTarget.currentTime))}
              onClick={() => handleTogglePlay()}
            />
          ) : slides[0]?.imageUrl ? (
            <Image
              src={slides[0].imageUrl}
              alt={post.title}
              fill
              sizes="(max-width: 768px) 100vw, 320px"
              className="object-cover"
            />
          ) : (
            <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center text-muted-foreground">
              <Video className="h-10 w-10 text-primary mb-2 animate-pulse" />
              <p className="text-xs font-semibold text-foreground">Instagram Reel</p>
              <p className="text-[11px] text-muted-foreground mt-1">Generating local 9:16 MP4 video...</p>
            </div>
          )}

          {/* Top Reels Header Overlay */}
          <div className="relative z-10 flex items-center justify-between p-3.5 bg-gradient-to-b from-black/80 via-black/40 to-transparent">
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold tracking-tight">Reels</span>
              <Badge variant="outline" className="text-[9px] font-mono border-white/30 text-white/90 bg-black/40 px-1.5 py-0">
                {reelCurrentTime > 0 ? `${reelCurrentTime}s / ${duration}s` : `${duration}s`}
              </Badge>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  const vid = document.getElementById(`reel-video-${post.id}`) as HTMLVideoElement | null;
                  const nextMuted = !isReelMuted;
                  setIsReelMuted(nextMuted);
                  if (vid) vid.muted = nextMuted;
                }}
                className="px-2 py-1 rounded-full bg-black/60 border border-white/25 text-white hover:bg-black/80 transition-colors flex items-center gap-1.5 shadow-lg backdrop-blur-sm"
                title={isReelMuted ? 'Turn Sound On' : 'Mute Sound'}
              >
                {isReelMuted ? (
                  <>
                    <VolumeX className="h-3.5 w-3.5 text-rose-400" />
                    <span className="text-[9px] font-mono font-bold text-rose-300">MUTED</span>
                  </>
                ) : (
                  <>
                    <Volume2 className="h-3.5 w-3.5 text-emerald-400 animate-pulse" />
                    <span className="text-[9px] font-mono font-bold text-emerald-300">SOUND ON</span>
                  </>
                )}
              </button>
              <Camera className="h-4 w-4 text-white/90" />
            </div>
          </div>

          {/* Center Play Overlay Icon (when paused or clicking) */}
          <div
            onClick={(e) => handleTogglePlay(e)}
            className="absolute inset-0 flex items-center justify-center cursor-pointer z-10"
          >
            {!isReelPlaying && (
              <div className="w-16 h-16 rounded-full bg-black/70 border border-white/40 flex items-center justify-center shadow-2xl backdrop-blur-md transition-transform hover:scale-110 group">
                <Play className="h-7 w-7 fill-white text-white ml-1 group-hover:scale-105 transition-transform" />
              </div>
            )}
          </div>

          {/* Right Floating Actions (Instagram style) */}
          <div className="relative z-10 self-end mr-3 flex flex-col items-center gap-3.5 text-white mb-14">
            <div className="flex flex-col items-center">
              <Heart className="h-5 w-5 stroke-[1.8] drop-shadow" />
              <span className="text-[9px] font-mono mt-0.5 font-medium">1.4k</span>
            </div>
            <div className="flex flex-col items-center">
              <MessageCircle className="h-5 w-5 stroke-[1.8] drop-shadow" />
              <span className="text-[9px] font-mono mt-0.5 font-medium">84</span>
            </div>
            <div className="flex flex-col items-center">
              <Send className="h-5 w-5 stroke-[1.8] drop-shadow" />
              <span className="text-[9px] font-mono mt-0.5 font-medium">210</span>
            </div>
            <MoreHorizontal className="h-5 w-5 drop-shadow" />
            <div className="w-6 h-6 rounded-md border-2 border-white overflow-hidden bg-zinc-800 animate-spin-slow">
              <div className="w-full h-full bg-primary/40 flex items-center justify-center text-[8px] font-bold">♪</div>
            </div>
          </div>

          {/* Bottom Captions & Account Overlay */}
          <div className="relative z-10 p-3 bg-gradient-to-t from-black/95 via-black/70 to-transparent space-y-1">
            <div className="flex items-center gap-2">
              <div className="w-6 h-6 rounded-full bg-primary/20 border border-primary flex items-center justify-center text-[9px] font-bold text-primary">
                RG
              </div>
              <span className="text-xs font-bold">regardless.ai</span>
              <span className="text-[9px] text-white/70 font-mono">• Follow</span>
            </div>

            <p className="text-[11px] leading-snug line-clamp-2 text-white/95 font-medium">
              {caption}
            </p>

            <div className="flex items-center gap-1.5 text-[10px] text-white/85 font-mono pt-0.5">
              <div className="flex items-end gap-0.5 h-3">
                <div className={`w-0.5 bg-emerald-400 rounded-full ${isReelPlaying && !isReelMuted ? 'animate-bounce' : 'h-1.5'}`} style={{ height: isReelPlaying && !isReelMuted ? '10px' : '6px' }} />
                <div className={`w-0.5 bg-emerald-400 rounded-full ${isReelPlaying && !isReelMuted ? 'animate-bounce' : 'h-2'}`} style={{ height: isReelPlaying && !isReelMuted ? '12px' : '8px' }} />
                <div className={`w-0.5 bg-emerald-400 rounded-full ${isReelPlaying && !isReelMuted ? 'animate-bounce' : 'h-1'}`} style={{ height: isReelPlaying && !isReelMuted ? '8px' : '4px' }} />
              </div>
              <span className="truncate">Original audio - regardless.ai • Tech Briefing Beat</span>
            </div>
          </div>
        </div>
      </div>
    );
  };

  const renderPinterestPin = () => (
    <div className="relative max-w-xs mx-auto bg-card rounded-none border border-border shadow-[4px_4px_0_0_var(--border)] overflow-hidden">
      {imageLoading[slides[0]?.id || ''] ? (
        <div className="aspect-[2/3] flex items-center justify-center bg-muted">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
      ) : slides[0]?.imageUrl ? (
        <div className="relative w-full aspect-[2/3]">
          <Image
            src={slides[0].imageUrl!}
            alt={altTexts[0] || 'Pinterest Pin'}
            fill
            className="object-cover"
            onLoad={() => handleImageLoad(slides[0].id)}
            onError={() => handleImageError(slides[0].id)}
          />
        </div>
      ) : (
        <div className="aspect-[2/3] flex items-center justify-center bg-muted text-muted-foreground">
          <ImageIcon className="h-12 w-12" />
          <p>No image generated</p>
        </div>
      )}

      {(slides[0]?.headline || slides[0]?.text) && (
        <div className="absolute bottom-0 left-0 right-0 p-4 bg-gradient-to-t from-black/70 to-transparent text-white">
          {slides[0].headline && <h3 className="font-bold text-lg mb-1">{slides[0].headline}</h3>}
          {slides[0].text && <p className="text-sm opacity-90">{slides[0].text}</p>}
        </div>
      )}
    </div>
  );

  const renderLinkedInPost = () => {
    const isCarousel = format === 'carousel' || slides.length > 1;
    const currentSlide = slides[activeSlide] || slides[0];

    return (
      <div className="max-w-2xl mx-auto bg-card rounded-none border border-border shadow-[4px_4px_0_0_var(--border)] overflow-hidden">
        {/* Author Header */}
        <div className="p-4 border-b border-border flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-none border border-border bg-surface flex items-center justify-center font-mono">
              <span className="text-primary font-bold">U</span>
            </div>
            <div>
              <p className="font-semibold text-sm">Your Name</p>
              <p className="text-xs text-muted-foreground font-mono">Engineering & Tech Insights • Just now</p>
            </div>
          </div>
          <span className="text-xs font-mono px-2 py-0.5 border border-border bg-surface text-muted-foreground uppercase">
            {isCarousel ? 'Document Carousel' : format === 'text' ? 'Text Post' : 'Image Post'}
          </span>
        </div>

        {/* Post Text Body */}
        <div className="p-4 space-y-4">
          <p className="whitespace-pre-wrap font-sans text-sm leading-relaxed">{caption}</p>

          {/* LinkedIn Document Carousel Player */}
          {isCarousel ? (
            <div className="rounded-none border border-border overflow-hidden bg-black/90 shadow-sm">
              {/* Document Header Bar */}
              <div className="px-3.5 py-2.5 bg-black/80 border-b border-white/10 flex items-center justify-between text-white text-xs font-mono">
                <div className="flex items-center gap-2 min-w-0">
                  <FileText className="h-4 w-4 text-primary shrink-0" />
                  <span className="truncate font-semibold text-white/90">
                    {post.title || 'Technical Document Breakdown'}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0 bg-white/10 px-2 py-0.5 rounded-none border border-white/10">
                  <span className="text-white/80">{activeSlide + 1} / {slides.length}</span>
                </div>
              </div>

              {/* Main Slide Viewer Canvas (4:5 Aspect Ratio) */}
              <div className="relative w-full aspect-[4/5] bg-[#0c0d12] flex items-center justify-center overflow-hidden">
                {isCurrentSlideGenerating || imageLoading[currentSlide?.id || ''] ? (
                  <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/80 text-white gap-2 z-10">
                    <Loader2 className="h-8 w-8 animate-spin text-primary" />
                    <p className="text-xs text-muted-foreground animate-pulse font-mono">
                      Rendering Slide {activeSlide + 1} card...
                    </p>
                  </div>
                ) : currentSlide?.imageUrl ? (
                  <Image
                    src={currentSlide.imageUrl}
                    alt={altTexts[activeSlide] || `Slide ${activeSlide + 1}`}
                    fill
                    sizes="(max-width: 768px) 100vw, 600px"
                    className="object-contain"
                    onLoad={() => handleImageLoad(currentSlide.id)}
                    onError={() => handleImageError(currentSlide.id)}
                  />
                ) : (
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-muted-foreground p-6 text-center">
                    <ImageIcon className="h-10 w-10 text-muted-foreground/40 mb-2" />
                    <p className="text-xs font-medium text-muted-foreground mb-3 font-mono">
                      Slide {activeSlide + 1} card not generated
                    </p>
                    <Button
                      size="sm"
                      onClick={() => handleGenerateImage(currentSlide?.id)}
                      disabled={generatingSlideId !== null}
                      className="gap-1.5 text-xs font-mono font-bold bg-primary text-primary-foreground border border-primary hover:opacity-90 rounded-none"
                    >
                      <ImageIcon className="h-3.5 w-3.5" />
                      Render Slide {activeSlide + 1} Card
                    </Button>
                  </div>
                )}

                {/* Left/Right Navigation Buttons */}
                <button
                  type="button"
                  onClick={() => setActiveSlide((prev) => (prev === 0 ? slides.length - 1 : prev - 1))}
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 p-2 bg-black/75 hover:bg-black text-white rounded-none border border-white/20 transition-all z-20 cursor-pointer shadow-lg"
                  aria-label="Previous slide"
                >
                  <ChevronLeft className="h-5 w-5" />
                </button>
                <button
                  type="button"
                  onClick={() => setActiveSlide((prev) => (prev === slides.length - 1 ? 0 : prev + 1))}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-2 bg-black/75 hover:bg-black text-white rounded-none border border-white/20 transition-all z-20 cursor-pointer shadow-lg"
                  aria-label="Next slide"
                >
                  <ChevronRight className="h-5 w-5" />
                </button>
              </div>

              {/* Document Footer Bar & Scrubber */}
              <div className="px-3.5 py-2 bg-black/85 border-t border-white/10 flex items-center justify-between text-xs font-mono text-white/70">
                <div className="flex items-center gap-1.5 overflow-x-auto py-1 max-w-[70%]">
                  {slides.map((_, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setActiveSlide(idx)}
                      className={cn(
                        'px-2 py-0.5 text-[10px] font-mono transition-all border',
                        idx === activeSlide
                          ? 'border-primary bg-primary text-primary-foreground font-bold'
                          : 'border-white/20 bg-white/5 text-white/70 hover:bg-white/15'
                      )}
                    >
                      {idx + 1}
                    </button>
                  ))}
                </div>
                <span className="text-[11px] text-white/60">
                  Slide {activeSlide + 1} of {slides.length}
                </span>
              </div>
            </div>
          ) : slides[0]?.imageUrl ? (
            /* Single Image Preview */
            <div className="rounded-none border border-border overflow-hidden">
              {imageLoading[slides[0].id] ? (
                <div className="aspect-video flex items-center justify-center bg-surface">
                  <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
                </div>
              ) : (
                <div className="relative aspect-video">
                  <Image
                    src={slides[0].imageUrl}
                    alt={altTexts[0] || 'LinkedIn Post Image'}
                    fill
                    className="object-cover"
                    onLoad={() => handleImageLoad(slides[0].id)}
                    onError={() => handleImageError(slides[0].id)}
                  />
                </div>
              )}
            </div>
          ) : null}

          {/* Hashtags */}
          <div className="flex flex-wrap gap-1.5 pt-1">
            {hashtags.map((tag, idx) => (
              <span
                key={idx}
                className="px-2 py-0.5 text-xs font-mono bg-surface text-foreground dark:text-primary border border-border rounded-none cursor-pointer hover:border-foreground dark:hover:border-primary"
                onClick={() => copyToClipboard(tag, `hashtag-${idx}`)}
              >
                {copiedField === `hashtag-${idx}` ? <Check className="inline h-3 w-3 ml-1" /> : tag}
              </span>
            ))}
          </div>
        </div>

        {/* Engagement Footer */}
        <div className="p-4 border-t flex items-center justify-between text-xs font-mono text-muted-foreground bg-surface/50">
          <span>{isCarousel ? `${slides.length}-Slide Document` : format === 'text' ? 'Text Commentary' : 'Image Post'}</span>
          <div className="flex gap-4">
            <button type="button" className="hover:text-foreground dark:hover:text-primary transition-colors">Like</button>
            <button type="button" className="hover:text-foreground dark:hover:text-primary transition-colors">Comment</button>
            <button type="button" className="hover:text-foreground dark:hover:text-primary transition-colors">Repost</button>
            <button type="button" className="hover:text-foreground dark:hover:text-primary transition-colors">Send</button>
          </div>
        </div>
      </div>
    );
  };

  const isVideo = post.content?.format === 'video' || !!post.content?.reel;
  const isSingleImage = post.content?.format === 'single-image' || (!isVideo && slides.length <= 1);

  const renderPreview = () => {
    return (
      <div className="flex flex-col items-center">
        {post.platform === 'INSTAGRAM' && (
          isVideo ? renderInstagramReel() : isSingleImage ? renderInstagramSingleImage() : renderInstagramCarousel()
        )}
        {post.platform === 'PINTEREST' && renderPinterestPin()}
        {post.platform === 'LINKEDIN' && renderLinkedInPost()}

        {/* Action Controls to Regenerate Slide Image / Download Reel */}
        {isVideo ? (
          <div className="mt-4 w-full max-w-sm flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-2">
              {post.content?.reel?.videoUrl && (
                <a
                  href={post.content.reel.videoUrl}
                  download={`reel-${post.id}.mp4`}
                  className="flex-1"
                >
                  <Button size="sm" className="w-full text-xs gap-1.5 bg-primary text-primary-foreground font-bold rounded-none">
                    <Download className="h-3.5 w-3.5" />
                    Download Reel (.mp4)
                  </Button>
                </a>
              )}
              <Button
                size="sm"
                variant="outline"
                onClick={() => handleGenerateImage(slides[0]?.id, undefined, false, 'template')}
                disabled={generatingSlideId !== null}
                className="text-xs gap-1.5 flex-1 rounded-none border-border"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Regenerate Poster
              </Button>
            </div>
          </div>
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
                  <label className="text-[11px] font-mono font-bold uppercase tracking-wider text-muted-foreground">Slide {activeSlide + 1} Headline</label>
                  <input
                    type="text"
                    value={customHeadline}
                    onChange={(e) => setCustomHeadline(e.target.value)}
                    className="w-full mt-1 px-2.5 py-1.5 text-xs font-mono bg-background border border-border rounded-none focus:outline-none focus:ring-1 focus:ring-primary"
                    placeholder="Headline..."
                  />
                </div>
                <div>
                  <label className="text-[11px] font-mono font-bold uppercase tracking-wider text-muted-foreground">Slide {activeSlide + 1} Take / Insight</label>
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
                  onClick={() => handleGenerateImage(slides[activeSlide]?.id, undefined, false, 'template', customHeadline, customTake)}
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
  };

  return (
    <TooltipProvider>
      <Card className="h-full flex flex-col" elevation="raised">
        <CardHeader className="pb-3" padding="comfortable">
          <div className="flex items-start justify-between gap-4">
            <div className="flex-1 min-w-0">
              <div className="flex items-center flex-wrap gap-2 mb-2">
                <CardTitle className="text-lg truncate">{post.title}</CardTitle>
                <Badge variant="outline" className={cn('font-mono text-[10px] font-medium', STATUS_CONFIG[post.status].className)}>
                  {STATUS_CONFIG[post.status].label}
                </Badge>
                <Badge variant="outline" className={cn('font-mono text-[10px] font-semibold uppercase tracking-wider', PLATFORM_COLORS[post.platform])}>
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
                <span className="flex items-center gap-1">
                  <span className="capitalize">{isVideo ? 'Reel' : isSingleImage ? 'Single Image' : format}</span>
                </span>
              </div>
              {post.status === 'SCHEDULED' && scheduledDate ? (
                <div className="mt-3 flex items-center justify-between p-3 rounded-none bg-primary text-primary-foreground border border-primary">
                  <div className="flex items-center gap-2 text-xs font-semibold">
                    <Calendar className="h-4 w-4 text-primary-foreground shrink-0" />
                    <span>Auto-publishing scheduled for <strong className="font-mono">{scheduledDate.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })} at {scheduledDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</strong></span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <Button size="sm" variant="outline" onClick={() => setShowScheduleModal(true)} className="h-7 text-xs font-mono font-bold bg-black text-white border-black hover:bg-black/90">
                      Change Time
                    </Button>
                    <Button size="sm" variant="ghost" onClick={handleUnscheduleClick} className="h-7 text-xs font-mono font-semibold text-black hover:bg-black/10">
                      Cancel
                    </Button>
                  </div>
                </div>
              ) : scheduledDate ? (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Badge variant="outline" className="shrink-0 gap-1 mt-2 rounded-none font-mono">
                      <Calendar className="h-3 w-3" />
                      <span>{scheduledDate.toLocaleDateString()} at {scheduledDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                    </Badge>
                  </TooltipTrigger>
                  <TooltipContent side="bottom" align="end">Scheduled</TooltipContent>
                </Tooltip>
              ) : null}
            </div>
          </div>
        </CardHeader>

        <CardContent className="flex-1 p-0">
          <Tabs defaultValue="preview" className="h-full" onValueChange={(v) => { setActiveSlide(0); }}>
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
                        Duration: {post.content?.reel?.durationSeconds || 45}s • Max 1 minute duration • Stored locally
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
                            <span className="text-xs font-mono font-bold text-primary">SCENE {scene.sceneNumber || idx + 1}</span>
                            <Badge variant="outline" className="text-[10px] font-mono border-border">{scene.timeRange || `Beat ${idx + 1}`}</Badge>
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
                      onClick={() => handleGenerateImage(undefined, undefined, false, 'template')}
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

                {slides.map((slide, idx) => (
                  <Card key={slide.id} className={cn(activeSlide === idx && 'ring-2 ring-primary')}>
                    <CardContent className="p-4">
                      <div className="flex items-start justify-between gap-4 mb-4">
                        <div className="flex items-center gap-2">
                          <span className="text-xs text-muted-foreground font-mono">Slide {idx + 1}</span>
                          <Badge variant="outline" className="text-xs capitalize">{slide.type}</Badge>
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
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => setActiveSlide(idx)}
                                className={cn(
                                  'text-xs h-7 px-2',
                                  activeSlide === idx && 'bg-foreground text-primary dark:bg-primary/10 dark:text-primary'
                                )}
                              >
                                {activeSlide === idx ? 'Viewing' : 'Select'}
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent side="top">Show in preview</TooltipContent>
                          </Tooltip>
                        </div>
                      </div>

                      {slide.imageUrl && (
                        <div className="relative aspect-video rounded-none overflow-hidden bg-surface mb-3 border border-border">
                          {imageLoading[slide.id] ? (
                            <div className="absolute inset-0 flex items-center justify-center">
                              <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
                            </div>
                          ) : (
                            <div className="relative w-full h-full">
                              <Image
                                src={slide.imageUrl}
                                alt={altTexts[idx] || `Slide ${idx + 1}`}
                                fill
                                className="object-cover"
                                onLoad={() => handleImageLoad(slide.id)}
                                onError={() => handleImageError(slide.id)}
                              />
                            </div>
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
                ))}
              </div>
            )}
            </TabsContent>

            <TabsContent value="caption" className="flex-1 p-4 overflow-auto">
              <div className="space-y-5 max-w-2xl mx-auto">
                {/* Caption Actions Bar */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-2 border-b">
                  <div>
                    <h3 className="text-sm font-semibold flex items-center gap-1.5">
                      <MessageSquare className="h-4 w-4 text-foreground dark:text-primary" />
                      Caption & Hashtags
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      {caption ? `${caption.split(/\s+/).filter(Boolean).length} words • ${caption.length} chars` : 'No caption'}
                    </p>
                  </div>

                  <div className="flex items-center flex-wrap gap-2">
                    <Button
                      variant={isEditingCaption ? "secondary" : "outline"}
                      size="sm"
                      onClick={() => {
                        setIsEditingCaption(!isEditingCaption);
                        if (showRegenerateCaptionPrompt) setShowRegenerateCaptionPrompt(false);
                      }}
                      className="gap-1.5 text-xs font-medium h-8"
                    >
                      <Edit3 className="h-3.5 w-3.5 text-foreground dark:text-primary" />
                      {isEditingCaption ? 'Cancel Edit' : 'Edit Caption'}
                    </Button>

                    <Button
                      variant={showRegenerateCaptionPrompt ? "secondary" : "outline"}
                      size="sm"
                      onClick={() => {
                        setShowRegenerateCaptionPrompt(!showRegenerateCaptionPrompt);
                        if (isEditingCaption) setIsEditingCaption(false);
                      }}
                      disabled={isRegeneratingCaption}
                      className="gap-1.5 text-xs font-medium h-8 border-border dark:border-primary/30 text-foreground dark:text-primary hover:bg-muted dark:hover:bg-primary/10"
                    >
                      {isRegeneratingCaption ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="h-3.5 w-3.5 text-foreground dark:text-primary" />
                      )}
                      Regenerate with AI
                    </Button>

                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => copyToClipboard(caption, 'caption')}
                          className="gap-1 text-xs h-8 px-2.5"
                        >
                          <Copy className="h-3.5 w-3.5" />
                          {copiedField === 'caption' ? 'Copied!' : 'Copy'}
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent side="top">{copiedField === 'caption' ? 'Copied!' : 'Copy caption'}</TooltipContent>
                    </Tooltip>
                  </div>
                </div>

                {/* AI Regenerate Prompt Bar */}
                {showRegenerateCaptionPrompt && (
                  <div className="rounded-none border border-border dark:border-primary bg-surface p-4 space-y-3 animate-in fade-in duration-150">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Sparkles className="h-4 w-4 text-foreground dark:text-primary" />
                        <span className="text-xs font-mono font-bold uppercase tracking-wider text-foreground">AI Caption Copilot</span>
                      </div>
                      <span className="text-[11px] font-mono text-muted-foreground">Add specific guidance or comment</span>
                    </div>

                    <div className="flex gap-2">
                      <Input
                        placeholder="e.g. Make it punchier, emphasize Meta vs Google chips, add strong call to action..."
                        value={captionAiComment}
                        onChange={(e) => setCaptionAiComment(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !isRegeneratingCaption) {
                            e.preventDefault();
                            handleRegenerateCaption();
                          }
                        }}
                        disabled={isRegeneratingCaption}
                        className="h-9 text-xs bg-background"
                      />
                      <Button
                        size="sm"
                        onClick={() => handleRegenerateCaption()}
                        disabled={isRegeneratingCaption}
                        className="h-9 text-xs font-mono font-bold shrink-0 bg-primary text-primary-foreground hover:opacity-90 gap-1.5 px-3.5 border border-primary rounded-none"
                      >
                        {isRegeneratingCaption ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            Regenerating...
                          </>
                        ) : (
                          <>
                            <Sparkles className="h-3.5 w-3.5" />
                            Generate
                          </>
                        )}
                      </Button>
                    </div>

                    {/* Quick Preset Chips */}
                    <div className="flex items-center flex-wrap gap-1.5 pt-0.5">
                      <span className="text-[11px] font-mono text-muted-foreground mr-1">Presets:</span>
                      {[
                        { label: 'Punchier & bolder', icon: Flame, comment: 'Make it punchier, bolder, and more provocative' },
                        { label: 'More sarcastic tone', icon: Zap, comment: 'Enhance the sarcastic and opinionated brand voice' },
                        { label: 'Strong call to action', icon: Target, comment: 'End with an irresistible question and strong call to action' },
                        { label: 'Shorter (under 3 lines)', icon: TrendingDown, comment: 'Keep it super concise, under 3 lines with high impact' },
                      ].map((preset, idx) => {
                        const Icon = preset.icon;
                        return (
                          <button
                            key={idx}
                            type="button"
                            disabled={isRegeneratingCaption}
                            onClick={() => {
                              setCaptionAiComment(preset.comment);
                              handleRegenerateCaption(preset.comment);
                            }}
                            className="inline-flex items-center gap-1 text-[10px] font-mono font-medium bg-background hover:bg-primary hover:text-primary-foreground border border-border px-2 py-0.5 rounded-none transition-colors"
                          >
                            <Icon className="h-3 w-3" />
                            <span>{preset.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Manual Edit Mode */}
                {isEditingCaption ? (
                  <div className="rounded-none border border-border bg-card p-4 space-y-4">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-semibold text-foreground">Edit Caption Text</label>
                        <span className="text-[11px] text-muted-foreground">
                          {editedCaptionText.length} characters • {editedCaptionText.split(/\s+/).filter(Boolean).length} words
                        </span>
                      </div>
                      <Textarea
                        rows={9}
                        value={editedCaptionText}
                        onChange={(e) => setEditedCaptionText(e.target.value)}
                        placeholder="Write your custom caption..."
                        className="text-sm font-sans leading-relaxed resize-y bg-background"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-foreground">Edit Hashtags</label>
                      <Input
                        value={editedHashtagsText}
                        onChange={(e) => setEditedHashtagsText(e.target.value)}
                        placeholder="#tech #ai #programming #nvidia #coding"
                        className="text-xs bg-background"
                      />
                      <p className="text-[10px] text-muted-foreground">Separate hashtags with spaces or commas</p>
                    </div>

                    <div className="flex items-center justify-end gap-2 pt-2 border-t">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setEditedCaptionText(caption);
                          setEditedHashtagsText(hashtags.join(' '));
                          setIsEditingCaption(false);
                        }}
                        disabled={isSavingCaption}
                        className="text-xs h-8"
                      >
                        Cancel
                      </Button>
                      <Button
                        size="sm"
                        onClick={handleSaveEditedCaption}
                        disabled={isSavingCaption}
                        className="text-xs font-semibold h-8 bg-primary text-primary-foreground gap-1.5"
                      >
                        {isSavingCaption ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            Saving...
                          </>
                        ) : (
                          <>
                            <Check className="h-3.5 w-3.5" />
                            Save Caption
                          </>
                        )}
                      </Button>
                    </div>
                  </div>
                ) : (
                  /* Standard Display Mode */
                  <>
                    <div>
                      <div className="p-4 bg-surface rounded-none border border-border whitespace-pre-wrap text-xs font-mono leading-relaxed text-foreground select-text">
                        {caption || <span className="text-muted-foreground italic font-mono">No caption generated yet. Click &apos;Regenerate with AI&apos; or &apos;Edit Caption&apos;.</span>}
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <p className="text-xs font-mono font-bold uppercase tracking-wider text-muted-foreground">Hashtags ({hashtags.length})</p>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => copyToClipboard(hashtags.join(' '), 'hashtags')}
                              className="gap-1 text-xs font-mono h-7 px-2 rounded-none border-border"
                            >
                              <Copy className="h-3.5 w-3.5" />
                              {copiedField === 'hashtags' ? 'Copied!' : 'Copy all'}
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent side="top">{copiedField === 'hashtags' ? 'Copied!' : 'Copy all hashtags'}</TooltipContent>
                        </Tooltip>
                      </div>
                      <div className="flex flex-wrap gap-1.5 p-3 bg-surface rounded-none border border-border">
                        {hashtags.map((tag, idx) => (
                          <Badge
                            key={idx}
                            variant="secondary"
                            className="cursor-pointer hover:bg-secondary/80 text-xs py-0.5 font-mono rounded-none border"
                            onClick={() => copyToClipboard(tag, `tag-${idx}`)}
                          >
                            {tag}
                            {copiedField === `tag-${idx}` && <Check className="h-3 w-3 ml-1 text-green-600" />}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  </>
                )}

                {altTexts.length > 0 && (
                  <div>
                    <p className="text-xs font-medium text-muted-foreground mb-2">Alt Text for Screen Readers</p>
                    <div className="space-y-1.5">
                      {altTexts.map((alt, idx) => (
                        <div key={idx} className="p-2.5 bg-surface rounded-none border border-border text-xs font-mono">
                          <span className="font-bold text-muted-foreground">Slide {idx + 1}:</span> {alt}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </TabsContent>

            <TabsContent value="versions" className="flex-1 p-4 overflow-auto">
              <div className="space-y-3">
                {post.versions
                  .slice()
                  .sort((a, b) => b.version - a.version)
                  .map((version) => (
                    <Card key={version.version}>
                      <CardContent className="p-4">
                        <div className="flex items-start justify-between gap-4">
                          <div>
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
                          </div>
                        </div>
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
              <label htmlFor="revision-feedback" className="block text-sm font-medium mb-1">Revision Feedback</label>
              <textarea
                id="revision-feedback"
                value={revisionFeedback}
                onChange={(e) => setRevisionFeedback(e.target.value)}
                placeholder="Describe what you'd like to change (e.g., 'make slide 3 punchier', 'different angle for the hook')..."
                className="w-full min-h-[80px] p-3 border border-border rounded-none text-xs font-mono focus:ring-1 focus:ring-primary focus:outline-none bg-surface text-foreground"
                rows={3}
              />
              <div className="flex justify-end gap-2">
                <Button variant="outline" size="sm" onClick={() => { setShowRevisionInput(false); setRevisionFeedback(''); }}>
                  Cancel
                </Button>
                <Button
                  size="sm"
                  onClick={() => handleReviseClick(revisionFeedback)}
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
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button variant="outline" onClick={() => setShowRevisionInput(true)} className="flex-1 sm:flex-initial gap-1">
                        <MessageSquare className="h-4 w-4" />
                        Request Revision
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent side="bottom">Request a revision</TooltipContent>
                  </Tooltip>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button onClick={handleApproveClick} className="flex-1 sm:flex-initial gap-1">
                        <Check className="h-4 w-4" />
                        Approve
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent side="bottom">Approve this draft</TooltipContent>
                  </Tooltip>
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
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        variant="outline"
                        className="flex-1 sm:flex-initial gap-1 rounded-none border border-border"
                        disabled={isPublishing}
                        onClick={() => setShowScheduleModal(true)}
                      >
                        <Calendar className="h-4 w-4" />
                        Schedule Post
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent side="bottom">Choose date & time to auto-publish</TooltipContent>
                  </Tooltip>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button variant="outline" disabled={isPublishing} onClick={() => setShowRevisionInput(true)} className="gap-1 rounded-none border border-border">
                        <RotateCcw className="h-4 w-4" />
                        Revise
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent side="bottom">Request revision</TooltipContent>
                  </Tooltip>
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

                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button variant="outline" disabled={isPublishing} onClick={() => setShowRevisionInput(true)} className="gap-1 rounded-none border border-border">
                        <RotateCcw className="h-4 w-4" />
                        Revise
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent side="bottom">Request revision</TooltipContent>
                  </Tooltip>
                </>
              ) : post.status === 'POSTED' ? (
                <Badge className="badge-posted gap-1">
                  <Check className="h-3 w-3" />
                  Published
                </Badge>
              ) : post.status === 'FAILED' ? (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button variant="outline" disabled={isPublishing} onClick={handlePublishClick} className="gap-1">
                      {isPublishing ? <Loader2 className="h-4 w-4 animate-spin" /> : <RotateCcw className="h-4 w-4" />}
                      Retry Publish
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent side="bottom">Retry publishing</TooltipContent>
                </Tooltip>
              ) : (
                <Button disabled={isPublishing} onClick={handleApproveClick}>Approve</Button>
              )}

              {onDelete && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="text-destructive hover:bg-destructive/10 ml-auto"
                      onClick={() => onDelete(post.id)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent side="bottom">Delete draft</TooltipContent>
                </Tooltip>
              )}
            </div>
          )}
        </CardContent>

        <ScheduleModal
          open={showScheduleModal}
          onClose={() => setShowScheduleModal(false)}
          onConfirm={(date) => handleScheduleClick(date)}
          platform={post.platform}
          postTitle={post.title}
          initialDate={post.scheduledAt}
        />
      </Card>
    </TooltipProvider>
  );
}
