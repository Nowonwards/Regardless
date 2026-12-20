import { z } from 'zod';

export const CREATIVE_THEMES = ['dark', 'light', 'editorial', 'cinematic', 'minimal'] as const;
export type CreativeTheme = (typeof CREATIVE_THEMES)[number];

export const CREATIVE_VISUAL_MODES = [
  'typography',
  'ai_illustration',
  'photography',
  'technical_diagram',
  'mixed',
] as const;
export type CreativeVisualMode = (typeof CREATIVE_VISUAL_MODES)[number];

export const TYPOGRAPHY_STYLES = ['editorial', 'technical', 'bold', 'clean'] as const;
export type TypographyStyle = (typeof TYPOGRAPHY_STYLES)[number];

export const CREATIVE_MOODS = [
  'advancement',
  'editorial',
  'bold_launch',
  'calm_story',
  'technical',
  'luxury_minimal',
] as const;
export type CreativeMood = (typeof CREATIVE_MOODS)[number];

export const CREATIVE_MOTIFS = [
  'spark',
  'grid',
  'mesh_aura',
  'editorial_rule',
  'hardware_glow',
  'terminal_dots',
  'none',
] as const;
export type CreativeMotif = (typeof CREATIVE_MOTIFS)[number];

export const AUDIO_MOODS = [
  'keynote_synth',
  'editorial_ambient',
  'tech_pulse',
  'warm_lofi',
] as const;
export type AudioMood = (typeof AUDIO_MOODS)[number];

export const SLIDE_LAYOUTS = [
  'keynote_hero',
  'bento_grid',
  'metric_spotlight',
  'editorial_quote',
  'split_visual',
  'full_bleed_overlay',
  'classic',
] as const;
export type SlideLayoutArchetype = (typeof SLIDE_LAYOUTS)[number];

const HEX_COLOR_REGEX = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

export const CreativePaletteSchema = z.object({
  background: z.string().regex(HEX_COLOR_REGEX),
  surface: z.string().regex(HEX_COLOR_REGEX),
  primaryText: z.string().regex(HEX_COLOR_REGEX),
  secondaryText: z.string().regex(HEX_COLOR_REGEX),
  accent: z.string().regex(HEX_COLOR_REGEX),
});
export type CreativePalette = z.infer<typeof CreativePaletteSchema>;

export const CreativeTypographySchema = z.object({
  headingFont: z.string().min(1),
  bodyFont: z.string().min(1),
  style: z.enum(TYPOGRAPHY_STYLES),
});
export type CreativeTypography = z.infer<typeof CreativeTypographySchema>;

export const CreativeDirectionSchema = z.object({
  theme: z.enum(CREATIVE_THEMES),
  visualMode: z.enum(CREATIVE_VISUAL_MODES),
  palette: CreativePaletteSchema,
  typography: CreativeTypographySchema,
  tone: z.string().min(1),
  userOverrides: z.string().optional(),
  handle: z.string().optional(),
  brandLabel: z.string().optional(),
  brandInspiration: z.string().optional(),
  mood: z.enum(CREATIVE_MOODS).optional(),
  gradientStops: z.array(z.string().regex(HEX_COLOR_REGEX)).min(2).max(4).optional(),
  motif: z.enum(CREATIVE_MOTIFS).optional(),
  copyVoice: z.string().optional(),
  audioMood: z.enum(AUDIO_MOODS).optional(),
});
export type CreativeDirection = z.infer<typeof CreativeDirectionSchema>;

export const THEME_PRESETS: Record<CreativeTheme, Omit<CreativeDirection, 'userOverrides'>> = {
  dark: {
    theme: 'dark',
    visualMode: 'typography',
    palette: {
      background: '#12141C',
      surface: '#1B1E2B',
      primaryText: '#F5F4FA',
      secondaryText: '#9C98AE',
      accent: '#8B7FE8',
    },
    typography: {
      headingFont: 'Inter',
      bodyFont: 'Inter',
      style: 'technical',
    },
    tone: 'clear and informative',
    handle: '@regardless.ai',
  },
  light: {
    theme: 'light',
    visualMode: 'mixed',
    palette: {
      background: '#FAF9F6',
      surface: '#FFFFFF',
      primaryText: '#14151A',
      secondaryText: '#555A68',
      accent: '#2563EB',
    },
    typography: {
      headingFont: 'Inter',
      bodyFont: 'Inter',
      style: 'clean',
    },
    tone: 'crisp and approachable',
    handle: '@regardless.ai',
  },
  editorial: {
    theme: 'editorial',
    visualMode: 'typography',
    palette: {
      background: '#F4F1EA',
      surface: '#FFFDF8',
      primaryText: '#1A1817',
      secondaryText: '#5E574E',
      accent: '#C84B31',
    },
    typography: {
      headingFont: 'Georgia',
      bodyFont: 'Inter',
      style: 'editorial',
    },
    tone: 'thoughtful editorial analysis',
    handle: '@regardless.ai',
  },
  cinematic: {
    theme: 'cinematic',
    visualMode: 'photography',
    palette: {
      background: '#0B0F17',
      surface: '#131A26',
      primaryText: '#F8FAFC',
      secondaryText: '#94A3B8',
      accent: '#F59E0B',
    },
    typography: {
      headingFont: 'Inter',
      bodyFont: 'Inter',
      style: 'bold',
    },
    tone: 'vivid storytelling',
    handle: '@regardless.ai',
  },
  minimal: {
    theme: 'minimal',
    visualMode: 'typography',
    palette: {
      background: '#FFFFFF',
      surface: '#F4F4F5',
      primaryText: '#09090B',
      secondaryText: '#52525B',
      accent: '#18181B',
    },
    typography: {
      headingFont: 'Inter',
      bodyFont: 'Inter',
      style: 'clean',
    },
    tone: 'direct and understated',
    handle: '@regardless.ai',
  },
};

export const DEFAULT_CREATIVE_DIRECTION: CreativeDirection = {
  ...THEME_PRESETS.dark,
  palette: { ...THEME_PRESETS.dark.palette },
  typography: { ...THEME_PRESETS.dark.typography },
};

function isValidHex(val: unknown): val is string {
  return typeof val === 'string' && HEX_COLOR_REGEX.test(val.trim());
}

/**
 * Returns true only when the user explicitly asked for a video, reel, short,
 * or animation in their prompt.
 */
export function userRequestedVideoOrReel(text?: string | null): boolean {
  if (!text || typeof text !== 'string') return false;
  const trimmed = text.trim();
  if (!trimmed) return false;
  return /\b(reels?|videos?|shorts?|tiktoks?|motion\s+clips?|animations?|video\s+scripts?)\b/i.test(
    trimmed
  );
}

/**
 * Extracts explicit styling instructions from a user's prompt if present.
 */
export function extractStyleOverridesFromPrompt(text?: string | null): string | undefined {
  if (!text || typeof text !== 'string') return undefined;
  const trimmed = text.trim();
  if (!trimmed) return undefined;

  // Match explicit labeled directives first (e.g. "style: ..." or "theme: ...")
  const labeledMatch = trimmed.match(
    /(?:^|[.;\n])\s*(?:style|styling|theme|aesthetic|visual\s*style|palette|design)\s*[:\-]\s*([^\n]+)/i
  );
  if (labeledMatch?.[1]) {
    return labeledMatch[1].trim();
  }

  // Otherwise check for clear style keywords / hex colors in the prompt
  const styleIndicators = [
    /\b(light\s+mode|light\s+theme|white\s+background|dark\s+mode|dark\s+theme)\b/i,
    /\b(editorial|minimalist|minimal|cinematic|warm|pastel|serif|typography[\s-]only|text[\s-]only|photography|photo[\s-]driven|illustration|diagram)\b/i,
    /#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b/,
  ];

  const matchedClauses: string[] = [];
  const clauses = trimmed.split(/(?<=[.!?\n])\s+|;\s*/);
  for (const clause of clauses) {
    if (styleIndicators.some((re) => re.test(clause))) {
      matchedClauses.push(clause.trim());
    }
  }

  if (matchedClauses.length > 0) {
    return matchedClauses.join(' ').slice(0, 300);
  }

  return undefined;
}

/**
 * Applies explicit user styling instructions over model-chosen creative direction.
 * User overrides always win over model choices.
 */
export function applyUserStyleOverrides(
  base: CreativeDirection,
  userOverrides?: string | null
): CreativeDirection {
  const overrideText = (userOverrides ?? base.userOverrides)?.trim();
  if (!overrideText) {
    return base;
  }

  const lower = overrideText.toLowerCase();
  let nextTheme: CreativeTheme = base.theme;
  let themeExplicitlyChanged = false;

  // Theme precedence (check specific names so e.g. "light minimal" resolves cleanly)
  if (/\beditorial\b|\bmagazine\b|\bwarm\b/.test(lower)) {
    nextTheme = 'editorial';
    themeExplicitlyChanged = true;
  } else if (/\bcinematic\b|\bmoody\b/.test(lower)) {
    nextTheme = 'cinematic';
    themeExplicitlyChanged = true;
  } else if (/\bminimal(?:ist)?\b/.test(lower)) {
    nextTheme = 'minimal';
    themeExplicitlyChanged = true;
  } else if (/\blight\b|\bwhite\s+background\b|\bdaylight\b|\bclean\s+white\b/.test(lower)) {
    nextTheme = 'light';
    themeExplicitlyChanged = true;
  } else if (/\bdark\b|\bobsidian\b|\bnight\b/.test(lower)) {
    nextTheme = 'dark';
    themeExplicitlyChanged = true;
  }

  // If user requested "light minimal", use light background/surface with minimal clean styling
  const wantsLightAndMinimal =
    /\blight\b/.test(lower) && /\bminimal(?:ist)?\b/.test(lower);

  const presetForOverride = wantsLightAndMinimal
    ? THEME_PRESETS.light
    : THEME_PRESETS[nextTheme];

  const nextPalette: CreativePalette = themeExplicitlyChanged
    ? { ...presetForOverride.palette }
    : { ...base.palette };

  const nextTypography: CreativeTypography = themeExplicitlyChanged
    ? { ...presetForOverride.typography }
    : { ...base.typography };

  // Typography cues
  if (/\bserif\b|\bgeorgia\b|\bplayfair\b/.test(lower)) {
    nextTypography.headingFont = 'Georgia';
    nextTypography.style = 'editorial';
  } else if (/\bsans\b|\bmodern\b|\bclean\b/.test(lower)) {
    nextTypography.headingFont = 'Inter';
  }

  // Visual mode cues
  let nextVisualMode: CreativeVisualMode = base.visualMode;
  if (/\btypography(?:\s+only)?\b|\btext[\s-]only\b|\btext\s+slides\b/.test(lower)) {
    nextVisualMode = 'typography';
  } else if (/\bphoto(?:graphy|realistic)?\b|\bcamera\b|\blifestyle\b/.test(lower)) {
    nextVisualMode = 'photography';
  } else if (/\bdiagram\b|\barchitecture\b|\btechnical\s+diagram\b|\bflowchart\b/.test(lower)) {
    nextVisualMode = 'technical_diagram';
  } else if (/\billustration\b|\bartwork\b|\bvector\b/.test(lower)) {
    nextVisualMode = 'ai_illustration';
  } else if (/\bmixed\b/.test(lower)) {
    nextVisualMode = 'mixed';
  }

  // Explicit hex colors in userOverrides (e.g. "accent #E11D48" or "background #FAFAFA")
  const hexMatches = Array.from(
    overrideText.matchAll(/(?:(background|bg|surface|text|primary|accent)\s*[:=]?\s*)?(#[0-9a-fA-F]{6}|#[0-9a-fA-F]{3})\b/gi)
  );
  for (const match of hexMatches) {
    const role = (match[1] || '').toLowerCase();
    const hex = match[2].toUpperCase();
    if (role === 'background' || role === 'bg') {
      nextPalette.background = hex;
    } else if (role === 'surface') {
      nextPalette.surface = hex;
    } else if (role === 'text' || role === 'primary') {
      nextPalette.primaryText = hex;
    } else {
      nextPalette.accent = hex;
    }
  }

  return {
    ...base,
    theme: nextTheme,
    visualMode: nextVisualMode,
    palette: nextPalette,
    typography: nextTypography,
    userOverrides: overrideText,
  };
}

/**
 * Safely parses unknown/partial CreativeDirection input using Zod with theme-aware fallbacks.
 * Never throws on malformed model output.
 */
export function parseCreativeDirection(
  raw: unknown,
  explicitUserOverrides?: string | null
): CreativeDirection {
  const input = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;

  const themeCandidate = z.enum(CREATIVE_THEMES).safeParse(input.theme);
  const theme: CreativeTheme = themeCandidate.success ? themeCandidate.data : 'dark';
  const preset = THEME_PRESETS[theme];

  const visualModeCandidate = z.enum(CREATIVE_VISUAL_MODES).safeParse(input.visualMode);
  const visualMode: CreativeVisualMode = visualModeCandidate.success
    ? visualModeCandidate.data
    : preset.visualMode;

  const rawPalette = (input.palette && typeof input.palette === 'object' ? input.palette : {}) as Record<
    string,
    unknown
  >;
  const palette: CreativePalette = {
    background: isValidHex(rawPalette.background) ? rawPalette.background.trim() : preset.palette.background,
    surface: isValidHex(rawPalette.surface) ? rawPalette.surface.trim() : preset.palette.surface,
    primaryText: isValidHex(rawPalette.primaryText) ? rawPalette.primaryText.trim() : preset.palette.primaryText,
    secondaryText: isValidHex(rawPalette.secondaryText)
      ? rawPalette.secondaryText.trim()
      : preset.palette.secondaryText,
    accent: isValidHex(rawPalette.accent) ? rawPalette.accent.trim() : preset.palette.accent,
  };

  const rawTypo = (input.typography && typeof input.typography === 'object' ? input.typography : {}) as Record<
    string,
    unknown
  >;
  const typoStyleCandidate = z.enum(TYPOGRAPHY_STYLES).safeParse(rawTypo.style);
  const typography: CreativeTypography = {
    headingFont:
      typeof rawTypo.headingFont === 'string' && rawTypo.headingFont.trim()
        ? rawTypo.headingFont.trim()
        : preset.typography.headingFont,
    bodyFont:
      typeof rawTypo.bodyFont === 'string' && rawTypo.bodyFont.trim()
        ? rawTypo.bodyFont.trim()
        : preset.typography.bodyFont,
    style: typoStyleCandidate.success ? typoStyleCandidate.data : preset.typography.style,
  };

  const tone =
    typeof input.tone === 'string' && input.tone.trim().length > 0
      ? input.tone.trim()
      : preset.tone;

  const handle =
    typeof input.handle === 'string' && input.handle.trim().length > 0
      ? input.handle.trim()
      : preset.handle;

  const brandLabel =
    typeof input.brandLabel === 'string' && input.brandLabel.trim().length > 0
      ? input.brandLabel.trim()
      : undefined;

  const brandInspiration =
    typeof input.brandInspiration === 'string' && input.brandInspiration.trim().length > 0
      ? input.brandInspiration.trim().slice(0, 80)
      : undefined;

  const moodCandidate = z.enum(CREATIVE_MOODS).safeParse(input.mood);
  const mood: CreativeMood | undefined = moodCandidate.success ? moodCandidate.data : undefined;

  const rawGradientStops = Array.isArray(input.gradientStops)
    ? input.gradientStops
        .filter((s): s is string => isValidHex(s))
        .map((s) => s.trim())
        .slice(0, 4)
    : [];
  const gradientStops = rawGradientStops.length >= 2 ? rawGradientStops : undefined;

  const motifCandidate = z.enum(CREATIVE_MOTIFS).safeParse(input.motif);
  const motif: CreativeMotif | undefined = motifCandidate.success ? motifCandidate.data : undefined;

  const copyVoice =
    typeof input.copyVoice === 'string' && input.copyVoice.trim().length > 0
      ? input.copyVoice.trim().slice(0, 220)
      : undefined;

  const audioMoodCandidate = z.enum(AUDIO_MOODS).safeParse(input.audioMood);
  const audioMood: AudioMood | undefined = audioMoodCandidate.success
    ? audioMoodCandidate.data
    : undefined;

  const rawOverrides =
    typeof input.userOverrides === 'string' && input.userOverrides.trim().length > 0
      ? input.userOverrides.trim()
      : undefined;

  const mergedOverrides =
    (typeof explicitUserOverrides === 'string' && explicitUserOverrides.trim().length > 0
      ? explicitUserOverrides.trim()
      : undefined) || rawOverrides;

  const baseDirection: CreativeDirection = {
    theme,
    visualMode,
    palette,
    typography,
    tone,
    ...(mergedOverrides ? { userOverrides: mergedOverrides } : {}),
    ...(handle ? { handle } : {}),
    ...(brandLabel ? { brandLabel } : {}),
    ...(brandInspiration ? { brandInspiration } : {}),
    ...(mood ? { mood } : {}),
    ...(gradientStops ? { gradientStops } : {}),
    ...(motif ? { motif } : {}),
    ...(copyVoice ? { copyVoice } : {}),
    ...(audioMood ? { audioMood } : {}),
  };

  const validated = CreativeDirectionSchema.safeParse(baseDirection);
  const safeBase = validated.success
    ? validated.data
    : {
        ...DEFAULT_CREATIVE_DIRECTION,
        palette: { ...DEFAULT_CREATIVE_DIRECTION.palette },
        typography: { ...DEFAULT_CREATIVE_DIRECTION.typography },
      };

  return applyUserStyleOverrides(safeBase, mergedOverrides);
}

/**
 * Formats CreativeDirection into concise visual prompt instructions for AI image/video providers.
 */
export function buildCreativeDirectionPromptFragment(direction?: Partial<CreativeDirection>): string {
  const resolved = parseCreativeDirection(direction);
  const parts = [
    `Visual theme: ${resolved.theme}`,
    `Visual mode: ${resolved.visualMode.replace(/_/g, ' ')}`,
    `Color palette: background ${resolved.palette.background}, surface ${resolved.palette.surface}, text ${resolved.palette.primaryText}, accent ${resolved.palette.accent}`,
    `Typography & mood: ${resolved.typography.style} (${resolved.typography.headingFont}), tone: ${resolved.tone}`,
  ];

  if (resolved.brandInspiration) {
    parts.push(`Brand aesthetic inspiration: ${resolved.brandInspiration}`);
  }
  if (resolved.mood) {
    parts.push(`Mood: ${resolved.mood.replace(/_/g, ' ')}`);
  }
  if (resolved.gradientStops && resolved.gradientStops.length >= 2) {
    parts.push(`Signature gradient stops: ${resolved.gradientStops.join(' -> ')}`);
  }
  if (resolved.motif && resolved.motif !== 'none') {
    parts.push(`Motif: ${resolved.motif.replace(/_/g, ' ')}`);
  }
  if (resolved.copyVoice) {
    parts.push(`Copy voice: ${resolved.copyVoice}`);
  }

  if (resolved.userOverrides) {
    parts.push(`User Styling Instructions (HIGHEST PRIORITY): ${resolved.userOverrides}`);
  }

  return parts.join('. ') + '.';
}

/**
 * Builds a topic- and direction-aware prompt for remote AI video generators (Higgsfield / Veo).
 */
export function buildRemoteReelPrompt(
  title: string,
  keyPoints: string[] = [],
  reelData?: {
    scriptOverview?: string;
    scenes?: Array<{
      headline?: string;
      visualCue?: string;
      spokenNarration?: string;
      takeaway?: string;
    }>;
  },
  direction?: Partial<CreativeDirection>
): string {
  const resolved = parseCreativeDirection(direction);
  const scenes = Array.isArray(reelData?.scenes) ? reelData.scenes : [];

  const sceneSummary =
    scenes.length > 0
      ? scenes
          .slice(0, 4)
          .map((s, idx) => {
            const cue = s.visualCue || s.headline || s.takeaway || '';
            return `Scene ${idx + 1}: ${s.headline || ''}${cue && cue !== s.headline ? ` (${cue})` : ''}`.trim();
          })
          .filter(Boolean)
          .join('; ')
      : keyPoints.slice(0, 3).join('; ');

  const overviewPart = reelData?.scriptOverview ? `Narrative: ${reelData.scriptOverview}. ` : '';
  const stylePart = buildCreativeDirectionPromptFragment(resolved);

  return `Vertical 9:16 social media video about "${title}". ${overviewPart}${
    sceneSummary ? `Visual sequence: ${sceneSummary}. ` : ''
  }${stylePart} High resolution, cohesive composition, smooth motion.`;
}

export interface SlideTypographyData {
  factLine: string;
  takeLine: string;
  slideNumber: number;
  totalSlides: number;
  handle?: string;
  imagePrompt?: string;
  creativeDirection?: Partial<CreativeDirection>;
}

export type SlideAspectRatio = '4:5' | '2:3' | '16:9' | '9:16' | '1:1';

/**
 * Returns the target slide aspect ratio matching the publishing platform and post format.
 */
export function getPlatformSlideAspectRatio(
  platform?: string | null,
  format?: string | null
): SlideAspectRatio {
  const normFormat = String(format || '').trim().toLowerCase();
  const normPlatform = String(platform || '').trim().toUpperCase();

  if (normFormat === 'video' || normFormat === 'reel') return '9:16';
  if (normPlatform === 'PINTEREST' || normFormat === 'pin') return '2:3';
  if (normPlatform === 'LINKEDIN' && (normFormat === 'single-image' || normFormat === 'single_image')) {
    return '16:9';
  }
  return '4:5';
}

/**
 * Returns canonical pixel dimensions for Satori/OG slide rendering by aspect ratio.
 */
export function getSlideDimensionsForAspectRatio(
  aspectRatio: SlideAspectRatio = '4:5'
): { width: number; height: number } {
  switch (aspectRatio) {
    case '2:3':
      return { width: 1000, height: 1500 };
    case '16:9':
      return { width: 1600, height: 900 };
    case '9:16':
      return { width: 1080, height: 1920 };
    case '1:1':
      return { width: 1080, height: 1080 };
    case '4:5':
    default:
      return { width: 1080, height: 1350 };
  }
}

/**
 * Builds a direction-aware prompt for AI slide image generation across Gemini providers.
 * Enforces no-text output for photography / illustration modes to avoid garbled artifacts.
 */
export function buildGeminiImagePrompt(data: {
  headline: string;
  theme?: string;
  topic?: string;
  imagePrompt?: string;
  creativeDirection?: Partial<CreativeDirection>;
  aspectRatio?: SlideAspectRatio;
}): string {
  const resolved = parseCreativeDirection(data.creativeDirection);
  const directionFragment = buildCreativeDirectionPromptFragment(resolved);
  const aspectRatio = data.aspectRatio || '4:5';
  const isPureVisual =
    resolved.visualMode === 'photography' || resolved.visualMode === 'ai_illustration';

  const baseVisual = isPureVisual
    ? data.imagePrompt?.trim() ||
      `Clean editorial visual illustrating "${data.headline}"${data.topic ? ` — ${data.topic}` : ''}`
    : data.imagePrompt?.trim()
    ? `${data.imagePrompt.trim()} (Slide headline: "${data.headline}")`
    : `Social media slide visual illustrating "${data.headline}"${data.topic ? ` — ${data.topic}` : ''}`;

  const textRule = isPureVisual
    ? 'Pure visual artwork/photography with NO embedded text, NO words, NO letters, and NO watermarks.'
    : 'Ensure any diagrams, labels, or typography are minimal, crisp, and highly legible.';

  return `${baseVisual}. ${directionFragment} ${textRule} Clean composition suitable for a ${aspectRatio} social media slide, high resolution.`;
}
