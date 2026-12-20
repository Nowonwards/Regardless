'use client';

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
  const displayIdx = isSingleImage ? 0 : activeSlide;
  const currentSlide = slides[displayIdx];
  const isLoading = isGenerating || Boolean(imageLoading[currentSlide?.id || '']);

  return (
    <div className="w-full max-w-[380px] mx-auto bg-card text-card-foreground rounded-none border border-border shadow-[4px_4px_0_0_var(--border)] overflow-hidden text-left">
      <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-border/40 bg-card">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-amber-500 via-rose-500 to-purple-600 p-[1.5px] flex items-center justify-center shrink-0">
            <div className="w-full h-full rounded-full bg-card flex items-center justify-center text-[10px] font-bold text-foreground">
              RG
            </div>
          </div>
          <div className="flex flex-col">
            <span className="text-[13px] font-bold leading-none tracking-tight">regardless.ai</span>
            <span className="text-[10px] text-muted-foreground leading-tight mt-0.5">
              {isSingleImage ? 'Single image post' : 'Original audio'}
            </span>
          </div>
        </div>
        <button className="text-muted-foreground hover:text-foreground p-1 transition-colors">
          <MoreHorizontal className="h-4 w-4" />
        </button>
      </div>

      <div className="relative w-full aspect-[4/5] bg-[#12141C] overflow-hidden">
        {isLoading ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#12141C]/95 text-white gap-2 z-10">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
            <p className="text-xs text-muted-foreground animate-pulse">
              Rendering 1080x1350 card template...
            </p>
          </div>
        ) : currentSlide?.imageUrl ? (
          <Image
            src={currentSlide.imageUrl}
            alt={altTexts[displayIdx] || (isSingleImage ? title : `Slide ${displayIdx + 1}`)}
            fill
            sizes="(max-width: 768px) 100vw, 380px"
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

        {!isSingleImage && slides.length > 1 && (
          <>
            <button
              onClick={() => onSelectSlide(activeSlide === 0 ? slides.length - 1 : activeSlide - 1)}
              className="absolute left-2 top-1/2 -translate-y-1/2 p-1.5 bg-black/60 hover:bg-black/80 text-white rounded-full shadow-md transition-colors z-20"
              aria-label="Previous slide"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              onClick={() => onSelectSlide(activeSlide === slides.length - 1 ? 0 : activeSlide + 1)}
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 bg-black/60 hover:bg-black/80 text-white rounded-full shadow-md transition-colors z-20"
              aria-label="Next slide"
            >
              <ChevronRight className="h-4 w-4" />
            </button>

            <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-1.5 z-20 bg-black/50 backdrop-blur-xs px-2.5 py-1 rounded-full">
              {slides.map((_, idx) => (
                <button
                  key={idx}
                  onClick={() => onSelectSlide(idx)}
                  className={cn(
                    'rounded-full transition-all',
                    idx === activeSlide
                      ? 'w-2 h-2 bg-[#3897f0]'
                      : 'w-1.5 h-1.5 bg-white/60 hover:bg-white/90'
                  )}
                  aria-label={`Slide ${idx + 1}`}
                />
              ))}
            </div>
          </>
        )}
      </div>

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

      <div className="px-3.5 pb-3.5 space-y-1.5 bg-card">
        <div className="text-[13px] leading-relaxed text-foreground">
          <span className="font-bold mr-1.5 text-foreground">regardless.ai</span>
          <span className="text-foreground/90 whitespace-pre-line">{caption}</span>
        </div>

        {hashtags.length > 0 && (
          <div className="flex flex-wrap gap-1 pt-0.5">
            {hashtags.map((tag, idx) => (
              <span
                key={idx}
                className="text-xs text-[#00376b] dark:text-[#3897f0] hover:underline cursor-pointer"
              >
                {tag.startsWith('#') ? tag : `#${tag}`}
              </span>
            ))}
          </div>
        )}

        <p className="text-[10px] text-muted-foreground uppercase pt-1 tracking-wider">
          {scheduledAt ? new Date(scheduledAt).toLocaleDateString() : 'Just now'}
        </p>
      </div>
    </div>
  );
}
