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
  ShieldCheck,
  AlertTriangle,
  ShieldAlert,
  ArrowRight,
  Link2,
} from 'lucide-react';
import Image from 'next/image';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { TooltipProvider } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { Platform, PostContent, PostStatus, PinterestBoard } from '@/types';
import { CreativeDirection, parseCreativeDirection } from '@/lib/creative-direction';
import { getPlatformSpec } from '@/lib/platform-specs';
import { validateAffiliateDestinationUrl } from '@/lib/pinterest-affiliate';
import { ScheduleModal } from './ScheduleModal';
import { CreativeDirectionPanel } from './preview/CreativeDirectionPanel';
import { InstagramPreviewCard } from './preview/InstagramPreviewCard';
import { ReelActionControls, ReelPreviewCard } from './preview/ReelPreviewCard';
import { LinkedInPreviewCard, PinterestPreviewCard } from './preview/LinkedInPinterestPreview';
import { CaptionEditorCard } from './preview/CaptionEditorCard';
import { CritiquePanel } from './preview/CritiquePanel';

interface DraftPreviewProps {
  post: {
    id: string;
    platform: Platform;
    title: string;
    status: PostStatus;
    content: PostContent;
    scheduledAt?: Date | string | null;
    currentVersion: number;
    versions: Array<{
      version: number;
      content: PostContent;
      feedback?: string | null;
      createdAt: Date | string;
    }>;
    ideaTitle?: string;
  };
  onRevise: (postId: string, feedback: string) => void | Promise<void>;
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
  const [isRevising, setIsRevising] = useState(false);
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
  const [editedHashtagsText, setEditedHashtagsText] = useState(
    (post.content?.hashtags || []).join(' ')
  );
  const [isSavingCaption, setIsSavingCaption] = useState(false);
  const [showRegenerateCaptionPrompt, setShowRegenerateCaptionPrompt] = useState(false);
  const [captionAiComment, setCaptionAiComment] = useState('');
  const [isRegeneratingCaption, setIsRegeneratingCaption] = useState(false);
  const [activeTab, setActiveTab] = useState('preview');
  const [isCheckingFacts, setIsCheckingFacts] = useState(false);
  const [isApplyingCritique, setIsApplyingCritique] = useState(false);
  const [pinDestinationUrl, setPinDestinationUrl] = useState(post.content?.destinationUrl || '');
  const [pinBoardId, setPinBoardId] = useState(post.content?.boardId || '');
  const [pinBoardName, setPinBoardName] = useState(post.content?.boardName || '');
  const [pinDisclosure, setPinDisclosure] = useState(Boolean(post.content?.affiliateDisclosure));
  const [pinBoards, setPinBoards] = useState<PinterestBoard[]>([]);
  const [pinDefaultBoardId, setPinDefaultBoardId] = useState<string | null>(null);
  const [pinDefaultBoardName, setPinDefaultBoardName] = useState<string | null>(null);
  const [showNewPinBoard, setShowNewPinBoard] = useState(false);
  const [newPinBoardName, setNewPinBoardName] = useState('');
  const [isCreatingPinBoard, setIsCreatingPinBoard] = useState(false);
  const [newPinBoardError, setNewPinBoardError] = useState<string | null>(null);
  const [isSavingPinMeta, setIsSavingPinMeta] = useState(false);
  const [pinMetaSavedMsg, setPinMetaSavedMsg] = useState<string | null>(null);

  const { slides = [], caption = '', hashtags = [], format, altTexts = [] } = post.content;
  const platformSpec = getPlatformSpec(post.platform);
  const critique = post.content?.critique;
  const scheduledDate = post.scheduledAt ? new Date(post.scheduledAt) : null;
  const reelStatus = post.content?.assetStatus?.reel?.status;
  const reelError = post.content?.assetStatus?.reel?.error;
  const isVideo = post.content?.format === 'video' || !!post.content?.reel;
  const isTextOnly = post.content?.format === 'text';
  const isPin = post.platform === 'PINTEREST' || post.content?.format === 'pin';
  const isSingleImage =
    !isTextOnly && (post.content?.format === 'single-image' || isPin || (!isVideo && slides.length <= 1));
  const isCurrentSlideGenerating =
    generatingSlideId === 'ALL' || generatingSlideId === slides[activeSlide]?.id;
  const currentSlideObj = slides[activeSlide] || slides[0];
  const captionWords = caption ? caption.split(/\s+/).filter(Boolean).length : 0;

  useEffect(() => {
    setPost(initialPost);
    setDirection(parseCreativeDirection(initialPost.content?.creativeDirection));
    setPinDestinationUrl(initialPost.content?.destinationUrl || '');
    setPinBoardId(initialPost.content?.boardId || '');
    setPinBoardName(initialPost.content?.boardName || '');
    setPinDisclosure(Boolean(initialPost.content?.affiliateDisclosure));
  }, [initialPost]);

  useEffect(() => {
    if (post.platform !== 'PINTEREST') return;
    let active = true;
    fetch('/api/platforms/pinterest/boards')
      .then((res) => res.json())
      .then((data) => {
        if (!active) return;
        if (Array.isArray(data?.boards)) {
          setPinBoards(data.boards);
        }
        setPinDefaultBoardId(typeof data?.defaultBoardId === 'string' ? data.defaultBoardId : null);
        setPinDefaultBoardName(
          typeof data?.defaultBoardName === 'string' ? data.defaultBoardName : null
        );
      })
      .catch(() => null);
    return () => {
      active = false;
    };
  }, [post.platform]);

  const handleQuickCreatePinBoard = async () => {
    const cleanName = newPinBoardName.trim();
    if (!cleanName) return;
    setIsCreatingPinBoard(true);
    setNewPinBoardError(null);
    try {
      const res = await fetch('/api/platforms/pinterest/boards', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: cleanName,
          privacy: 'PUBLIC',
          setAsDefault: !pinDefaultBoardId,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Could not create Pinterest board.');
      }
      if (data.board) {
        setPinBoards((prev) => [data.board, ...prev.filter((b) => b.id !== data.board.id)]);
        setPinBoardId(data.board.id);
        setPinBoardName(data.board.name);
      }
      if (data.defaultBoardId) setPinDefaultBoardId(data.defaultBoardId);
      if (data.defaultBoardName) setPinDefaultBoardName(data.defaultBoardName);
      setNewPinBoardName('');
      setShowNewPinBoard(false);
    } catch (err) {
      setNewPinBoardError(err instanceof Error ? err.message : 'Failed to create board.');
    } finally {
      setIsCreatingPinBoard(false);
    }
  };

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
    if (currentSlideObj) {
      setCustomHeadline(currentSlideObj.headline || (activeSlide === 0 ? post.title : ''));
      setCustomTake(currentSlideObj.body || currentSlideObj.text || '');
    }
  }, [activeSlide, post.title, currentSlideObj?.headline, currentSlideObj?.body, currentSlideObj?.text, currentSlideObj]);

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
        const usesTemplateCards =
          slides.length > 0 &&
          slides.every(
            (s) =>
              !s.imageUrl ||
              s.imageUrl.startsWith('/api/og/slide') ||
              /\/og-slide-/i.test(s.imageUrl)
          );
        const mode = resolved.visualMode === 'typography' || usesTemplateCards ? 'template' : 'ai';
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

  const handleRunFactCheck = async () => {
    if (isCheckingFacts) return;
    setIsCheckingFacts(true);
    try {
      const res = await fetch('/api/drafts', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ postId: post.id, action: 'critique' }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.post) setPost(data.post);
      }
    } catch (err) {
      console.error('Fact check failed:', err);
    } finally {
      setIsCheckingFacts(false);
    }
  };

  const handleApplyCritiqueFixes = async () => {
    if (isApplyingCritique) return;
    setIsApplyingCritique(true);
    try {
      const res = await fetch('/api/drafts', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ postId: post.id, action: 'apply_critique' }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.post) setPost(data.post);
      }
    } catch (err) {
      console.error('Applying critique fixes failed:', err);
    } finally {
      setIsApplyingCritique(false);
    }
  };

  const pinUrlCheck = validateAffiliateDestinationUrl(pinDestinationUrl);

  const handleSavePinterestMeta = async () => {
    if (!pinUrlCheck.valid || isSavingPinMeta) return;
    setIsSavingPinMeta(true);
    setPinMetaSavedMsg(null);
    try {
      const res = await fetch('/api/drafts', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          postId: post.id,
          action: 'update_pinterest_meta',
          destinationUrl: pinDestinationUrl.trim(),
          boardId: pinBoardId,
          boardName: pinBoardName,
          affiliateDisclosure: pinDisclosure,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.post) {
        setPost(data.post);
        setPinMetaSavedMsg('Saved');
        setTimeout(() => setPinMetaSavedMsg(null), 2000);
      }
    } catch (err) {
      console.error('Failed to save Pinterest metadata:', err);
    } finally {
      setIsSavingPinMeta(false);
    }
  };

  const renderActionButtons = () => (
    <div className="flex flex-wrap items-center gap-2 shrink-0">
      {post.status === 'DRAFTED' || post.status === 'IN_REVISION' ? (
        <>
          <Button
            size="sm"
            variant="outline"
            onClick={() => setShowRevisionInput((prev) => !prev)}
            className="gap-1.5 h-9 rounded-none border-2 shadow-none hover:bg-muted"
          >
            <MessageSquare className="h-3.5 w-3.5" />
            Revise
          </Button>
          <Button
            size="sm"
            onClick={() => {
              setPost((prev) => ({ ...prev, status: 'APPROVED' }));
              onApprove(post.id);
            }}
            className="gap-1.5 h-9 rounded-none border-2"
          >
            <Check className="h-3.5 w-3.5" />
            Approve
          </Button>
        </>
      ) : post.status === 'APPROVED' ? (
        <>
          {onPublish && (
            <Button
              size="sm"
              onClick={handlePublishClick}
              disabled={isPublishing}
              className="gap-1.5 h-9 bg-primary text-primary-foreground font-bold border-2 border-border rounded-none"
            >
              {isPublishing ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Publishing...
                </>
              ) : (
                <>
                  <Send className="h-3.5 w-3.5" />
                  Publish to {platformSpec.name}
                </>
              )}
            </Button>
          )}
          <Button
            size="sm"
            variant="outline"
            disabled={isPublishing}
            onClick={() => setShowScheduleModal(true)}
            className="gap-1.5 h-9 rounded-none border-2 shadow-none hover:bg-muted"
          >
            <Calendar className="h-3.5 w-3.5" />
            Schedule
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={isPublishing}
            onClick={() => setShowRevisionInput((prev) => !prev)}
            className="gap-1.5 h-9 rounded-none border-2 shadow-none hover:bg-muted"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Revise
          </Button>
        </>
      ) : post.status === 'SCHEDULED' ? (
        <>
          <Button
            size="sm"
            onClick={() => setShowScheduleModal(true)}
            disabled={isPublishing}
            className="gap-1.5 h-9 rounded-none border-2"
          >
            <Calendar className="h-3.5 w-3.5" />
            Reschedule
          </Button>
          {onPublish && (
            <Button
              size="sm"
              variant="outline"
              onClick={handlePublishClick}
              disabled={isPublishing}
              className="gap-1.5 h-9 rounded-none border-2 shadow-none hover:bg-muted"
            >
              {isPublishing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Send className="h-3.5 w-3.5" />
              )}
              Publish Now
            </Button>
          )}
          <Button
            size="sm"
            variant="outline"
            disabled={isPublishing}
            onClick={() => setShowRevisionInput((prev) => !prev)}
            className="gap-1.5 h-9 rounded-none border-2 shadow-none hover:bg-muted"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Revise
          </Button>
        </>
      ) : post.status === 'POSTED' ? (
        <Badge className="badge-posted gap-1 h-8 px-3 rounded-none font-mono text-xs">
          <Check className="h-3.5 w-3.5" />
          Published
        </Badge>
      ) : post.status === 'FAILED' ? (
        <Button
          size="sm"
          variant="outline"
          disabled={isPublishing}
          onClick={handlePublishClick}
          className="gap-1.5 h-9 rounded-none border-2 border-destructive text-destructive shadow-none"
        >
          {isPublishing ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <RotateCcw className="h-3.5 w-3.5" />
          )}
          Retry Publish
        </Button>
      ) : (
        <Button
          size="sm"
          disabled={isPublishing}
          onClick={() => {
            setPost((prev) => ({ ...prev, status: 'APPROVED' }));
            onApprove(post.id);
          }}
          className="h-9 rounded-none border-2"
        >
          Approve
        </Button>
      )}

      {onDelete && (
        <Button
          variant="outline"
          size="icon"
          className="h-9 w-9 rounded-none border-2 border-border text-muted-foreground hover:text-destructive hover:border-destructive hover:bg-destructive/10 shadow-none"
          onClick={() => onDelete(post.id)}
          title="Delete draft"
          aria-label="Delete draft"
        >
          <Trash2 className="h-4 w-4" />
        </Button>
      )}
    </div>
  );

  const renderPlatformPreviewCard = () => {
    if (post.platform === 'INSTAGRAM') {
      return isVideo ? (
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
      );
    }

    if (post.platform === 'PINTEREST') {
      return (
        <PinterestPreviewCard
          slides={slides}
          altTexts={altTexts}
          imageLoading={imageLoading}
          onImageLoad={handleImageLoad}
          onImageError={handleImageError}
          destinationUrl={pinDestinationUrl || post.content?.destinationUrl}
          boardName={pinBoardName || post.content?.boardName}
          affiliateDisclosure={pinDisclosure}
        />
      );
    }

    return (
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
    );
  };

  return (
    <TooltipProvider>
      <div className="border-2 border-border bg-card shadow-[4px_4px_0_0_var(--border)] overflow-hidden">
        {/* Editorial Studio Header + Top Action Bar */}
        <div className="p-4 sm:p-5 border-b border-border bg-card space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge
              variant="outline"
              className={cn(
                'font-mono text-[10px] font-bold uppercase tracking-wider rounded-none border',
                PLATFORM_COLORS[post.platform]
              )}
            >
              {PLATFORM_ICONS[post.platform]}
              {post.platform}
            </Badge>
            <Badge
              variant="outline"
              className={cn(
                'font-mono text-[10px] font-bold uppercase rounded-none border',
                STATUS_CONFIG[post.status].className
              )}
            >
              {STATUS_CONFIG[post.status].label}
            </Badge>
            <Badge
              variant="outline"
              className="font-mono text-[10px] font-medium text-muted-foreground rounded-none"
            >
              v{post.currentVersion}
            </Badge>
            <button
              type="button"
              onClick={() => setActiveTab('critique')}
              className="focus:outline-none"
              title="Open Fact Check & Critique"
            >
              {critique ? (
                <Badge
                  variant="outline"
                  className={cn(
                    'font-mono text-[10px] font-bold uppercase gap-1 cursor-pointer rounded-none',
                    critique.verdict === 'PASS'
                      ? 'border-emerald-600/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                      : critique.verdict === 'HIGH_RISK'
                        ? 'border-destructive/50 bg-destructive/10 text-destructive'
                        : 'border-amber-600/40 bg-amber-500/10 text-amber-700 dark:text-amber-400'
                  )}
                >
                  {critique.verdict === 'PASS' ? (
                    <ShieldCheck className="h-3 w-3" />
                  ) : critique.verdict === 'HIGH_RISK' ? (
                    <ShieldAlert className="h-3 w-3" />
                  ) : (
                    <AlertTriangle className="h-3 w-3" />
                  )}
                  <span>Fact {critique.overallScore}/100</span>
                </Badge>
              ) : (
                <Badge
                  variant="outline"
                  className="font-mono text-[10px] uppercase gap-1 cursor-pointer rounded-none text-muted-foreground hover:text-foreground"
                >
                  <ShieldCheck className="h-3 w-3" />
                  <span>Fact Check</span>
                </Badge>
              )}
            </button>
            <span className="text-[11px] font-mono text-muted-foreground ml-auto hidden sm:inline">
              {isVideo
                ? `Reel · ${post.content?.reel?.durationSeconds || 30}s`
                : isTextOnly
                  ? 'Text post'
                  : isPin
                    ? 'Pin · 2:3'
                    : isSingleImage
                      ? `Single image · ${platformSpec.aspectRatio}`
                      : `${slides.length} slides · Carousel`}
            </span>
          </div>

          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="min-w-0 space-y-0.5">
              <h2 className="font-display text-xl sm:text-2xl font-extrabold tracking-tight text-foreground leading-snug">
                {post.title}
              </h2>
              {post.ideaTitle && post.ideaTitle !== post.title && (
                <p className="text-xs font-mono text-muted-foreground truncate">
                  From idea: {post.ideaTitle}
                </p>
              )}
            </div>
            {renderActionButtons()}
          </div>

          {/* Scheduled status strip */}
          {post.status === 'SCHEDULED' && scheduledDate && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3 rounded-none bg-primary text-primary-foreground border-2 border-border">
              <div className="flex items-center gap-2 text-xs font-semibold">
                <Calendar className="h-4 w-4 shrink-0" />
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
                  className="h-7 text-xs font-mono font-bold bg-background text-foreground border-border hover:bg-muted shadow-none rounded-none"
                >
                  Change Time
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={handleUnscheduleClick}
                  className="h-7 text-xs font-mono font-semibold text-primary-foreground hover:bg-primary-foreground/15"
                >
                  Cancel
                </Button>
              </div>
            </div>
          )}

          {/* Inline Revision Composer */}
          {showRevisionInput && (
            <div className="p-3.5 border-2 border-border bg-surface space-y-2.5">
              <label
                htmlFor="revision-feedback"
                className="block font-mono text-[11px] font-bold uppercase tracking-wider text-foreground"
              >
                Revision Feedback
              </label>
              <textarea
                id="revision-feedback"
                value={revisionFeedback}
                onChange={(e) => setRevisionFeedback(e.target.value)}
                disabled={isRevising}
                placeholder="Describe what you'd like to change (e.g., 'make slide 3 punchier', 'different angle for the hook')..."
                className="w-full min-h-[76px] p-3 border-2 border-border rounded-none text-xs font-mono focus:ring-2 focus:ring-accent focus:outline-none bg-background text-foreground disabled:opacity-60"
                rows={3}
              />
              <div className="flex justify-end gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={isRevising}
                  className="rounded-none border-2 shadow-none"
                  onClick={() => {
                    setShowRevisionInput(false);
                    setRevisionFeedback('');
                  }}
                >
                  Cancel
                </Button>
                <Button
                  size="sm"
                  className="rounded-none border-2 gap-1.5"
                  onClick={async () => {
                    const trimmed = revisionFeedback.trim();
                    if (!trimmed || isRevising) return;
                    setIsRevising(true);
                    try {
                      await onRevise(post.id, trimmed);
                      setShowRevisionInput(false);
                      setRevisionFeedback('');
                    } finally {
                      setIsRevising(false);
                    }
                  }}
                  disabled={!revisionFeedback.trim() || isRevising}
                >
                  {isRevising ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Revising...
                    </>
                  ) : (
                    'Submit Revision'
                  )}
                </Button>
              </div>
            </div>
          )}
        </div>

        {/* Tabs */}
        <Tabs
          value={activeTab}
          className="w-full"
          onValueChange={(val) => {
            setActiveTab(val);
            setActiveSlide(0);
          }}
        >
          <TabsList className="w-full h-auto p-0 border-0 border-b border-border bg-surface/50 grid grid-cols-2 sm:grid-cols-5 rounded-none gap-0">
            <TabsTrigger
              value="preview"
              className="rounded-none py-2.5 px-3 text-xs font-mono font-bold uppercase tracking-wider gap-1.5 border-0 border-r border-border/60 data-[state=active]:border-0 data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
              data-orientation="horizontal"
            >
              <Eye className="h-3.5 w-3.5" />
              Preview
            </TabsTrigger>
            <TabsTrigger
              value="slides"
              className="rounded-none py-2.5 px-3 text-xs font-mono font-bold uppercase tracking-wider gap-1.5 border-0 border-r border-border/60 data-[state=active]:border-0 data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
              data-orientation="horizontal"
            >
              {isVideo ? (
                <>
                  <Video className="h-3.5 w-3.5" />
                  Reel Script
                </>
              ) : isTextOnly ? (
                <>
                  <FileText className="h-3.5 w-3.5" />
                  Visual (None)
                </>
              ) : isPin ? (
                <>
                  <FileText className="h-3.5 w-3.5" />
                  Pin Graphic
                </>
              ) : isSingleImage ? (
                <>
                  <FileText className="h-3.5 w-3.5" />
                  Slide (1)
                </>
              ) : (
                <>
                  <FileText className="h-3.5 w-3.5" />
                  Slides ({slides.length})
                </>
              )}
            </TabsTrigger>
            <TabsTrigger
              value="caption"
              className="rounded-none py-2.5 px-3 text-xs font-mono font-bold uppercase tracking-wider gap-1.5 border-0 border-r border-border/60 data-[state=active]:border-0 data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
              data-orientation="horizontal"
            >
              <Hash className="h-3.5 w-3.5" />
              {platformSpec.copyLabel}
            </TabsTrigger>
            <TabsTrigger
              value="critique"
              className="rounded-none py-2.5 px-3 text-xs font-mono font-bold uppercase tracking-wider gap-1.5 border-0 border-r border-border/60 data-[state=active]:border-0 data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
              data-orientation="horizontal"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>Fact Check</span>
              {critique && (
                <span className="font-mono text-[10px] font-bold tabular-nums opacity-85">
                  {critique.overallScore}
                </span>
              )}
            </TabsTrigger>
            <TabsTrigger
              value="versions"
              className="rounded-none py-2.5 px-3 text-xs font-mono font-bold uppercase tracking-wider gap-1.5 border-0 data-[state=active]:border-0 data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
              data-orientation="horizontal"
            >
              <Clock className="h-3.5 w-3.5" />
              History ({post.versions.length})
            </TabsTrigger>
          </TabsList>

          {/* 2-Column Studio Preview Tab */}
          <TabsContent value="preview" className="p-4 sm:p-6 m-0">
            <div
              className={cn(
                'grid grid-cols-1 gap-6 items-start',
                post.platform === 'LINKEDIN'
                  ? 'lg:grid-cols-[minmax(440px,1.2fr)_minmax(300px,1fr)]'
                  : 'lg:grid-cols-[minmax(360px,430px)_1fr]'
              )}
            >
              {/* Left Column: Preview Stage */}
              <div className="border-2 border-border bg-surface/50 p-4 sm:p-5 space-y-4">
                <div className="flex items-center justify-between text-[10px] font-mono font-bold uppercase tracking-wider text-muted-foreground">
                  <span>Live {platformSpec.name} Preview</span>
                  <span>{platformSpec.aspectRatio}</span>
                </div>

                {renderPlatformPreviewCard()}

                {/* Quick clickable slide strip for carousels */}
                {!isVideo && !isTextOnly && slides.length > 1 && (
                  <div className="pt-2 border-t border-border/60 space-y-2">
                    <span className="block font-mono text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                      Jump to slide
                    </span>
                    <div className="grid grid-cols-5 sm:grid-cols-6 gap-2">
                      {slides.map((s, idx) => (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => setActiveSlide(idx)}
                          className={cn(
                            'relative aspect-[4/5] border-2 overflow-hidden bg-[#12141C] transition-all',
                            idx === activeSlide
                              ? 'border-primary ring-1 ring-primary'
                              : 'border-border opacity-75 hover:opacity-100'
                          )}
                          aria-label={`Jump to slide ${idx + 1}`}
                        >
                          {s.imageUrl ? (
                            <img
                              src={s.imageUrl}
                              alt={`Slide ${idx + 1}`}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <span className="font-mono text-[10px] font-bold text-white/70">
                              {String(idx + 1).padStart(2, '0')}
                            </span>
                          )}
                          <span className="absolute bottom-0.5 right-0.5 bg-black/80 text-white font-mono text-[9px] font-bold px-1 leading-tight">
                            {idx + 1}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Right Column: Inspector & Controls Rail */}
              <div className="space-y-4 min-w-0">
                {/* Active Slide / Reel Controls */}
                {isVideo ? (
                  <div className="border-2 border-border bg-card p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                        Reel Controls
                      </span>
                      <Badge variant="outline" className="font-mono text-[10px] rounded-none">
                        {post.content?.reel?.durationSeconds || 30}s
                      </Badge>
                    </div>
                    <ReelActionControls
                      postId={post.id}
                      reel={post.content?.reel}
                      reelStatus={reelStatus}
                      reelError={reelError}
                      isRegeneratingReel={isRegeneratingReel}
                      isPosterBusy={generatingSlideId !== null}
                      onRegenerateReel={handleRegenerateReel}
                      onRegeneratePoster={() =>
                        handleGenerateImage(slides[0]?.id, undefined, false, 'template')
                      }
                    />
                  </div>
                ) : !isTextOnly && currentSlideObj ? (
                  <div className="border-2 border-border bg-card p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                        {isPin
                          ? 'Pin Graphic'
                          : isSingleImage
                            ? 'Post Graphic'
                            : `Slide ${activeSlide + 1} of ${slides.length}`}
                      </span>
                      {post.content?.assetStatus?.slides?.[currentSlideObj.id]?.status === 'failed' && (
                        <Badge
                          variant="outline"
                          className="text-[10px] font-mono rounded-none border-destructive text-destructive"
                        >
                          Fallback card active
                        </Badge>
                      )}
                    </div>

                    <div className="space-y-1">
                      <p className="font-sans font-bold text-sm text-foreground leading-snug">
                        {currentSlideObj.headline || post.title}
                      </p>
                      {(currentSlideObj.body || currentSlideObj.text) && (
                        <p className="text-xs text-muted-foreground leading-relaxed line-clamp-3">
                          {currentSlideObj.body || currentSlideObj.text}
                        </p>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          handleGenerateImage(currentSlideObj.id, undefined, false, 'template')
                        }
                        disabled={generatingSlideId !== null}
                        className="text-[11px] gap-1.5 rounded-none border-2 shadow-none hover:bg-muted h-9"
                      >
                        {generatingSlideId === currentSlideObj.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <RefreshCw className="h-3.5 w-3.5" />
                        )}
                        Regenerate
                      </Button>

                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          handleGenerateImage(currentSlideObj.id, undefined, false, 'ai')
                        }
                        disabled={generatingSlideId !== null}
                        className="text-[11px] gap-1.5 rounded-none border-2 shadow-none hover:bg-muted h-9"
                      >
                        {generatingSlideId === currentSlideObj.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Sparkles className="h-3.5 w-3.5" />
                        )}
                        AI Graphic
                      </Button>

                      <Button
                        size="sm"
                        variant={showEditSlide ? 'secondary' : 'outline'}
                        onClick={() => setShowEditSlide((prev) => !prev)}
                        className="text-[11px] gap-1.5 rounded-none border-2 shadow-none h-9"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        {showEditSlide ? 'Close' : 'Edit Text'}
                      </Button>
                    </div>

                    {showEditSlide && (
                      <div className="p-3 bg-surface border border-border rounded-none space-y-2.5">
                        <div>
                          <label className="text-[10px] font-mono font-bold uppercase tracking-wider text-muted-foreground">
                            Slide {activeSlide + 1} Headline
                          </label>
                          <input
                            type="text"
                            value={customHeadline}
                            onChange={(e) => setCustomHeadline(e.target.value)}
                            className="w-full mt-1 px-2.5 py-1.5 text-xs font-mono bg-background border border-border rounded-none focus:outline-none focus:ring-2 focus:ring-accent"
                            placeholder="Headline..."
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-mono font-bold uppercase tracking-wider text-muted-foreground">
                            Slide {activeSlide + 1} Body / Takeaway
                          </label>
                          <textarea
                            value={customTake}
                            onChange={(e) => setCustomTake(e.target.value)}
                            rows={3}
                            className="w-full mt-1 px-2.5 py-1.5 text-xs font-mono bg-background border border-border rounded-none resize-y focus:outline-none focus:ring-2 focus:ring-accent"
                            placeholder="Insight..."
                          />
                        </div>
                        <Button
                          size="sm"
                          onClick={() =>
                            handleGenerateImage(
                              currentSlideObj.id,
                              undefined,
                              false,
                              'template',
                              customHeadline,
                              customTake
                            )
                          }
                          disabled={generatingSlideId !== null}
                          className="w-full text-xs gap-1.5 rounded-none border-2"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                          Update Copy &amp; Re-render
                        </Button>
                      </div>
                    )}
                  </div>
                ) : null}

                {/* Creative Direction / Visual Style */}
                {!isTextOnly && (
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
                )}

                {/* Pinterest Affiliate Link & Board Inspector */}
                {post.platform === 'PINTEREST' && (
                  <div className="border-2 border-border bg-card p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                        <Link2 className="h-3.5 w-3.5" />
                        Affiliate Link &amp; Board
                      </span>
                      {pinMetaSavedMsg && (
                        <span className="font-mono text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                          {pinMetaSavedMsg}
                        </span>
                      )}
                    </div>
                    <div className="space-y-1">
                      <label className="text-[10px] font-mono uppercase text-muted-foreground">
                        Destination URL
                      </label>
                      <input
                        type="url"
                        value={pinDestinationUrl}
                        onChange={(e) => setPinDestinationUrl(e.target.value)}
                        placeholder="https://example.com/product?ref=..."
                        className="w-full h-9 px-2.5 border border-border bg-background font-mono text-xs"
                      />
                      {!pinUrlCheck.valid && pinUrlCheck.error && (
                        <p className="text-[10px] font-mono text-destructive">{pinUrlCheck.error}</p>
                      )}
                      {pinUrlCheck.warning && (
                        <p className="text-[10px] font-mono text-amber-700 dark:text-amber-400">
                          {pinUrlCheck.warning}
                        </p>
                      )}
                    </div>
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-[10px] font-mono uppercase text-muted-foreground">
                          Board
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            setNewPinBoardError(null);
                            setShowNewPinBoard((prev) => !prev);
                          }}
                          className="font-mono text-[10px] font-bold uppercase text-primary hover:underline"
                        >
                          {showNewPinBoard ? 'Cancel' : '+ New Board'}
                        </button>
                      </div>
                      <select
                        value={pinBoardId}
                        onChange={(e) => {
                          const selected = pinBoards.find((b) => b.id === e.target.value);
                          setPinBoardId(e.target.value);
                          setPinBoardName(selected?.name || '');
                        }}
                        className="w-full h-9 px-2 border border-border bg-background font-mono text-xs"
                      >
                        <option value="">
                          {pinDefaultBoardName
                            ? `Use default board (${pinDefaultBoardName})`
                            : pinDefaultBoardId
                              ? 'Use saved default board'
                              : pinBoards.length > 0
                                ? 'Default first board'
                                : 'No boards yet — create one'}
                        </option>
                        {pinBoards.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name}
                          </option>
                        ))}
                      </select>

                      {showNewPinBoard && (
                        <div className="p-2.5 border border-border bg-surface space-y-2">
                          <div className="flex items-center gap-2">
                            <input
                              type="text"
                              value={newPinBoardName}
                              onChange={(e) => setNewPinBoardName(e.target.value)}
                              maxLength={50}
                              placeholder="New board name..."
                              className="flex-1 h-8 px-2 border border-border bg-background font-mono text-xs"
                            />
                            <Button
                              type="button"
                              size="sm"
                              onClick={handleQuickCreatePinBoard}
                              disabled={isCreatingPinBoard || !newPinBoardName.trim()}
                              className="h-8 px-3 text-[11px] rounded-none border border-border"
                            >
                              {isCreatingPinBoard ? 'Creating...' : 'Create'}
                            </Button>
                          </div>
                          {newPinBoardError && (
                            <p className="text-[10px] font-mono text-destructive">
                              {newPinBoardError}
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                    <label className="flex items-center gap-2 text-xs text-foreground cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={pinDisclosure}
                        onChange={(e) => setPinDisclosure(e.target.checked)}
                        className="h-3.5 w-3.5 accent-primary"
                      />
                      <span>Include FTC affiliate disclosure (#affiliate)</span>
                    </label>
                    <Button
                      size="sm"
                      onClick={handleSavePinterestMeta}
                      disabled={isSavingPinMeta || !pinUrlCheck.valid}
                      className="w-full h-8 text-xs rounded-none border-2"
                    >
                      {isSavingPinMeta ? 'Saving...' : 'Save Pin Link & Board'}
                    </Button>
                  </div>
                )}

                {/* Caption Snapshot Card */}
                <div className="border-2 border-border bg-card p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                      {platformSpec.copyLabel} Snapshot
                    </span>
                    <span className="font-mono text-[10px] text-muted-foreground tabular-nums">
                      {captionWords} words · {caption.length}/{platformSpec.maxCaptionChars}
                    </span>
                  </div>
                  <p className="text-xs text-foreground/90 leading-relaxed line-clamp-3 whitespace-pre-line">
                    {caption || 'No copy generated yet.'}
                  </p>
                  <div className="flex items-center justify-between pt-1">
                    <span className="font-mono text-[10px] text-muted-foreground">
                      {hashtags.length} hashtags
                    </span>
                    <button
                      type="button"
                      onClick={() => setActiveTab('caption')}
                      className="inline-flex items-center gap-1 font-mono text-[11px] font-bold text-primary hover:underline"
                    >
                      Edit {platformSpec.copyLabel}
                      <ArrowRight className="h-3 w-3" />
                    </button>
                  </div>
                </div>

                {/* Fact Check Summary Card */}
                <div className="border-2 border-border bg-card p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                      <ShieldCheck className="h-3.5 w-3.5" />
                      Fact Check &amp; Grounding
                    </span>
                    {critique && (
                      <Badge
                        variant="outline"
                        className={cn(
                          'font-mono text-[10px] font-bold uppercase rounded-none',
                          critique.verdict === 'PASS'
                            ? 'border-emerald-600/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                            : critique.verdict === 'HIGH_RISK'
                              ? 'border-destructive/50 bg-destructive/10 text-destructive'
                              : 'border-amber-600/40 bg-amber-500/10 text-amber-700 dark:text-amber-400'
                        )}
                      >
                        {critique.overallScore}/100 ·{' '}
                        {critique.verdict === 'PASS'
                          ? 'Verified'
                          : critique.verdict === 'HIGH_RISK'
                            ? 'High Risk'
                            : 'Needs Review'}
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    {critique
                      ? critique.summary
                      : 'Verify factual claims, dates, and metrics against Tavily sources.'}
                  </p>
                  <div className="flex items-center justify-between pt-1">
                    <span className="font-mono text-[10px] text-muted-foreground">
                      {critique
                        ? `${critique.claims.length} claims · ${critique.verifiedSources.length} sources`
                        : 'Not checked yet'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setActiveTab('critique')}
                      className="inline-flex items-center gap-1 font-mono text-[11px] font-bold text-primary hover:underline"
                    >
                      {critique ? 'Review Report' : 'Run Fact Check'}
                      <ArrowRight className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </TabsContent>

          <TabsContent value="slides" className="p-4 sm:p-6 m-0">
            <div className="max-w-4xl mx-auto">
              {isTextOnly ? (
                <div className="p-6 border-2 border-dashed border-border bg-surface/40 text-center space-y-2">
                  <FileText className="h-8 w-8 mx-auto text-muted-foreground" />
                  <h3 className="text-sm font-bold text-foreground">Text-only post</h3>
                  <p className="text-xs text-muted-foreground">
                    This {platformSpec.name} post has no visual slides. Edit it in the {platformSpec.copyLabel} tab.
                  </p>
                </div>
              ) : isVideo ? (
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
                        <Button
                          size="sm"
                          className="gap-1.5 text-xs font-bold bg-primary text-primary-foreground rounded-none"
                        >
                          <Download className="h-3.5 w-3.5" />
                          Download .MP4
                        </Button>
                      </a>
                    )}
                  </div>
                  {(post.content?.reel?.scenes || []).map((scene, idx) => (
                    <Card key={idx} className="border-2 border-border bg-card rounded-none">
                      <CardContent className="p-4 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-mono font-bold text-primary">
                              SCENE {scene.sceneNumber || idx + 1}
                            </span>
                            <Badge variant="outline" className="text-[10px] font-mono border-border rounded-none">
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
                        className="gap-1.5 text-xs rounded-none border-2 shadow-none"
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
                        className="gap-1.5 text-xs rounded-none bg-primary text-primary-foreground font-bold border-2"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        AI Graphics (Gemini)
                      </Button>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {slides.map((slide, idx) => {
                      const slideStatus = post.content?.assetStatus?.slides?.[slide.id];
                      return (
                        <Card
                          key={slide.id}
                          className={cn(
                            'rounded-none border-2',
                            activeSlide === idx && 'border-primary'
                          )}
                        >
                          <CardContent className="p-4 space-y-3">
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <div className="flex items-center gap-2">
                                <span className="text-xs text-muted-foreground font-mono font-bold">
                                  Slide {idx + 1}
                                </span>
                                <Badge variant="outline" className="text-[10px] capitalize rounded-none">
                                  {slide.type}
                                </Badge>
                                {slideStatus?.status === 'failed' && (
                                  <Badge
                                    variant="outline"
                                    className="text-[10px] font-mono rounded-none border-destructive text-destructive"
                                  >
                                    Fallback
                                  </Badge>
                                )}
                              </div>
                              <div className="flex items-center gap-1.5">
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() =>
                                    handleGenerateImage(slide.id, undefined, false, 'template')
                                  }
                                  disabled={generatingSlideId !== null}
                                  className="text-[11px] gap-1 h-7 rounded-none shadow-none"
                                >
                                  {generatingSlideId === slide.id ? (
                                    <Loader2 className="h-3 w-3 animate-spin" />
                                  ) : (
                                    <RefreshCw className="h-3 w-3" />
                                  )}
                                  Card
                                </Button>
                                <Button
                                  size="sm"
                                  onClick={() =>
                                    handleGenerateImage(slide.id, slide.imagePrompt, false, 'ai')
                                  }
                                  disabled={generatingSlideId !== null}
                                  className="text-[11px] gap-1 h-7 rounded-none bg-primary text-primary-foreground font-bold"
                                >
                                  <Sparkles className="h-3 w-3" />
                                  AI
                                </Button>
                              </div>
                            </div>
                            {slide.imageUrl && (
                              <div className="relative aspect-[4/5] rounded-none overflow-hidden bg-surface border border-border">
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
                            <div className="space-y-1">
                              {slide.headline && (
                                <p className="font-bold text-sm text-foreground">{slide.headline}</p>
                              )}
                              {(slide.body || slide.text) && (
                                <p className="text-xs text-muted-foreground leading-relaxed">
                                  {slide.body || slide.text}
                                </p>
                              )}
                            </div>
                          </CardContent>
                        </Card>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </TabsContent>

          <TabsContent value="caption" className="p-4 sm:p-6 m-0">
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

          <TabsContent value="critique" className="p-4 sm:p-6 m-0">
            <div className="max-w-4xl mx-auto">
              <CritiquePanel
                critique={critique}
                isChecking={isCheckingFacts}
                isFixing={isApplyingCritique}
                onRecheck={handleRunFactCheck}
                onAutoFix={handleApplyCritiqueFixes}
              />
            </div>
          </TabsContent>

          <TabsContent value="versions" className="p-4 sm:p-6 m-0">
            <div className="max-w-3xl mx-auto space-y-3">
              {post.versions
                .slice()
                .sort((a, b) => b.version - a.version)
                .map((version) => (
                  <Card key={version.version} className="rounded-none border-2 border-border">
                    <CardContent className="p-4">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="font-mono font-bold text-sm">Version {version.version}</span>
                        {version.version === post.currentVersion && (
                          <Badge variant="default" className="text-[10px] font-mono rounded-none">
                            Current
                          </Badge>
                        )}
                      </div>
                      <p className="text-xs font-mono text-muted-foreground">
                        {new Date(version.createdAt).toLocaleString()}
                      </p>
                      {version.feedback && (
                        <p className="text-xs font-mono text-foreground mt-2 bg-surface p-2.5 rounded-none border border-border">
                          {version.feedback}
                        </p>
                      )}
                    </CardContent>
                  </Card>
                ))}
            </div>
          </TabsContent>
        </Tabs>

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
      </div>
    </TooltipProvider>
  );
}
