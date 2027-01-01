'use client';

import { useState, useMemo } from 'react';
import Image from 'next/image';
import {
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Heart,
  Image as ImageIcon,
  Loader2,
  MessageCircle,
  MoreHorizontal,
  Send,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { Slide } from '@/types';

interface InstagramPreviewCardProps {
  title: string;
  slides: Slide[];
  activeSlide: number;
  onSelectSlide: (idx: number) => void;
  altTexts: string[];
  caption: string;
  hashtags: string[];
  scheduledAt?: Date | string | null;
  isSingleImage: boolean;
  isGenerating: boolean;
  imageLoading: Record<string, boolean>;
  generatingSlideId: string | null;
  onImageLoad: (slideId: string) => void;
  onImageError: (slideId: string) => void;
  onRenderSlide: (slideId?: string) => void;
}

const CAPTION_COLLAPSE_THRESHOLD = 220;

/**
 * Strips duplicate trailing hashtag lines already represented by the hashtags array
 * so the Instagram preview never renders the same hashtag block twice.
 */
export function splitCaptionAndUniqueHashtags(
  rawCaption: string,
  rawHashtags: string[]
): { displayCaption: string; displayHashtags: string[] } {
  const normalizedTags = Array.from(
    new Set(
      (rawHashtags || [])
        .map((t) => t.trim())
        .filter(Boolean)
        .map((t) => (t.startsWith('#') ? t : `#${t}`))
    )
  );

  const captionLines = (rawCaption || '').split('\n');
  const extractedInlineTags: string[] = [];

  // Strip trailing lines that consist exclusively of hashtags
  while (captionLines.length > 0) {
    const last = captionLines[captionLines.length - 1].trim();
    if (!last) {
      captionLines.pop();
      continue;
    }
    const tokens = last.split(/\s+/);
    if (tokens.length > 0 && tokens.every((tok) => /^#[a-zA-Z0-9_]+$/.test(tok))) {
      extractedInlineTags.unshift(...tokens);
      captionLines.pop();
    } else {
      break;
    }
  }

  const displayCaption = captionLines.join('\n').trim();
  const seenLower = new Set<string>();
  const displayHashtags: string[] = [];

  // Prefer the structured hashtags array, plus any trailing inline tags not already in it
  for (const tag of [...normalizedTags, ...extractedInlineTags]) {
    const lower = tag.toLowerCase();
    if (!seenLower.has(lower)) {
      seenLower.add(lower);
      displayHashtags.push(tag);
    }
  }

  return { displayCaption, displayHashtags };
}

export function InstagramPreviewCard({
  title,
  slides,
  activeSlide,
  onSelectSlide,
  altTexts,
  caption,
  hashtags,
  scheduledAt,
  isSingleImage,
  isGenerating,
  imageLoading,
  generatingSlideId,
  onImageLoad,
  onImageError,
  onRenderSlide,
}: InstagramPreviewCardProps) {
  const [captionExpanded, setCaptionExpanded] = useState(false);

  const displayIdx = isSingleImage ? 0 : activeSlide;
  const currentSlide = slides[displayIdx];
  const isLoading = isGenerating || Boolean(imageLoading[currentSlide?.id || '']);
  const hasMultipleSlides = !isSingleImage && slides.length > 1;

  const { displayCaption, displayHashtags } = useMemo(
    () => splitCaptionAndUniqueHashtags(caption, hashtags),
    [caption, hashtags]
  );

  const shouldTruncateCaption = displayCaption.length > CAPTION_COLLAPSE_THRESHOLD;
  const visibleCaption =
    shouldTruncateCaption && !captionExpanded
      ? `${displayCaption.slice(0, CAPTION_COLLAPSE_THRESHOLD).trimEnd()}…`
      : displayCaption;

  return (
    <div className="w-full max-w-[390px] mx-auto bg-card text-card-foreground rounded-none border-2 border-border shadow-[4px_4px_0_0_var(--border)] overflow-hidden text-left">
      {/* Header */}
      <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-border/50 bg-card">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-amber-500 via-rose-500 to-purple-600 p-[1.5px] flex items-center justify-center shrink-0">
            <div className="w-full h-full rounded-full bg-card flex items-center justify-center text-[10px] font-bold text-foreground">
              RG
            </div>
          </div>
          <div className="flex flex-col">
            <span className="text-[13px] font-bold leading-none tracking-tight">regardless.ai</span>
            <span className="text-[10px] text-muted-foreground leading-tight mt-0.5">
              {isSingleImage ? 'Single image post' : `Carousel · ${slides.length} slides`}
            </span>
          </div>
        </div>
        <button
          type="button"
          className="text-muted-foreground hover:text-foreground p-1 transition-colors"
          aria-label="Post options"
        >
          <MoreHorizontal className="h-4 w-4" />
        </button>
      </div>

      {/* Unobstructed 4:5 Media Stage */}
      <div className="relative w-full aspect-[4/5] bg-[#12141C] overflow-hidden">
        {isLoading ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#12141C]/95 text-white gap-2 z-10">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
            <p className="text-xs text-muted-foreground animate-pulse font-mono">
              Rendering 1080×1350 card...
            </p>
          </div>
        ) : currentSlide?.imageUrl ? (
          <Image
            src={currentSlide.imageUrl}
            alt={altTexts[displayIdx] || (isSingleImage ? title : `Slide ${displayIdx + 1}`)}
            fill
            sizes="(max-width: 768px) 100vw, 390px"
            className="object-cover"
            onLoad={() => onImageLoad(currentSlide.id)}
            onError={() => onImageError(currentSlide.id)}
          />
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#12141C] text-muted-foreground p-6 text-center">
            <ImageIcon className="h-10 w-10 text-muted-foreground/50 mb-2" />
            <p className="text-xs font-medium text-muted-foreground mb-3">
              {isSingleImage ? 'No post image generated yet' : 'No slide card generated yet'}
            </p>
            <Button
              size="sm"
              onClick={() => onRenderSlide(currentSlide?.id)}
              disabled={generatingSlideId !== null}
              className="gap-1.5 text-xs font-mono font-bold bg-primary text-primary-foreground border border-primary hover:opacity-90 rounded-none"
            >
              <ImageIcon className="h-3.5 w-3.5" />
              {isSingleImage ? 'Render Post Image PNG' : 'Render Slide Card PNG'}
            </Button>
          </div>
        )}
      </div>

      {/* Carousel Controls Bar BELOW image so slide artwork & copy are never covered */}
      {hasMultipleSlides && (
        <div className="flex items-center justify-between px-3 py-2 border-y border-border/60 bg-surface/70">
          <button
            type="button"
            onClick={() => onSelectSlide(activeSlide === 0 ? slides.length - 1 : activeSlide - 1)}
            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-mono font-bold border border-border bg-card hover:bg-muted text-foreground transition-colors"
            aria-label="Previous slide"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            <span>Prev</span>
          </button>

          <div className="flex items-center gap-1.5">
            {slides.map((_, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => onSelectSlide(idx)}
                className={cn(
                  'h-1.5 transition-all',
                  idx === activeSlide
                    ? 'w-5 bg-primary'
                    : 'w-2 bg-border hover:bg-foreground/50'
                )}
                aria-label={`Slide ${idx + 1}`}
              />
            ))}
            <span className="ml-1.5 font-mono text-[10px] font-bold text-muted-foreground tabular-nums">
              {activeSlide + 1}/{slides.length}
            </span>
          </div>

          <button
            type="button"
            onClick={() => onSelectSlide(activeSlide === slides.length - 1 ? 0 : activeSlide + 1)}
            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-mono font-bold border border-border bg-card hover:bg-muted text-foreground transition-colors"
            aria-label="Next slide"
          >
            <span>Next</span>
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Action Icons */}
      <div className="flex items-center justify-between px-3.5 pt-2.5 pb-1.5 bg-card">
        <div className="flex items-center gap-3.5">
          <button type="button" className="text-foreground hover:text-red-500 transition-colors p-0.5" aria-label="Like">
            <Heart className="h-5 w-5 stroke-[1.8]" />
          </button>
          <button type="button" className="text-foreground hover:text-primary transition-colors p-0.5" aria-label="Comment">
            <MessageCircle className="h-5 w-5 stroke-[1.8]" />
          </button>
          <button type="button" className="text-foreground hover:text-primary transition-colors p-0.5" aria-label="Share">
            <Send className="h-5 w-5 stroke-[1.8]" />
          </button>
        </div>
        <button type="button" className="text-foreground hover:text-primary transition-colors p-0.5" aria-label="Save">
          <Bookmark className="h-5 w-5 stroke-[1.8]" />
        </button>
      </div>

      {/* Caption & Deduplicated Hashtags */}
      <div className="px-3.5 pb-3.5 space-y-1.5 bg-card">
        <div className="text-[13px] leading-relaxed text-foreground">
          <span className="font-bold mr-1.5 text-foreground">regardless.ai</span>
          <span className="text-foreground/90 whitespace-pre-line">{visibleCaption}</span>
          {shouldTruncateCaption && (
            <button
              type="button"
              onClick={() => setCaptionExpanded((prev) => !prev)}
              className="ml-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground"
            >
              {captionExpanded ? 'less' : 'more'}
            </button>
          )}
        </div>

        {displayHashtags.length > 0 && (
          <div className="flex flex-wrap gap-x-1.5 gap-y-0.5 pt-0.5">
            {displayHashtags.map((tag, idx) => (
              <span
                key={idx}
                className="text-xs text-[#00376b] dark:text-[#3897f0] hover:underline cursor-pointer"
              >
                {tag}
              </span>
            ))}
          </div>
        )}

        <p className="text-[10px] text-muted-foreground uppercase pt-1 tracking-wider font-mono">
          {scheduledAt ? new Date(scheduledAt).toLocaleDateString() : 'Just now'}
        </p>
      </div>
    </div>
  );
}
