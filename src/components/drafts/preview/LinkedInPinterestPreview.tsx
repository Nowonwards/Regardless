'use client';

import Image from 'next/image';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  FileText,
  Image as ImageIcon,
  Loader2,
  ExternalLink,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { PostFormat, Slide } from '@/types';

interface PinterestPreviewCardProps {
  slides: Slide[];
  altTexts: string[];
  imageLoading: Record<string, boolean>;
  onImageLoad: (slideId: string) => void;
  onImageError: (slideId: string) => void;
  destinationUrl?: string;
  boardName?: string;
  affiliateDisclosure?: boolean;
}

export function PinterestPreviewCard({
  slides,
  altTexts,
  imageLoading,
  onImageLoad,
  onImageError,
  destinationUrl,
  boardName,
  affiliateDisclosure,
}: PinterestPreviewCardProps) {
  const firstSlide = slides[0];
  let hostname = '';
  if (destinationUrl) {
    try {
      hostname = new URL(destinationUrl).hostname.replace(/^www\./, '');
    } catch {
      hostname = destinationUrl;
    }
  }

  return (
    <div className="max-w-xs mx-auto bg-card rounded-none border-2 border-border shadow-[4px_4px_0_0_var(--border)] overflow-hidden">
      <div className="relative">
        {imageLoading[firstSlide?.id || ''] ? (
          <div className="aspect-[2/3] flex items-center justify-center bg-muted">
            <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
          </div>
        ) : firstSlide?.imageUrl ? (
          <div className="relative w-full aspect-[2/3]">
            <Image
              src={firstSlide.imageUrl}
              alt={altTexts[0] || 'Pinterest Pin'}
              fill
              className="object-cover"
              onLoad={() => onImageLoad(firstSlide.id)}
              onError={() => onImageError(firstSlide.id)}
            />
          </div>
        ) : (
          <div className="aspect-[2/3] flex flex-col items-center justify-center gap-2 bg-muted text-muted-foreground">
            <ImageIcon className="h-10 w-10" />
            <p className="text-xs font-mono">No image generated</p>
          </div>
        )}

        {(firstSlide?.headline || firstSlide?.text) && (
          <div className="absolute bottom-0 left-0 right-0 p-4 bg-gradient-to-t from-black/75 to-transparent text-white">
            {firstSlide.headline && <h3 className="font-bold text-base mb-1 leading-snug">{firstSlide.headline}</h3>}
            {firstSlide.text && <p className="text-xs opacity-90 line-clamp-2">{firstSlide.text}</p>}
          </div>
        )}
      </div>

      {(destinationUrl || boardName || affiliateDisclosure) && (
        <div className="p-2.5 border-t border-border bg-surface/60 flex flex-wrap items-center justify-between gap-1.5 text-[10px] font-mono">
          <div className="flex items-center gap-1.5 min-w-0">
            {boardName && (
              <span className="px-1.5 py-0.5 border border-border bg-card text-foreground truncate max-w-[130px]">
                {boardName}
              </span>
            )}
            {affiliateDisclosure && (
              <span className="px-1.5 py-0.5 border border-amber-600/40 bg-amber-500/10 text-amber-700 dark:text-amber-400">
                #affiliate
              </span>
            )}
          </div>
          {destinationUrl && (
            <a
              href={destinationUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-primary hover:underline truncate max-w-[150px]"
            >
              <span className="truncate">{hostname}</span>
              <ExternalLink className="h-3 w-3 shrink-0" />
            </a>
          )}
        </div>
      )}
    </div>
  );
}

interface LinkedInPreviewCardProps {
  title: string;
  format: PostFormat;
  slides: Slide[];
  activeSlide: number;
  onSelectSlide: (idx: number) => void;
  altTexts: string[];
  caption: string;
  hashtags: string[];
  copiedField: string | null;
  onCopy: (text: string, field: string) => void;
  isCurrentSlideGenerating: boolean;
  imageLoading: Record<string, boolean>;
  generatingSlideId: string | null;
  onImageLoad: (slideId: string) => void;
  onImageError: (slideId: string) => void;
  onRenderSlide: (slideId?: string) => void;
}

export function LinkedInPreviewCard({
  title,
  format,
  slides,
  activeSlide,
  onSelectSlide,
  altTexts,
  caption,
  hashtags,
  copiedField,
  onCopy,
  isCurrentSlideGenerating,
  imageLoading,
  generatingSlideId,
  onImageLoad,
  onImageError,
  onRenderSlide,
}: LinkedInPreviewCardProps) {
  const isCarousel = format === 'carousel' || slides.length > 1;
  const currentSlide = slides[activeSlide] || slides[0];

  return (
    <div className="max-w-2xl mx-auto bg-card rounded-none border border-border shadow-[4px_4px_0_0_var(--border)] overflow-hidden">
      <div className="p-4 border-b border-border flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-none border border-border bg-surface flex items-center justify-center font-mono">
            <span className="text-primary font-bold">U</span>
          </div>
          <div>
            <p className="font-semibold text-sm">Your Name</p>
            <p className="text-xs text-muted-foreground font-mono">
              Engineering & Tech Insights • Just now
            </p>
          </div>
        </div>
        <span className="text-xs font-mono px-2 py-0.5 border border-border bg-surface text-muted-foreground uppercase">
          {isCarousel ? 'Document Carousel' : format === 'text' ? 'Text Post' : 'Image Post'}
        </span>
      </div>

      <div className="p-4 space-y-4">
        <p className="whitespace-pre-wrap font-sans text-sm leading-relaxed">{caption}</p>

        {isCarousel ? (
          <div className="rounded-none border border-border overflow-hidden bg-black/90 shadow-sm">
            <div className="px-3.5 py-2.5 bg-black/80 border-b border-white/10 flex items-center justify-between text-white text-xs font-mono">
              <div className="flex items-center gap-2 min-w-0">
                <FileText className="h-4 w-4 text-primary shrink-0" />
                <span className="truncate font-semibold text-white/90">
                  {title || 'Technical Document Breakdown'}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0 bg-white/10 px-2 py-0.5 rounded-none border border-white/10">
                <span className="text-white/80">
                  {activeSlide + 1} / {slides.length}
                </span>
              </div>
            </div>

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
                  onLoad={() => onImageLoad(currentSlide.id)}
                  onError={() => onImageError(currentSlide.id)}
                />
              ) : (
                <div className="absolute inset-0 flex flex-col items-center justify-center text-muted-foreground p-6 text-center">
                  <ImageIcon className="h-10 w-10 text-muted-foreground/40 mb-2" />
                  <p className="text-xs font-medium text-muted-foreground mb-3 font-mono">
                    Slide {activeSlide + 1} card not generated
                  </p>
                  <Button
                    size="sm"
                    onClick={() => onRenderSlide(currentSlide?.id)}
                    disabled={generatingSlideId !== null}
                    className="gap-1.5 text-xs font-mono font-bold bg-primary text-primary-foreground border border-primary hover:opacity-90 rounded-none"
                  >
                    <ImageIcon className="h-3.5 w-3.5" />
                    Render Slide {activeSlide + 1} Card
                  </Button>
                </div>
              )}

              <button
                type="button"
                onClick={() => onSelectSlide(activeSlide === 0 ? slides.length - 1 : activeSlide - 1)}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 p-2 bg-black/75 hover:bg-black text-white rounded-none border border-white/20 transition-all z-20 cursor-pointer shadow-lg"
                aria-label="Previous slide"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={() => onSelectSlide(activeSlide === slides.length - 1 ? 0 : activeSlide + 1)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-2 bg-black/75 hover:bg-black text-white rounded-none border border-white/20 transition-all z-20 cursor-pointer shadow-lg"
                aria-label="Next slide"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            </div>

            <div className="px-3.5 py-2 bg-black/85 border-t border-white/10 flex items-center justify-between text-xs font-mono text-white/70">
              <div className="flex items-center gap-1.5 overflow-x-auto py-1 max-w-[70%]">
                {slides.map((_, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => onSelectSlide(idx)}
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
                  onLoad={() => onImageLoad(slides[0].id)}
                  onError={() => onImageError(slides[0].id)}
                />
              </div>
            )}
          </div>
        ) : null}

        <div className="flex flex-wrap gap-1.5 pt-1">
          {hashtags.map((tag, idx) => (
            <span
              key={idx}
              className="px-2 py-0.5 text-xs font-mono bg-surface text-foreground dark:text-primary border border-border rounded-none cursor-pointer hover:border-foreground dark:hover:border-primary"
              onClick={() => onCopy(tag, `hashtag-${idx}`)}
            >
              {copiedField === `hashtag-${idx}` ? <Check className="inline h-3 w-3 ml-1" /> : tag}
            </span>
          ))}
        </div>
      </div>

      <div className="p-4 border-t flex items-center justify-between text-xs font-mono text-muted-foreground bg-surface/50">
        <span>
          {isCarousel
            ? `${slides.length}-Slide Document`
            : format === 'text'
              ? 'Text Commentary'
              : 'Image Post'}
        </span>
        <div className="flex gap-4">
          <button
            type="button"
            className="hover:text-foreground dark:hover:text-primary transition-colors"
          >
            Like
          </button>
          <button
            type="button"
            className="hover:text-foreground dark:hover:text-primary transition-colors"
          >
            Comment
          </button>
          <button
            type="button"
            className="hover:text-foreground dark:hover:text-primary transition-colors"
          >
            Repost
          </button>
          <button
            type="button"
            className="hover:text-foreground dark:hover:text-primary transition-colors"
          >
            Send
          </button>
        </div>
      </div>
    </div>
  );
}
