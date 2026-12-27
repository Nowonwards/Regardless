import type { Platform, PostFormat } from '@/types';
import type { SlideAspectRatio } from '@/lib/creative-direction';

export interface PlatformSpec {
  id: Platform;
  name: string;
  tagline: string;
  shortFormatsSummary: string;
  allowedFormats: PostFormat[];
  defaultFormat: PostFormat;
  aspectRatio: SlideAspectRatio;
  maxTitleChars?: number;
  maxCaptionChars: number;
  maxAltTextChars?: number;
  maxHashtags: number;
  recommendedHashtags: string;
  copyLabel: string;
  visualLabel: string;
  formatLabels: Record<PostFormat, string>;
  hookHint?: string;
  promptGuidance: string;
}

export const PLATFORM_SPECS: Record<Platform, PlatformSpec> = {
  INSTAGRAM: {
    id: 'INSTAGRAM',
    name: 'Instagram',
    tagline: 'Carousels (4:5), single visuals, and 9:16 Reels',
    shortFormatsSummary: 'Carousels, Images, Reels',
    allowedFormats: ['carousel', 'single-image', 'video'],
    defaultFormat: 'carousel',
    aspectRatio: '4:5',
    maxCaptionChars: 2200,
    maxHashtags: 15,
    recommendedHashtags: '5-8',
    copyLabel: 'Caption',
    visualLabel: 'Slides',
    formatLabels: {
      carousel: 'Carousel',
      'single-image': 'Image',
      video: 'Reel',
      text: 'Image',
      pin: 'Image',
    },
    promptGuidance:
      'Visual-first Instagram content: punchy slide-1 scroll-stopper, concise swipeable slide copy, engaging caption with a clear save/comment CTA, and 5-8 relevant hashtags.',
  },
  LINKEDIN: {
    id: 'LINKEDIN',
    name: 'LinkedIn',
    tagline: 'Text posts, 16:9 visuals, and document carousels',
    shortFormatsSummary: 'Text, 16:9 Image, Carousel',
    allowedFormats: ['text', 'single-image', 'carousel'],
    defaultFormat: 'text',
    aspectRatio: '16:9',
    maxCaptionChars: 3000,
    maxHashtags: 5,
    recommendedHashtags: '3-5',
    copyLabel: 'Post Copy',
    visualLabel: 'Visual Attachment',
    formatLabels: {
      text: 'Text Post',
      'single-image': 'Image (16:9)',
      carousel: 'Carousel',
      video: 'Text Post',
      pin: 'Image (16:9)',
    },
    hookHint: 'First ~210 characters show before "See more" — lead with your sharpest insight.',
    promptGuidance:
      'Professional, insight-driven LinkedIn writing: strong 2-line opening hook before the ~210-character fold, scannable short paragraphs with line breaks, grounded analysis/tradeoffs, a discussion question CTA, and strictly 3-5 hashtags. Never propose Instagram-style Reels.',
  },
  PINTEREST: {
    id: 'PINTEREST',
    name: 'Pinterest',
    tagline: 'Vertical 2:3 Pins with SEO titles and descriptions',
    shortFormatsSummary: '2:3 Vertical Pins',
    allowedFormats: ['pin'],
    defaultFormat: 'pin',
    aspectRatio: '2:3',
    maxTitleChars: 100,
    maxCaptionChars: 800,
    maxAltTextChars: 500,
    maxHashtags: 5,
    recommendedHashtags: '3-5 SEO tags',
    copyLabel: 'Pin Description',
    visualLabel: 'Pin Graphic (2:3)',
    formatLabels: {
      pin: 'Pin (2:3)',
      'single-image': 'Pin (2:3)',
      carousel: 'Pin (2:3)',
      text: 'Pin (2:3)',
      video: 'Pin (2:3)',
    },
    hookHint: 'Searchable SEO title (max 100 chars) + keyword-rich description (max 800 chars).',
    promptGuidance:
      'Evergreen, search-friendly Pinterest Pin: concise SEO title (<=100 characters), keyword-rich Pin description (<=800 characters), descriptive alt text (<=500 characters), and a single clean vertical 2:3 infographic or visual card. Never propose carousels or reels.',
  },
};

/**
 * Returns the platform specification for a given platform, defaulting to Instagram.
 */
export function getPlatformSpec(platform?: Platform | string | null): PlatformSpec {
  const key = String(platform || 'INSTAGRAM').toUpperCase() as Platform;
  return PLATFORM_SPECS[key] || PLATFORM_SPECS.INSTAGRAM;
}

/**
 * Returns the list of native formats allowed on a platform.
 */
export function getAllowedFormatsForPlatform(platform?: Platform | string | null): PostFormat[] {
  return getPlatformSpec(platform).allowedFormats;
}

/**
 * Checks whether a post format is valid for the given platform.
 */
export function isFormatAllowedForPlatform(
  format: PostFormat | string | undefined | null,
  platform?: Platform | string | null
): boolean {
  if (!format) return false;
  const normalized = String(format).toLowerCase().replace(/_/g, '-') as PostFormat;
  return getPlatformSpec(platform).allowedFormats.includes(normalized);
}

/**
 * Normalizes a raw format string and clamps it to a format natively supported
 * by the target platform (e.g. LinkedIn never gets "video", Pinterest always resolves to "pin").
 */
export function enforcePlatformFormat(
  formatStr?: string | null,
  platform?: Platform | string | null
): PostFormat {
  const spec = getPlatformSpec(platform);
  if (spec.id === 'PINTEREST') {
    return 'pin';
  }

  const lower = String(formatStr || '').trim().toLowerCase().replace(/_/g, '-');
  let candidate: PostFormat = spec.defaultFormat;

  if (!lower) {
    return spec.defaultFormat;
  } else if (lower.includes('reel') || lower.includes('video') || lower.includes('short')) {
    candidate = 'video';
  } else if (lower.includes('pin')) {
    candidate = 'pin';
  } else if (lower === 'text' || lower.includes('text-only') || lower.includes('text post')) {
    candidate = 'text';
  } else if (lower.includes('single') || lower === 'image') {
    candidate = 'single-image';
  } else if (lower.includes('carousel') || lower.includes('slide') || lower.includes('deck')) {
    candidate = 'carousel';
  }

  if (spec.allowedFormats.includes(candidate)) {
    return candidate;
  }

  if (spec.id === 'LINKEDIN') {
    if (candidate === 'video' || candidate === 'pin') {
      return candidate === 'pin' ? 'single-image' : 'text';
    }
    return spec.defaultFormat;
  }

  if (spec.id === 'INSTAGRAM') {
    if (candidate === 'text' || candidate === 'pin') {
      return 'single-image';
    }
    return spec.defaultFormat;
  }

  return spec.defaultFormat;
}
