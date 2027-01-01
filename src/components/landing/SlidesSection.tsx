'use client';

import React, { useState } from 'react';
import {
  BRAND_DNA_PROFILES,
  type BrandDnaProfile,
  type BrandProfileId,
} from '@/lib/brand-dna';
import { SlideViewport } from './SlideViewport';
import type { DynamicSlideCardData } from '@/lib/og/slide-layouts';

interface ProfileOption {
  id: BrandProfileId;
  label: string;
}

const PROFILE_OPTIONS: ProfileOption[] = [
  { id: 'developer_dark', label: 'Developer Dark' },
  { id: 'anthropic_claude', label: 'Editorial Memo' },
  { id: 'google_gemini', label: 'Keynote Spark' },
  { id: 'openai', label: 'Minimal Grid' },
];

interface SlideSpec {
  id: string;
  caption: string;
  archetypeLabel: string;
  data: Omit<DynamicSlideCardData, 'direction'>;
}

const SLIDE_SPECS: SlideSpec[] = [
  {
    id: 'slide-1',
    caption: 'Hook slide',
    archetypeLabel: 'Keynote Hero',
    data: {
      slideNumber: 1,
      totalSlides: 3,
      handle: '@regardless.studio',
      layout: 'keynote_hero',
      kicker: 'Engineering Review',
      headline: 'Your AI pair programmer is a junior with root access.',
      take: 'Code assistants write fast code, not safe code. The review gate stays with you.',
    },
  },
  {
    id: 'slide-2',
    caption: 'Proof slide',
    archetypeLabel: 'Metric Spotlight',
    data: {
      slideNumber: 2,
      totalSlides: 3,
      handle: '@regardless.studio',
      layout: 'metric_spotlight',
      kicker: 'PR Volume',
      metricValue: '3.2x',
      metricLabel: 'Pull requests opened per engineer',
      headline: 'Who reviews the code when volume triples?',
      take: 'Speed without architecture creates debt that slows every future release.',
    },
  },
  {
    id: 'slide-3',
    caption: 'Action slide',
    archetypeLabel: 'Bento Grid',
    data: {
      slideNumber: 3,
      totalSlides: 3,
      handle: '@regardless.studio',
      layout: 'bento_grid',
      kicker: 'Checklist',
      headline: 'Read the diff. Every single time.',
      take: 'Automate boilerplate and keep humans at approval gates.',
      bentoItems: [
        { label: 'Lints', value: 'Strict', detail: 'Catch drift before review' },
        { label: 'Tests', value: '90%', detail: 'Cover every changed branch' },
        { label: 'Auth', value: 'Scoped', detail: 'Least-privilege defaults' },
        { label: 'Gate', value: 'Human', detail: 'Approve before merging' },
      ],
    },
  },
];

/**
 * Toolbar switching the live Brand DNA visual preset across all previewed slide cards.
 */
function BrandProfileToolbar({
  profileId,
  onSelect,
}: {
  profileId: BrandProfileId;
  onSelect: (id: BrandProfileId) => void;
}) {
  return (
    <div
      className="mb-8 flex flex-wrap items-center gap-2.5"
      role="group"
      aria-label="Brand DNA visual profiles"
    >
      {PROFILE_OPTIONS.map((option) => {
        const isSelected = option.id === profileId;
        const profile = BRAND_DNA_PROFILES[option.id];
        return (
          <button
            key={option.id}
            type="button"
            aria-pressed={isSelected}
            onClick={() => onSelect(option.id)}
            className={`inline-flex items-center gap-2.5 whitespace-nowrap border-2 border-border px-4 py-2 font-mono text-xs font-bold uppercase tracking-[0.04em] transition-all ${
              isSelected
                ? 'bg-foreground text-background shadow-hard'
                : 'bg-card text-foreground hover:bg-muted'
            }`}
          >
            <span
              className="h-3 w-3 shrink-0 border border-current"
              style={{ backgroundColor: profile.palette.accent }}
              aria-hidden="true"
            />
            <span>{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * Framed slide preview card pairing a live Satori layout viewport with its archetype caption.
 */
function SlideArchetypeCard({
  slide,
  profile,
}: {
  slide: SlideSpec;
  profile: BrandDnaProfile;
}) {
  return (
    <figure className="flex flex-col border-2 border-border bg-card shadow-hard-6 transition-transform duration-150 hover:-translate-y-1">
      <SlideViewport
        data={{
          ...slide.data,
          direction: {
            theme: profile.theme,
            visualMode: profile.visualMode,
            mood: profile.mood,
            motif: profile.motif,
            palette: profile.palette,
            gradientStops: profile.gradientStops,
            typography: profile.typography,
            brandInspiration: profile.brandInspiration,
            handle: '@regardless.studio',
          },
        }}
      />
      <figcaption className="flex items-center justify-between border-t-2 border-border bg-card px-4 py-3 font-mono text-[11px] font-bold uppercase tracking-[0.04em]">
        <span className="text-foreground">{slide.archetypeLabel}</span>
        <span className="text-muted-foreground">{slide.caption}</span>
      </figcaption>
    </figure>
  );
}

/**
 * Full-width interactive showcase powered by live Brand DNA profiles and Satori slide layouts.
 */
export function SlidesSection() {
  const [profileId, setProfileId] = useState<BrandProfileId>('developer_dark');
  const activeProfile = BRAND_DNA_PROFILES[profileId];

  return (
    <section
      id="slides"
      className="w-full border-b-2 border-border bg-background py-16 md:py-20 lg:py-24"
    >
      <div className="mx-auto max-w-[1280px] px-5 md:px-8 lg:px-12">
        <div className="mb-8 max-w-[680px]">
          <span className="mb-4 inline-block border-2 border-border bg-highlight px-2.5 py-0.5 font-mono text-[11px] font-bold uppercase tracking-[0.06em] text-highlight-foreground">
            Slide Engine
          </span>
          <h2 className="font-sans text-3xl font-black leading-[0.98] tracking-[-0.03em] text-foreground sm:text-4xl md:text-5xl">
            Text rendered from code. Never misspelled.
          </h2>
          <p className="mt-4 font-sans text-base leading-relaxed text-muted-foreground md:text-lg">
            Every slide compiles from Satori layout primitives at native resolution, adapting
            typography and color through Brand DNA profiles.
          </p>
        </div>
        <BrandProfileToolbar profileId={profileId} onSelect={setProfileId} />
        <div className="grid grid-cols-1 gap-6 md:grid-cols-3 lg:gap-8">
          {SLIDE_SPECS.map((slide) => (
            <SlideArchetypeCard key={slide.id} slide={slide} profile={activeProfile} />
          ))}
        </div>
      </div>
    </section>
  );
}
