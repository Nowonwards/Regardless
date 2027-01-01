import React from 'react';
import { ImageResponse } from 'next/og';
import {
  CreativeDirection,
  DEFAULT_CREATIVE_DIRECTION,
  SLIDE_LAYOUTS,
  SlideAspectRatio,
  SlideLayoutArchetype,
  getSlideDimensionsForAspectRatio,
  parseCreativeDirection,
} from '@/lib/creative-direction';
import { createDynamicSlideElement } from '@/lib/og/slide-layouts';
import type { SlideBentoItem } from '@/types';

export interface SlideCardData {
  headline: string;
  take: string;
  slideNumber: number;
  totalSlides: number;
  handle?: string;
  direction?: Partial<CreativeDirection>;
  aspectRatio?: SlideAspectRatio;
  layout?: SlideLayoutArchetype;
  kicker?: string;
  metricValue?: string;
  metricLabel?: string;
  bentoItems?: SlideBentoItem[];
  backgroundImageUrl?: string;
}

const VALID_ASPECT_RATIOS = new Set<SlideAspectRatio>(['4:5', '2:3', '16:9', '9:16', '1:1']);
const VALID_LAYOUTS = new Set<SlideLayoutArchetype>(SLIDE_LAYOUTS);
const MAX_HEADLINE_CHARS = 240;
const MAX_TAKE_CHARS = 420;

let interRegularFont: ArrayBuffer | null = null;
let interBoldFont: ArrayBuffer | null = null;
let playfairBoldFont: ArrayBuffer | null = null;
let jetbrainsMonoBoldFont: ArrayBuffer | null = null;
let interLoadPromise: Promise<void> | null = null;
let playfairLoadPromise: Promise<void> | null = null;
let monoLoadPromise: Promise<void> | null = null;

async function ensureInterFontsLoaded(): Promise<void> {
  if (interRegularFont && interBoldFont) return;
  if (!interLoadPromise) {
    interLoadPromise = (async () => {
      try {
        if (!interRegularFont) {
          const res = await fetch(
            'https://cdn.jsdelivr.net/fontsource/fonts/inter@latest/latin-400-normal.woff',
            { signal: AbortSignal.timeout(8000) }
          );
          if (res.ok) {
            interRegularFont = await res.arrayBuffer();
          }
        }
        if (!interBoldFont) {
          const res = await fetch(
            'https://cdn.jsdelivr.net/fontsource/fonts/inter@latest/latin-700-normal.woff',
            { signal: AbortSignal.timeout(8000) }
          );
          if (res.ok) {
            interBoldFont = await res.arrayBuffer();
          }
        }
      } catch (error) {
        console.warn('Failed to load Inter fonts for slide, falling back to system sans-serif:', error);
      } finally {
        interLoadPromise = null;
      }
    })();
  }
  await interLoadPromise;
}

async function ensurePlayfairFontLoaded(): Promise<void> {
  if (playfairBoldFont) return;
  if (!playfairLoadPromise) {
    playfairLoadPromise = (async () => {
      try {
        const res = await fetch(
          'https://cdn.jsdelivr.net/fontsource/fonts/playfair-display@latest/latin-700-normal.woff',
          { signal: AbortSignal.timeout(8000) }
        );
        if (res.ok) {
          playfairBoldFont = await res.arrayBuffer();
        }
      } catch (error) {
        console.warn('Failed to load Playfair font for slide, falling back to serif:', error);
      } finally {
        playfairLoadPromise = null;
      }
    })();
  }
  await playfairLoadPromise;
}

async function ensureJetbrainsMonoLoaded(): Promise<void> {
  if (jetbrainsMonoBoldFont) return;
  if (!monoLoadPromise) {
    monoLoadPromise = (async () => {
      try {
        const res = await fetch(
          'https://cdn.jsdelivr.net/fontsource/fonts/jetbrains-mono@latest/latin-700-normal.woff',
          { signal: AbortSignal.timeout(8000) }
        );
        if (res.ok) {
          jetbrainsMonoBoldFont = await res.arrayBuffer();
        }
      } catch (error) {
        console.warn('Failed to load JetBrains Mono font for slide, falling back:', error);
      } finally {
        monoLoadPromise = null;
      }
    })();
  }
  await monoLoadPromise;
}

/**
 * Loads and caches Inter, optional serif heading, and JetBrains Mono fonts for Satori image rendering,
 * deduplicating concurrent requests when rendering multi-slide carousels in parallel.
 */
async function loadFonts(
  needSerif = false
): Promise<Array<{ name: string; data: ArrayBuffer; weight: 400 | 700; style: 'normal' }>> {
  const fonts: Array<{ name: string; data: ArrayBuffer; weight: 400 | 700; style: 'normal' }> = [];
  await Promise.all([ensureInterFontsLoaded(), ensureJetbrainsMonoLoaded()]);

  if (interRegularFont && interBoldFont) {
    fonts.push(
      { name: 'Inter', data: interRegularFont, weight: 400, style: 'normal' },
      { name: 'Inter', data: interBoldFont, weight: 700, style: 'normal' }
    );
  }

  if (jetbrainsMonoBoldFont) {
    fonts.push({
      name: 'JetBrains Mono',
      data: jetbrainsMonoBoldFont,
      weight: 700,
      style: 'normal',
    });
  }

  if (needSerif) {
    await ensurePlayfairFontLoaded();
    if (playfairBoldFont) {
      fonts.push({ name: 'Georgia', data: playfairBoldFont, weight: 700, style: 'normal' });
    }
  }

  return fonts;
}

function clampTextLength(text: string, maxChars: number): string {
  const cleaned = String(text || '');
  if (cleaned.length <= maxChars) return cleaned;
  return `${cleaned.slice(0, maxChars - 1).trimEnd()}…`;
}

/**
 * Builds the URL for the code-rendered PNG slide card.
 */
export function buildSlideOgImageUrl(data: SlideCardData): string {
  const resolvedDirection = data.direction ? parseCreativeDirection(data.direction) : null;
  const handle = (data.handle || resolvedDirection?.handle || '@regardless.ai').slice(0, 60);

  const params = new URLSearchParams({
    headline: clampTextLength(data.headline || 'Slide Headline', MAX_HEADLINE_CHARS),
    take: clampTextLength(data.take || '', MAX_TAKE_CHARS),
    slideNumber: String(data.slideNumber || 1),
    totalSlides: String(data.totalSlides || 1),
    handle,
  });

  if (data.aspectRatio && data.aspectRatio !== '4:5' && VALID_ASPECT_RATIOS.has(data.aspectRatio)) {
    params.set('aspectRatio', data.aspectRatio);
  }

  if (data.layout && VALID_LAYOUTS.has(data.layout)) {
    params.set('layout', data.layout);
  }
  if (data.kicker) {
    params.set('kicker', data.kicker.slice(0, 48));
  }
  if (data.metricValue) {
    params.set('metricValue', data.metricValue.slice(0, 20));
  }
  if (data.metricLabel) {
    params.set('metricLabel', data.metricLabel.slice(0, 64));
  }
  if (data.bentoItems && data.bentoItems.length > 0) {
    params.set('bentoItems', JSON.stringify(data.bentoItems.slice(0, 4)));
  }

  if (resolvedDirection) {
    params.set('theme', resolvedDirection.theme);
    params.set('bg', resolvedDirection.palette.background);
    params.set('surface', resolvedDirection.palette.surface);
    params.set('fg', resolvedDirection.palette.primaryText);
    params.set('muted', resolvedDirection.palette.secondaryText);
    params.set('accent', resolvedDirection.palette.accent);
    params.set('fontStyle', resolvedDirection.typography.style);
    params.set('headingFont', resolvedDirection.typography.headingFont);
    if (resolvedDirection.mood) params.set('mood', resolvedDirection.mood);
    if (resolvedDirection.motif) params.set('motif', resolvedDirection.motif);
    if (resolvedDirection.brandInspiration) {
      params.set('brand', resolvedDirection.brandInspiration.slice(0, 60));
    }
    if (resolvedDirection.gradientStops?.length) {
      params.set('stops', resolvedDirection.gradientStops.join(','));
    }
  }

  return `/api/og/slide?${params.toString()}`;
}

/**
 * Parses query parameters from a slide OG image URL.
 */
export function parseSlideOgImageUrl(urlStr: string): SlideCardData | null {
  try {
    if (!urlStr.includes('/api/og/slide')) {
      return null;
    }
    const dummyBase = 'http://localhost';
    const parsedUrl = new URL(urlStr, dummyBase);
    const searchParams = parsedUrl.searchParams;

    const theme = searchParams.get('theme');
    const bg = searchParams.get('bg');
    const surface = searchParams.get('surface');
    const fg = searchParams.get('fg');
    const muted = searchParams.get('muted');
    const accent = searchParams.get('accent');
    const fontStyle = searchParams.get('fontStyle');
    const headingFont = searchParams.get('headingFont');
    const handle = searchParams.get('handle') || '@regardless.ai';

    const mood = searchParams.get('mood');
    const motif = searchParams.get('motif');
    const brand = searchParams.get('brand');
    const stopsRaw = searchParams.get('stops');
    const gradientStops = stopsRaw
      ? stopsRaw.split(',').map((s) => s.trim()).filter(Boolean)
      : undefined;

    const hasDirectionParams = Boolean(
      theme || bg || surface || fg || muted || accent || fontStyle || headingFont || mood || motif || brand || gradientStops
    );

    const direction = hasDirectionParams
      ? parseCreativeDirection({
          theme: theme || undefined,
          palette: {
            background: bg || undefined,
            surface: surface || undefined,
            primaryText: fg || undefined,
            secondaryText: muted || undefined,
            accent: accent || undefined,
          },
          typography: {
            headingFont: headingFont || undefined,
            bodyFont: 'Inter',
            style: fontStyle || undefined,
          },
          mood: mood || undefined,
          motif: motif || undefined,
          brandInspiration: brand || undefined,
          gradientStops,
          handle,
        })
      : undefined;

    const rawRatio = searchParams.get('aspectRatio') as SlideAspectRatio | null;
    const aspectRatio = rawRatio && VALID_ASPECT_RATIOS.has(rawRatio) ? rawRatio : undefined;

    const rawLayout = searchParams.get('layout') as SlideLayoutArchetype | null;
    const layout = rawLayout && VALID_LAYOUTS.has(rawLayout) ? rawLayout : undefined;
    const kicker = searchParams.get('kicker') || undefined;
    const metricValue = searchParams.get('metricValue') || undefined;
    const metricLabel = searchParams.get('metricLabel') || undefined;
    let bentoItems: SlideBentoItem[] | undefined;
    const rawBento = searchParams.get('bentoItems');
    if (rawBento) {
      try {
        const parsedBento = JSON.parse(rawBento);
        if (Array.isArray(parsedBento)) {
          bentoItems = parsedBento
            .filter((item) => item && typeof item.label === 'string' && typeof item.value === 'string')
            .slice(0, 4);
        }
      } catch {
        bentoItems = undefined;
      }
    }

    return {
      headline: clampTextLength(searchParams.get('headline') || 'Slide Headline', MAX_HEADLINE_CHARS),
      take: clampTextLength(searchParams.get('take') || '', MAX_TAKE_CHARS),
      slideNumber: parseInt(searchParams.get('slideNumber') || '1', 10) || 1,
      totalSlides: parseInt(searchParams.get('totalSlides') || '1', 10) || 1,
      handle: handle.slice(0, 60),
      ...(aspectRatio ? { aspectRatio } : {}),
      ...(direction ? { direction } : {}),
      ...(layout ? { layout } : {}),
      ...(kicker ? { kicker } : {}),
      ...(metricValue ? { metricValue } : {}),
      ...(metricLabel ? { metricLabel } : {}),
      ...(bentoItems && bentoItems.length > 0 ? { bentoItems } : {}),
    };
  } catch {
    return null;
  }
}

/**
 * Generates the Satori JSX markup for the slide card using VisualDNA & dynamic layout archetypes.
 */
function createSlideElement(data: SlideCardData): React.ReactElement {
  return createDynamicSlideElement(data);
}

/**
 * Renders the slide card as a Next.js ImageResponse.
 */
export async function renderSlideImageResponse(data: SlideCardData): Promise<ImageResponse> {
  const { width, height } = getSlideDimensionsForAspectRatio(data.aspectRatio || '4:5');
  const direction = data.direction ? parseCreativeDirection(data.direction) : DEFAULT_CREATIVE_DIRECTION;
  const needSerif =
    direction.theme === 'editorial' ||
    direction.typography.style === 'editorial' ||
    direction.typography.headingFont.toLowerCase().includes('georgia');
  const fonts = await loadFonts(needSerif);
  return new ImageResponse(createSlideElement(data), {
    width,
    height,
    fonts: fonts.length > 0 ? fonts : undefined,
    headers: {
      'Cache-Control': 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800',
    },
  });
}

/**
 * Renders the slide card directly into an in-memory PNG Buffer.
 */
export async function renderSlideImageBuffer(data: SlideCardData): Promise<Buffer> {
  const imageResponse = await renderSlideImageResponse(data);
  const arrayBuffer = await imageResponse.arrayBuffer();
  return Buffer.from(arrayBuffer);
}
