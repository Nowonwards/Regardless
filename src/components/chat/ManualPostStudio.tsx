'use client';

import { useState, useRef, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import {
  Instagram as InstagramIcon,
  Linkedin as LinkedinIcon,
  Plus,
  Trash2,
  Upload,
  ChevronUp,
  ChevronDown,
  Check,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Hash,
  Link2,
  AlertTriangle,
} from 'lucide-react';
import { Platform, PostFormat, PinterestBoard } from '@/types';
import { PLATFORM_SPECS, getPlatformSpec, enforcePlatformFormat } from '@/lib/platform-specs';
import { validateAffiliateDestinationUrl } from '@/lib/pinterest-affiliate';
import { cn } from '@/lib/utils';

interface SlideDraft {
  id: string;
  headline: string;
  body: string;
  imageUrl?: string;
  imageFileName?: string;
}

const PLATFORM_CARDS: { id: Platform; icon: React.ReactNode }[] = [
  { id: 'INSTAGRAM', icon: <InstagramIcon className="h-5 w-5" /> },
  { id: 'LINKEDIN', icon: <LinkedinIcon className="h-5 w-5" /> },
  { id: 'PINTEREST', icon: <span className="font-mono font-bold text-sm">P</span> },
];

export function ManualPostStudio() {
  const router = useRouter();

  const [connectedPlatforms, setConnectedPlatforms] = useState<Platform[] | null>(null);
  const [platform, setPlatform] = useState<Platform>('INSTAGRAM');
  const [format, setFormat] = useState<PostFormat>('carousel');
  const [title, setTitle] = useState('');
  const [caption, setCaption] = useState('');
  const [hashtagsText, setHashtagsText] = useState('');
  const [altText, setAltText] = useState('');
  const [destinationUrl, setDestinationUrl] = useState('');
  const [boardId, setBoardId] = useState('');
  const [boardName, setBoardName] = useState('');
  const [affiliateDisclosure, setAffiliateDisclosure] = useState(true);
  const [pinterestBoards, setPinterestBoards] = useState<PinterestBoard[]>([]);
  const [isLoadingBoards, setIsLoadingBoards] = useState(false);
  const [boardsError, setBoardsError] = useState<string | null>(null);
  const [activeSlideId, setActiveSlideId] = useState<string>('slide-1');
  const [slides, setSlides] = useState<SlideDraft[]>([
    { id: 'slide-1', headline: '', body: '' },
  ]);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [uploadingSlideId, setUploadingSlideId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const fileInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  useEffect(() => {
    let active = true;
    const loadPlatforms = async () => {
      try {
        const res = await fetch('/api/platforms');
        if (!res.ok) return;
        const data = await res.json();
        const connected = (data.connections || [])
          .filter((c: any) => c.status === 'CONNECTED')
          .map((c: any) => c.platform as Platform);
        if (active) {
          setConnectedPlatforms(connected);
          if (connected.length > 0 && !connected.includes(platform)) {
            const next = connected[0];
            setPlatform(next);
            setFormat(getPlatformSpec(next).defaultFormat);
          }
        }
      } catch {
        if (active) setConnectedPlatforms([]);
      }
    };
    loadPlatforms();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const spec = getPlatformSpec(platform);
  const effectiveFormat = enforcePlatformFormat(format, platform);
  const isTextOnly = effectiveFormat === 'text';
  const isSingleVisual = effectiveFormat === 'single-image' || effectiveFormat === 'pin';
  const isPinterest = platform === 'PINTEREST';
  const isLinkedIn = platform === 'LINKEDIN';
  const urlValidation = validateAffiliateDestinationUrl(destinationUrl);

  useEffect(() => {
    if (platform !== 'PINTEREST') return;
    let active = true;
    const loadBoards = async () => {
      setIsLoadingBoards(true);
      setBoardsError(null);
      try {
        const res = await fetch('/api/platforms/pinterest/boards');
        const data = await res.json().catch(() => ({}));
        if (!active) return;
        if (Array.isArray(data.boards) && data.boards.length > 0) {
          setPinterestBoards(data.boards);
          if (!boardId) {
            setBoardId(data.boards[0].id);
            setBoardName(data.boards[0].name);
          }
        } else if (data.error) {
          setBoardsError(data.error);
        } else if (data.connected === false) {
          setBoardsError('Connect Pinterest in Settings to load your boards.');
        }
      } catch {
        if (active) setBoardsError('Could not load Pinterest boards.');
      } finally {
        if (active) setIsLoadingBoards(false);
      }
    };
    loadBoards();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [platform]);

  const manualFormats: PostFormat[] = spec.allowedFormats.filter((f) => f !== 'video');

  const handleSelectPlatform = (next: Platform) => {
    setPlatform(next);
    const nextSpec = getPlatformSpec(next);
    setFormat(nextSpec.defaultFormat);
    setErrorMessage(null);
    if (next === 'PINTEREST' || nextSpec.defaultFormat === 'single-image') {
      setSlides((prev) => [prev[0] || { id: 'slide-1', headline: '', body: '' }]);
      setActiveSlideId(slides[0]?.id || 'slide-1');
    }
  };

  const handleSelectFormat = (next: PostFormat) => {
    setFormat(next);
    if (next === 'single-image' || next === 'pin') {
      const first = slides[0] || { id: 'slide-1', headline: '', body: '' };
      setSlides([first]);
      setActiveSlideId(first.id);
    } else if (next === 'carousel' && slides.length === 0) {
      const first = { id: 'slide-1', headline: '', body: '' };
      setSlides([first]);
      setActiveSlideId(first.id);
    }
  };

  const activeIndex = Math.max(0, slides.findIndex((s) => s.id === activeSlideId));
  const activeSlide = slides[activeIndex] || slides[0];

  const addSlide = () => {
    if (slides.length >= 10) return;
    const newId = `slide-${Date.now()}`;
    setSlides((prev) => [...prev, { id: newId, headline: '', body: '' }]);
    setActiveSlideId(newId);
  };

  const removeSlide = (id: string) => {
    if (slides.length <= 1) return;
    setSlides((prev) => {
      const filtered = prev.filter((s) => s.id !== id);
      if (activeSlideId === id) {
        setActiveSlideId(filtered[0]?.id || '');
      }
      return filtered;
    });
  };

  const updateSlide = (id: string, field: keyof SlideDraft, value: string) => {
    setSlides((prev) => prev.map((s) => (s.id === id ? { ...s, [field]: value } : s)));
  };

  const moveSlide = (index: number, direction: 'up' | 'down') => {
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= slides.length) return;
    setSlides((prev) => {
      const copy = [...prev];
      const temp = copy[index];
      copy[index] = copy[targetIndex];
      copy[targetIndex] = temp;
      return copy;
    });
  };

  const handleImageFileChange = async (
    slideId: string,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingSlideId(slideId);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await fetch('/api/images/upload', { method: 'POST', body: formData });
      if (res.ok) {
        const data = await res.json();
        updateSlide(slideId, 'imageUrl', data.url || data.dataUrl);
        updateSlide(slideId, 'imageFileName', file.name);
      } else {
        const errData = await res.json().catch(() => ({}));
        if (errData?.code === 'CLOUDINARY_REQUIRED') {
          setErrorMessage(
            errData.error || 'Connect your cloud storage before uploading images for slides.'
          );
          if (typeof window !== 'undefined') {
            window.dispatchEvent(
              new CustomEvent('regardless:cloudinary-required', {
                detail: { message: errData.error },
              })
            );
          }
          return;
        }
        const reader = new FileReader();
        reader.onload = (event) => {
          if (event.target?.result) {
            updateSlide(slideId, 'imageUrl', event.target.result as string);
            updateSlide(slideId, 'imageFileName', file.name);
          }
        };
        reader.readAsDataURL(file);
      }
    } catch {
      const reader = new FileReader();
      reader.onload = (event) => {
        if (event.target?.result) {
          updateSlide(slideId, 'imageUrl', event.target.result as string);
          updateSlide(slideId, 'imageFileName', file.name);
        }
      };
      reader.readAsDataURL(file);
    } finally {
      setUploadingSlideId(null);
    }
  };

  const parseHashtags = (): string[] =>
    hashtagsText
      .split(/[\s,]+/)
      .map((t) => t.trim())
      .filter(Boolean)
      .map((t) => (t.startsWith('#') ? t : `#${t}`))
      .slice(0, spec.maxHashtags);

  const buildPayload = (scheduledAt?: string) => {
    const resolvedTitle = title.trim();
    const resolvedCaption = caption.trim() || resolvedTitle;
    const formattedSlides = isTextOnly
      ? []
      : (isSingleVisual ? [slides[0]] : slides).map((s, idx) => ({
          id: s.id,
          type: s.imageUrl ? 'mixed' : 'text',
          imageUrl: s.imageUrl,
          headline: (s.headline.trim() || (isPinterest ? resolvedTitle : `Slide ${idx + 1}`)),
          body: s.body.trim(),
          text: s.body.trim(),
          order: idx + 1,
        }));

    return {
      title: resolvedTitle,
      platform,
      format: effectiveFormat,
      slides: formattedSlides,
      caption: resolvedCaption,
      hashtags: parseHashtags(),
      altTexts: isTextOnly
        ? []
        : isPinterest && altText.trim()
          ? [altText.trim().slice(0, 500)]
          : formattedSlides.map((s) => s.headline),
      ...(isPinterest && destinationUrl.trim() ? { destinationUrl: destinationUrl.trim() } : {}),
      ...(isPinterest && boardId ? { boardId } : {}),
      ...(isPinterest && boardName ? { boardName } : {}),
      ...(isPinterest ? { affiliateDisclosure } : {}),
      ...(scheduledAt ? { scheduledAt } : {}),
    };
  };

  const submitPost = async (mode: 'draft' | 'schedule') => {
    setErrorMessage(null);
    setSuccessMessage(null);

    if (!title.trim()) {
      setErrorMessage(isPinterest ? 'Please enter a Pin title (max 100 chars).' : 'Please enter a post title to name your draft.');
      return;
    }
    if (isPinterest && destinationUrl.trim() && !urlValidation.valid) {
      setErrorMessage(urlValidation.error || 'Enter a valid affiliate destination URL.');
      return;
    }
    if (isTextOnly && !caption.trim()) {
      setErrorMessage('Please enter your LinkedIn post copy.');
      return;
    }

    setIsSubmitting(true);
    try {
      let scheduledIso: string | undefined;
      if (mode === 'schedule') {
        const targetDate = new Date();
        targetDate.setDate(targetDate.getDate() + 1);
        targetDate.setHours(9, 0, 0, 0);
        scheduledIso = targetDate.toISOString();
      }

      const res = await fetch('/api/posts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(buildPayload(scheduledIso)),
      });

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.error || 'Failed to save post');
      }

      if (mode === 'schedule') {
        setSuccessMessage('Post scheduled for tomorrow 9:00 AM! Redirecting...');
        setTimeout(() => router.push('/calendar'), 900);
      } else {
        setSuccessMessage('Draft saved successfully! Redirecting to drafts...');
        setTimeout(() => router.push('/drafts'), 900);
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to save post');
    } finally {
      setIsSubmitting(false);
    }
  };

  const aspectClass =
    platform === 'PINTEREST'
      ? 'aspect-[2/3]'
      : platform === 'LINKEDIN' && effectiveFormat === 'single-image'
        ? 'aspect-[16/9]'
        : 'aspect-[4/5]';

  return (
    <div className="flex flex-col min-[1080px]:flex-row items-start gap-8 w-full pb-12">
      {/* Editor on Left */}
      <div className="flex-1 w-full space-y-8 min-w-0">
        {errorMessage && (
          <div className="p-3 bg-destructive text-destructive-foreground border-2 border-border font-sans text-xs flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        {successMessage && (
          <div className="p-3 bg-surface border-2 border-border text-foreground font-sans text-xs flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span>{successMessage}</span>
          </div>
        )}

        {/* Step 1: Platform */}
        <section className="space-y-3">
          <div className="flex items-center gap-2.5">
            <span className="font-mono text-[11px] font-bold border-2 border-border px-1.5 py-0.5 bg-muted text-foreground">
              01
            </span>
            <h2 className="font-sans font-bold text-lg text-foreground">Platform</h2>
          </div>
          <p className="text-muted-foreground text-sm">
            Pick one channel — the editor adapts to its native format, aspect ratio, and character limits.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            {PLATFORM_CARDS.map(({ id, icon }) => {
              const cardSpec = PLATFORM_SPECS[id];
              const isSelected = platform === id;
              const isConnected = connectedPlatforms ? connectedPlatforms.includes(id) : null;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => handleSelectPlatform(id)}
                  className={cn(
                    'relative border-2 text-left p-4 flex flex-col justify-between min-h-[124px] transition-all bg-card cursor-pointer select-none',
                    isSelected
                      ? 'border-primary shadow-[5px_5px_0_0_var(--primary)] -translate-x-[2px] -translate-y-[2px]'
                      : 'border-border hover:shadow-[3px_3px_0_0_var(--border)]'
                  )}
                >
                  {isSelected && (
                    <div
                      className="absolute top-2 right-2 w-[22px] h-[22px] bg-primary text-primary-foreground flex items-center justify-center"
                      aria-hidden="true"
                    >
                      <Check className="h-3.5 w-3.5 stroke-[3]" />
                    </div>
                  )}
                  <div>
                    <div className="w-[30px] h-[30px] border-2 border-border bg-background flex items-center justify-center mb-2 text-foreground">
                      {icon}
                    </div>
                    <h3 className="font-sans font-bold text-sm text-foreground">{cardSpec.name}</h3>
                    <p className="text-xs text-muted-foreground mt-0.5 leading-snug">
                      {cardSpec.shortFormatsSummary}
                    </p>
                  </div>
                  <div className="mt-3 flex items-center justify-between gap-2">
                    {isConnected === true ? (
                      <span className="font-mono text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                        Connected
                      </span>
                    ) : isConnected === false ? (
                      <Link
                        href="/settings"
                        onClick={(e) => e.stopPropagation()}
                        className="font-mono text-[11px] text-muted-foreground hover:underline"
                      >
                        Not connected
                      </Link>
                    ) : (
                      <span className="font-mono text-[11px] text-muted-foreground">Checking...</span>
                    )}
                    <span className="font-mono text-[10px] text-muted-foreground border border-border px-1.5 py-0.5">
                      {cardSpec.aspectRatio}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Native format toggle for the active platform */}
          {manualFormats.length > 1 && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground mr-1">
                Format:
              </span>
              {manualFormats.map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => handleSelectFormat(fmt)}
                  className={cn(
                    'border-2 border-border px-3 py-1 font-mono text-xs font-bold transition-none',
                    effectiveFormat === fmt
                      ? 'bg-foreground text-background'
                      : 'bg-card text-foreground hover:bg-muted'
                  )}
                >
                  {spec.formatLabels[fmt]}
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Step 2: Title / SEO Pin Title */}
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="font-mono text-[11px] font-bold border-2 border-border px-1.5 py-0.5 bg-muted text-foreground">
                02
              </span>
              <h2 className="font-sans font-bold text-lg text-foreground">
                {isPinterest ? 'Pin title' : 'Post title'}
              </h2>
            </div>
            {isPinterest && (
              <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                {title.length} / {spec.maxTitleChars}
              </span>
            )}
          </div>
          <p className="text-muted-foreground text-sm">
            {isPinterest
              ? 'Published as the searchable Pinterest Pin title (max 100 chars).'
              : 'Internal name for this draft in your workspace.'}
          </p>
          <input
            type="text"
            value={title}
            maxLength={isPinterest ? spec.maxTitleChars : undefined}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={
              isPinterest
                ? 'e.g. Redis Caching Patterns Visual Cheat Sheet'
                : isLinkedIn
                  ? 'e.g. Why Most Teams Prematurely Split Into Microservices'
                  : 'e.g. 5 Architecture Patterns for High-Throughput APIs'
            }
            className="w-full h-11 px-3 border-2 border-border bg-card font-sans text-sm text-foreground placeholder:text-muted-foreground outline-none focus:border-accent"
          />
        </section>

        {/* Step 3: Visuals / Slides (hidden for LinkedIn Text Post) */}
        {!isTextOnly && (
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span className="font-mono text-[11px] font-bold border-2 border-border px-1.5 py-0.5 bg-muted text-foreground">
                  03
                </span>
                <h2 className="font-sans font-bold text-lg text-foreground">
                  {isPinterest
                    ? 'Pin Graphic (2:3)'
                    : isSingleVisual
                      ? `${spec.visualLabel} (${spec.aspectRatio})`
                      : 'Slides'}
                </h2>
                {!isSingleVisual && (
                  <span className="font-mono text-xs text-muted-foreground ml-1">
                    {String(slides.length).padStart(2, '0')} slides
                  </span>
                )}
              </div>

              {!isSingleVisual && (
                <button
                  type="button"
                  onClick={addSlide}
                  disabled={slides.length >= 10}
                  className="border-2 border-border bg-card text-foreground shadow-[2px_2px_0_0_var(--border)] font-sans font-bold text-xs px-3 py-1.5 inline-flex items-center gap-1.5 hover:bg-muted disabled:opacity-40"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add slide</span>
                </button>
              )}
            </div>

            <div className="space-y-3">
              {(isSingleVisual ? [slides[0]] : slides).map((slide, index) => {
                const isExpanded = isSingleVisual || slide.id === activeSlideId;
                const slideNumber = String(index + 1).padStart(2, '0');
                return (
                  <div
                    key={slide.id}
                    className={cn(
                      'border-2 transition-all bg-card',
                      isExpanded ? 'border-accent shadow-[5px_5px_0_0_var(--accent)]' : 'border-border'
                    )}
                  >
                    {!isSingleVisual && (
                      <div
                        onClick={() => setActiveSlideId(slide.id)}
                        className={cn(
                          'p-3 flex items-center justify-between gap-3 cursor-pointer select-none bg-card',
                          isExpanded && 'border-b-2 border-border'
                        )}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="font-mono text-xs font-bold text-muted-foreground shrink-0">
                            {slideNumber}
                          </span>
                          <span className="font-sans font-bold text-sm text-foreground truncate">
                            {slide.headline.trim() || 'Untitled slide'}
                          </span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            disabled={index === 0}
                            onClick={() => moveSlide(index, 'up')}
                            aria-label={`Move slide ${index + 1} up`}
                            className="w-[30px] h-[30px] border-2 border-border bg-background flex items-center justify-center text-foreground hover:bg-muted disabled:opacity-30"
                          >
                            <ChevronUp className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            disabled={index === slides.length - 1}
                            onClick={() => moveSlide(index, 'down')}
                            aria-label={`Move slide ${index + 1} down`}
                            className="w-[30px] h-[30px] border-2 border-border bg-background flex items-center justify-center text-foreground hover:bg-muted disabled:opacity-30"
                          >
                            <ChevronDown className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            disabled={slides.length <= 1}
                            onClick={() => removeSlide(slide.id)}
                            aria-label={`Delete slide ${index + 1}`}
                            className="w-[30px] h-[30px] border-2 border-border bg-background flex items-center justify-center text-foreground hover:bg-muted disabled:opacity-30"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    )}

                    {isExpanded && (
                      <div className="p-4 grid grid-cols-1 sm:grid-cols-[160px_1fr] gap-4">
                        <div className="relative">
                          <input
                            type="file"
                            ref={(el) => {
                              fileInputRefs.current[slide.id] = el;
                            }}
                            accept="image/png,image/jpeg,image/webp"
                            className="hidden"
                            onChange={(e) => handleImageFileChange(slide.id, e)}
                          />
                          {slide.imageUrl ? (
                            <div className={cn('relative w-full border-2 border-border overflow-hidden bg-black group', aspectClass)}>
                              <Image src={slide.imageUrl} alt="Slide image" fill unoptimized className="object-cover" />
                              <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 flex flex-col items-center justify-center p-2 transition-opacity">
                                <button
                                  type="button"
                                  onClick={() => fileInputRefs.current[slide.id]?.click()}
                                  className="border border-white bg-white/20 text-white font-mono text-[10px] px-2 py-1 mb-1"
                                >
                                  Replace
                                </button>
                                <button
                                  type="button"
                                  onClick={() => updateSlide(slide.id, 'imageUrl', '')}
                                  className="border border-white bg-destructive text-destructive-foreground font-mono text-[10px] px-2 py-1"
                                >
                                  Remove
                                </button>
                              </div>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => fileInputRefs.current[slide.id]?.click()}
                              className={cn(
                                'w-full border-2 border-dashed border-border bg-muted/20 hover:bg-muted/40 flex flex-col items-center justify-center p-3 text-center transition-colors select-none',
                                aspectClass
                              )}
                            >
                              {uploadingSlideId === slide.id ? (
                                <Loader2 className="h-5 w-5 animate-spin text-foreground mb-1" />
                              ) : (
                                <Upload className="h-5 w-5 text-muted-foreground mb-1" />
                              )}
                              <span className="font-sans font-bold text-[13px] text-foreground">
                                Upload {spec.aspectRatio}
                              </span>
                              <span className="font-mono text-[10px] text-muted-foreground mt-0.5">
                                PNG, JPG or WebP
                              </span>
                            </button>
                          )}
                        </div>

                        <div className="space-y-3">
                          <div>
                            <label className="block font-mono text-[11px] font-bold uppercase tracking-wider text-muted-foreground mb-1">
                              {isPinterest ? 'Graphic Overlay Headline' : 'Headline'}
                            </label>
                            <input
                              type="text"
                              value={slide.headline}
                              onChange={(e) => updateSlide(slide.id, 'headline', e.target.value)}
                              placeholder="e.g. Stop Using Microservices For Everything"
                              className="w-full h-10 px-3 border-2 border-border bg-card font-sans text-sm text-foreground placeholder:text-muted-foreground outline-none focus:border-accent"
                            />
                          </div>
                          <div>
                            <label className="block font-mono text-[11px] font-bold uppercase tracking-wider text-muted-foreground mb-1">
                              Body (optional)
                            </label>
                            <textarea
                              value={slide.body}
                              onChange={(e) => updateSlide(slide.id, 'body', e.target.value)}
                              placeholder="Explain the core takeaway or list short bullet points..."
                              rows={3}
                              className="w-full min-h-[96px] p-2.5 border-2 border-border bg-card font-sans text-sm text-foreground placeholder:text-muted-foreground outline-none focus:border-accent resize-y"
                            />
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Step 3/4: Platform-Native Copy, Alt Text & Hashtags */}
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="font-mono text-[11px] font-bold border-2 border-border px-1.5 py-0.5 bg-muted text-foreground">
                {isTextOnly ? '03' : '04'}
              </span>
              <h2 className="font-sans font-bold text-lg text-foreground">{spec.copyLabel}</h2>
            </div>
            <span
              className={cn(
                'font-mono text-[11px] tabular-nums',
                caption.length > spec.maxCaptionChars ? 'text-destructive font-bold' : 'text-muted-foreground'
              )}
            >
              {caption.length} / {spec.maxCaptionChars}
            </span>
          </div>

          {spec.hookHint && (
            <p className="text-xs text-muted-foreground font-mono">{spec.hookHint}</p>
          )}

          <textarea
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            maxLength={spec.maxCaptionChars}
            rows={isLinkedIn ? 7 : 4}
            placeholder={
              isLinkedIn
                ? 'Lead with a sharp 2-line hook before the ~210-char fold, then share concise insights and end with a question...'
                : isPinterest
                  ? 'Write a keyword-rich description explaining what people will learn or save from this Pin...'
                  : 'Write your Instagram caption with a clear takeaway and CTA...'
            }
            className="w-full p-3 border-2 border-border bg-card font-sans text-sm text-foreground placeholder:text-muted-foreground outline-none focus:border-accent resize-y"
          />

          {isPinterest && (
            <div className="space-y-4 p-4 border-2 border-border bg-surface/50">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase tracking-wider text-foreground">
                    <Link2 className="h-3.5 w-3.5" />
                    Destination / Affiliate URL
                  </label>
                  <span className="font-mono text-[10px] text-muted-foreground uppercase">
                    Clickable Pin link
                  </span>
                </div>
                <input
                  type="url"
                  value={destinationUrl}
                  onChange={(e) => setDestinationUrl(e.target.value)}
                  placeholder="https://example.com/product?ref=your-affiliate-id"
                  className="w-full h-10 px-3 border-2 border-border bg-card font-mono text-xs text-foreground placeholder:text-muted-foreground outline-none focus:border-accent"
                />
                {!urlValidation.valid && urlValidation.error && (
                  <p className="text-[11px] font-mono text-destructive">{urlValidation.error}</p>
                )}
                {urlValidation.warning && (
                  <p className="text-[11px] font-mono text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    <span>{urlValidation.warning}</span>
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
                <div className="space-y-1.5">
                  <label className="block font-mono text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    Target Pinterest Board
                  </label>
                  {pinterestBoards.length > 0 ? (
                    <select
                      value={boardId}
                      onChange={(e) => {
                        const selected = pinterestBoards.find((b) => b.id === e.target.value);
                        setBoardId(e.target.value);
                        setBoardName(selected?.name || '');
                      }}
                      className="w-full h-10 px-3 border-2 border-border bg-card font-mono text-xs text-foreground outline-none focus:border-accent"
                    >
                      {pinterestBoards.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <div className="h-10 px-3 border-2 border-dashed border-border bg-card flex items-center text-[11px] font-mono text-muted-foreground truncate">
                      {isLoadingBoards ? 'Loading boards...' : boardsError || 'Default first board'}
                    </div>
                  )}
                </div>

                <label className="flex items-start gap-2.5 p-2.5 border-2 border-border bg-card cursor-pointer select-none sm:mt-6">
                  <input
                    type="checkbox"
                    checked={affiliateDisclosure}
                    onChange={(e) => setAffiliateDisclosure(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-primary shrink-0"
                  />
                  <span className="text-[11px] leading-snug text-foreground">
                    <strong className="font-mono uppercase text-[10px] block">
                      Add FTC Affiliate Disclosure
                    </strong>
                    Appends &quot;#affiliate&quot; note automatically on publish.
                  </span>
                </label>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="font-mono text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    Alt Text (accessibility &amp; SEO)
                  </label>
                  <span className="font-mono text-[10px] text-muted-foreground tabular-nums">
                    {altText.length} / {spec.maxAltTextChars}
                  </span>
                </div>
                <input
                  type="text"
                  value={altText}
                  maxLength={spec.maxAltTextChars}
                  onChange={(e) => setAltText(e.target.value)}
                  placeholder="Describe the Pin visual clearly for screen readers and search..."
                  className="w-full h-10 px-3 border-2 border-border bg-card font-sans text-sm text-foreground placeholder:text-muted-foreground outline-none focus:border-accent"
                />
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <label className="flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              <Hash className="h-3 w-3" />
              {isPinterest ? 'Keywords / Tags' : 'Hashtags'} ({spec.recommendedHashtags})
            </label>
            <input
              type="text"
              value={hashtagsText}
              onChange={(e) => setHashtagsText(e.target.value)}
              placeholder={
                isLinkedIn
                  ? '#engineering #architecture #software'
                  : isPinterest
                    ? '#systemdesign #cheatsheet #backend'
                    : '#coding #webdev #architecture #learn'
              }
              className="w-full h-10 px-3 border-2 border-border bg-card font-mono text-xs text-foreground placeholder:text-muted-foreground outline-none focus:border-accent"
            />
          </div>
        </section>
      </div>

      {/* Sticky Live Preview */}
      <div className="w-full min-[1080px]:w-[340px] shrink-0 min-[1080px]:sticky min-[1080px]:top-[20px]">
        <div className="border-2 border-border bg-card p-4 shadow-[4px_4px_0_0_var(--border)]">
          <div className="flex items-center justify-between pb-2 border-b-2 border-border">
            <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              Live preview
            </span>
            <span className="font-mono text-[11px] font-bold uppercase text-foreground">
              {spec.name} · {spec.formatLabels[effectiveFormat]}
            </span>
          </div>

          {isTextOnly ? (
            <div className="max-w-[280px] w-full mx-auto border-2 border-border bg-white text-zinc-900 mt-3 p-4 space-y-2 shadow-[4px_4px_0_0_var(--border)]">
              <div className="flex items-center gap-2 pb-2 border-b border-zinc-200">
                <div className="w-8 h-8 bg-[#0A66C2] text-white font-bold text-xs flex items-center justify-center">
                  in
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-bold leading-tight truncate">Regardless</p>
                  <p className="text-[10px] text-zinc-500">Just now</p>
                </div>
              </div>
              <p className="text-xs leading-relaxed whitespace-pre-wrap line-clamp-[10]">
                {caption.trim() || title.trim() || 'Your LinkedIn post copy appears here...'}
              </p>
              {hashtagsText.trim() && (
                <p className="text-[11px] font-medium text-[#0A66C2] truncate">
                  {parseHashtags().join(' ')}
                </p>
              )}
            </div>
          ) : (
            <div className="max-w-[280px] w-full mx-auto border-2 border-border bg-[#0B0B0C] text-white mt-3 overflow-hidden shadow-[4px_4px_0_0_var(--border)]">
              <div className="h-9 px-3 border-b border-zinc-800 flex items-center gap-2 bg-[#0B0B0C]">
                <div className="w-[24px] h-[24px] bg-[#FF4B1F] flex items-center justify-center font-bold text-xs text-black shrink-0 font-sans">
                  R
                </div>
                <span className="font-sans font-bold text-xs text-zinc-100 truncate">
                  regardless.dev
                </span>
              </div>

              <div className={cn('w-full bg-[#12141C] p-4 flex flex-col justify-between relative overflow-hidden text-left', aspectClass)}>
                {activeSlide?.imageUrl ? (
                  <img
                    src={activeSlide.imageUrl}
                    alt={activeSlide.headline || 'Preview'}
                    className="absolute inset-0 w-full h-full object-cover"
                  />
                ) : null}
                <div className="relative z-10 flex items-center justify-between w-full">
                  <div className="w-8 h-1 bg-[#FF4B1F]" />
                  {!isSingleVisual && (
                    <span className="font-mono text-[10px] text-zinc-300 bg-black/60 px-1.5 py-0.5 border border-white/20">
                      {String(activeIndex + 1).padStart(2, '0')} / {String(slides.length).padStart(2, '0')}
                    </span>
                  )}
                </div>
                <div className={cn('relative z-10 my-auto space-y-2', activeSlide?.imageUrl && 'bg-black/55 p-2.5')}>
                  <h3 className="font-sans font-bold text-base leading-snug text-white">
                    {activeSlide?.headline.trim() || (isPinterest ? title.trim() : '') || 'Your headline appears here'}
                  </h3>
                  {activeSlide?.body.trim() && (
                    <p className="text-xs text-zinc-200 leading-relaxed whitespace-pre-wrap line-clamp-5">
                      {activeSlide.body}
                    </p>
                  )}
                </div>
                <div className="relative z-10 pt-2 border-t border-zinc-800/80 flex items-center justify-between text-[10px] font-mono text-zinc-300">
                  <span>{spec.aspectRatio}</span>
                  {isPinterest && <span>Pin</span>}
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 max-w-[280px] w-full mx-auto mt-4 pr-1 pb-1">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => submitPost('draft')}
              className="min-w-0 whitespace-nowrap px-2 py-[9px] text-xs font-sans font-bold border-2 border-border bg-card text-foreground shadow-[3px_3px_0_0_var(--border)] hover:translate-x-[1px] hover:translate-y-[1px] disabled:opacity-50"
            >
              Save draft
            </button>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => submitPost('schedule')}
              className="min-w-0 whitespace-nowrap px-2 py-[9px] text-xs font-sans font-bold border-2 border-border bg-primary text-primary-foreground shadow-[3px_3px_0_0_var(--border)] hover:translate-x-[1px] hover:translate-y-[1px] disabled:opacity-50"
            >
              Schedule
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
