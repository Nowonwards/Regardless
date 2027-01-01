'use client';

import React, { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { BRAND_DNA_PROFILES } from '@/lib/brand-dna';
import { SlideViewport } from './SlideViewport';
import type { DynamicSlideCardData } from '@/lib/og/slide-layouts';

type PlatformKey = 'instagram' | 'linkedin' | 'pinterest';

interface PlatformSpec {
  id: PlatformKey;
  label: string;
  format: string;
  resolution: string;
}

const PLATFORM_SPECS: PlatformSpec[] = [
  { id: 'instagram', label: 'Instagram', format: '4:5 Carousel', resolution: '1080x1350 PNG' },
  { id: 'linkedin', label: 'LinkedIn', format: '4:5 Document', resolution: '1080x1350 PNG' },
  { id: 'pinterest', label: 'Pinterest', format: '2:3 Pin', resolution: '1000x1500 PNG' },
];

const DEV_DIRECTION = {
  theme: BRAND_DNA_PROFILES.developer_dark.theme,
  visualMode: BRAND_DNA_PROFILES.developer_dark.visualMode,
  mood: BRAND_DNA_PROFILES.developer_dark.mood,
  motif: BRAND_DNA_PROFILES.developer_dark.motif,
  palette: BRAND_DNA_PROFILES.developer_dark.palette,
  gradientStops: BRAND_DNA_PROFILES.developer_dark.gradientStops,
  typography: BRAND_DNA_PROFILES.developer_dark.typography,
  brandInspiration: BRAND_DNA_PROFILES.developer_dark.brandInspiration,
  handle: '@regardless.studio',
};

const HERO_SLIDES: Array<Omit<DynamicSlideCardData, 'direction'>> = [
  {
    slideNumber: 1,
    totalSlides: 4,
    handle: '@regardless.studio',
    layout: 'keynote_hero',
    kicker: 'Edge AI',
    headline: 'Why small models are winning on-device',
    take: 'Quantized 3B models now handle routing, extraction, and local triage without cloud round trips.',
  },
  {
    slideNumber: 2,
    totalSlides: 4,
    handle: '@regardless.studio',
    layout: 'metric_spotlight',
    kicker: 'Benchmark',
    metricValue: '60%',
    metricLabel: 'Lower edge latency',
    headline: '3B quantized models now clear sub-40ms local responses.',
    take: 'Moving hot paths onto the device cuts tail latency and token spend together.',
  },
  {
    slideNumber: 3,
    totalSlides: 4,
    handle: '@regardless.studio',
    layout: 'bento_grid',
    kicker: 'Tradeoffs',
    headline: 'Where local inference beats cloud calls',
    take: 'Pair compact local workers with frontier cloud escalation.',
    bentoItems: [
      { label: 'Privacy', value: 'On-box', detail: 'Zero data egress' },
      { label: 'Cost', value: '$0/req', detail: 'Flat user compute' },
      { label: 'Offline', value: 'Ready', detail: 'Works without signal' },
      { label: 'Latency', value: '<40ms', detail: 'Instant UI feedback' },
    ],
  },
  {
    slideNumber: 4,
    totalSlides: 4,
    handle: '@regardless.studio',
    layout: 'split_visual',
    kicker: 'Takeaway',
    headline: 'Ship hybrid routing: local first, cloud fallback.',
    take: 'Reserve large remote models for ambiguous reasoning and multi-step synthesis.',
    backgroundImageUrl: '/landing/silicon-edge-macro.jpg',
  },
];

/**
 * Top chrome of the hero preview frame showing handle and approval state.
 */
function DeckHeader() {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-border bg-card px-4 py-3">
      <div className="flex items-center gap-2.5">
        <div
          className="relative h-7 w-7 shrink-0 border border-border bg-[#0B0B0C]"
          aria-hidden="true"
        >
          <div className="absolute right-0 top-0 h-2 w-2 bg-primary" />
        </div>
        <span className="font-mono text-xs font-bold tracking-tight text-foreground">
          @regardless.studio
        </span>
      </div>
      <span className="border-2 border-border bg-accent px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.05em] text-accent-foreground">
        Approved
      </span>
    </div>
  );
}

/**
 * Interactive platform format selector bar above the live slide viewport.
 */
function PlatformBar({
  platformId,
  activeFormat,
  onSelect,
}: {
  platformId: PlatformKey;
  activeFormat: string;
  onSelect: (id: PlatformKey) => void;
}) {
  return (
    <div
      className="flex items-center justify-between gap-2 border-b-2 border-border bg-muted/60 px-3 py-2"
      role="group"
      aria-label="Preview platform format"
    >
      <div className="flex items-center gap-1.5">
        {PLATFORM_SPECS.map((platform) => {
          const isSelected = platform.id === platformId;
          return (
            <button
              key={platform.id}
              type="button"
              aria-pressed={isSelected}
              onClick={() => onSelect(platform.id)}
              className={`border px-2 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.04em] transition-colors ${
                isSelected
                  ? 'border-border bg-foreground text-background'
                  : 'border-transparent text-muted-foreground hover:border-border/50 hover:text-foreground'
              }`}
            >
              {platform.label}
            </button>
          );
        })}
      </div>
      <span className="hidden font-mono text-[10px] font-bold uppercase text-muted-foreground sm:inline">
        {activeFormat}
      </span>
    </div>
  );
}

/**
 * Footer carousel controls with prev/next buttons, numbered steppers, and slide readout.
 */
function DeckControls({
  slideIndex,
  onPrev,
  onNext,
  onSelectIndex,
}: {
  slideIndex: number;
  onPrev: () => void;
  onNext: () => void;
  onSelectIndex: (index: number) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 border-t-2 border-border bg-card px-3.5 py-2.5">
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={onPrev}
          aria-label="Previous slide"
          className="inline-flex h-8 w-8 items-center justify-center border-2 border-border bg-background text-foreground transition-colors hover:bg-muted active:translate-y-[1px]"
        >
          <ChevronLeft className="h-4 w-4" strokeWidth={2.5} aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={onNext}
          aria-label="Next slide"
          className="inline-flex h-8 w-8 items-center justify-center border-2 border-border bg-background text-foreground transition-colors hover:bg-muted active:translate-y-[1px]"
        >
          <ChevronRight className="h-4 w-4" strokeWidth={2.5} aria-hidden="true" />
        </button>
      </div>
      <div className="flex items-center gap-1.5" role="group" aria-label="Slide selector">
        {HERO_SLIDES.map((slide, index) => (
          <button
            key={slide.slideNumber}
            type="button"
            aria-label={`Show slide ${slide.slideNumber}`}
            aria-pressed={index === slideIndex}
            onClick={() => onSelectIndex(index)}
            className={`h-6 w-6 border font-mono text-[10px] font-bold transition-colors ${
              index === slideIndex
                ? 'border-border bg-primary text-primary-foreground'
                : 'border-border/50 bg-background text-muted-foreground hover:border-border hover:text-foreground'
            }`}
          >
            {slide.slideNumber}
          </button>
        ))}
      </div>
      <span className="font-mono text-[10px] font-bold uppercase text-muted-foreground">
        {slideIndex + 1} / {HERO_SLIDES.length}
      </span>
    </div>
  );
}

/**
 * Interactive live carousel deck rendered with Regardless's real Satori slide layout engine.
 */
export function HeroVisual() {
  const [slideIndex, setSlideIndex] = useState(0);
  const [platformId, setPlatformId] = useState<PlatformKey>('instagram');

  const activePlatform =
    PLATFORM_SPECS.find((entry) => entry.id === platformId) || PLATFORM_SPECS[0];
  const currentSlide = HERO_SLIDES[slideIndex];

  const handlePrev = () => {
    setSlideIndex((prev) => (prev - 1 + HERO_SLIDES.length) % HERO_SLIDES.length);
  };

  const handleNext = () => {
    setSlideIndex((prev) => (prev + 1) % HERO_SLIDES.length);
  };

  return (
    <div className="mx-auto w-full max-w-[440px] border-2 border-border bg-card shadow-hard-8 lg:ml-auto lg:mr-0">
      <DeckHeader />
      <PlatformBar
        platformId={platformId}
        activeFormat={activePlatform.format}
        onSelect={setPlatformId}
      />
      <SlideViewport
        data={{
          ...currentSlide,
          aspectRatio: '4:5',
          direction: DEV_DIRECTION,
        }}
      />
      <DeckControls
        slideIndex={slideIndex}
        onPrev={handlePrev}
        onNext={handleNext}
        onSelectIndex={setSlideIndex}
      />
    </div>
  );
}
