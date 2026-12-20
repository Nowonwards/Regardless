import {
  AudioMood,
  CreativeDirection,
  CreativeMood,
  CreativeMotif,
  CreativePalette,
  CreativeTheme,
  CreativeTypography,
  CreativeVisualMode,
  applyUserStyleOverrides,
  parseCreativeDirection,
} from '@/lib/creative-direction';

export type BrandProfileId =
  | 'google_gemini'
  | 'anthropic_claude'
  | 'openai'
  | 'apple'
  | 'nvidia'
  | 'travel_journal'
  | 'finance_desk'
  | 'developer_dark';

export interface BrandDnaProfile {
  id: BrandProfileId;
  label: string;
  brandInspiration: string;
  theme: CreativeTheme;
  visualMode: CreativeVisualMode;
  mood: CreativeMood;
  motif: CreativeMotif;
  audioMood: AudioMood;
  palette: CreativePalette;
  gradientStops: string[];
  typography: CreativeTypography;
  tone: string;
  copyVoice: string;
  lightOverridePalette?: CreativePalette;
}

export const BRAND_DNA_PROFILES: Record<BrandProfileId, BrandDnaProfile> = {
  google_gemini: {
    id: 'google_gemini',
    label: 'Google Gemini',
    brandInspiration: 'Google Gemini',
    theme: 'dark',
    visualMode: 'mixed',
    mood: 'advancement',
    motif: 'spark',
    audioMood: 'keynote_synth',
    palette: {
      background: '#0B1020',
      surface: '#121A33',
      primaryText: '#F4F7FF',
      secondaryText: '#A8B5D1',
      accent: '#4285F4',
    },
    gradientStops: ['#4285F4', '#9B72CB', '#D96570'],
    typography: {
      headingFont: 'Inter',
      bodyFont: 'Inter',
      style: 'bold',
    },
    tone: 'optimistic breakthrough announcement',
    copyVoice:
      'Optimistic, forward-looking, crisp keynote clarity inspired by Google DeepMind launches. Short punchy statements, human-first capability framing, zero cynicism.',
    lightOverridePalette: {
      background: '#F7F9FF',
      surface: '#FFFFFF',
      primaryText: '#111827',
      secondaryText: '#4B5563',
      accent: '#4285F4',
    },
  },
  anthropic_claude: {
    id: 'anthropic_claude',
    label: 'Anthropic Claude',
    brandInspiration: 'Anthropic Claude',
    theme: 'editorial',
    visualMode: 'typography',
    mood: 'editorial',
    motif: 'editorial_rule',
    audioMood: 'editorial_ambient',
    palette: {
      background: '#F5F2EC',
      surface: '#FFFDF9',
      primaryText: '#1F1E1B',
      secondaryText: '#625D55',
      accent: '#D97757',
    },
    gradientStops: ['#D97757', '#C25E3D', '#E8B49A'],
    typography: {
      headingFont: 'Georgia',
      bodyFont: 'Inter',
      style: 'editorial',
    },
    tone: 'calm, research-grounded reflection',
    copyVoice:
      'Measured, intellectually honest, thoughtful editorial prose inspired by Anthropic research memos. Nuanced tradeoffs, calm authority, zero hype.',
  },
  openai: {
    id: 'openai',
    label: 'OpenAI',
    brandInspiration: 'OpenAI',
    theme: 'minimal',
    visualMode: 'typography',
    mood: 'luxury_minimal',
    motif: 'grid',
    audioMood: 'keynote_synth',
    palette: {
      background: '#FFFFFF',
      surface: '#F4F4F5',
      primaryText: '#0D0D0D',
      secondaryText: '#52525B',
      accent: '#10A37F',
    },
    gradientStops: ['#10A37F', '#0EA5E9', '#18181B'],
    typography: {
      headingFont: 'Inter',
      bodyFont: 'Inter',
      style: 'clean',
    },
    tone: 'crisp, frontier research minimalism',
    copyVoice:
      'Minimal, direct, research-first product clarity inspired by OpenAI release notes. State what changed, show the benchmark, keep prose uncluttered.',
  },
  apple: {
    id: 'apple',
    label: 'Apple',
    brandInspiration: 'Apple Keynote',
    theme: 'cinematic',
    visualMode: 'photography',
    mood: 'bold_launch',
    motif: 'hardware_glow',
    audioMood: 'keynote_synth',
    palette: {
      background: '#050507',
      surface: '#141418',
      primaryText: '#F5F5F7',
      secondaryText: '#A1A1A6',
      accent: '#2997FF',
    },
    gradientStops: ['#2997FF', '#6E6E73', '#BF5AF2'],
    typography: {
      headingFont: 'Inter',
      bodyFont: 'Inter',
      style: 'bold',
    },
    tone: 'precision craft and keynote theater',
    copyVoice:
      'Confident, sparse, sculptural keynote sentences inspired by Apple launches. Lead with one unmistakable benefit, let numbers breathe, zero fluff.',
    lightOverridePalette: {
      background: '#F5F5F7',
      surface: '#FFFFFF',
      primaryText: '#1D1D1F',
      secondaryText: '#6E6E73',
      accent: '#0071E3',
    },
  },
  nvidia: {
    id: 'nvidia',
    label: 'NVIDIA',
    brandInspiration: 'NVIDIA',
    theme: 'dark',
    visualMode: 'technical_diagram',
    mood: 'technical',
    motif: 'grid',
    audioMood: 'tech_pulse',
    palette: {
      background: '#090D08',
      surface: '#121A10',
      primaryText: '#F2F7F0',
      secondaryText: '#9DB098',
      accent: '#76B900',
    },
    gradientStops: ['#76B900', '#3E8E41', '#A3E635'],
    typography: {
      headingFont: 'Inter',
      bodyFont: 'Inter',
      style: 'technical',
    },
    tone: 'high-throughput hardware engineering',
    copyVoice:
      'Energetic, concrete, systems-level engineering authority inspired by NVIDIA keynotes. Emphasize throughput, latency, memory bandwidth, and scale.',
  },
  travel_journal: {
    id: 'travel_journal',
    label: 'Travel Journal',
    brandInspiration: 'Editorial Travel Magazine',
    theme: 'editorial',
    visualMode: 'photography',
    mood: 'calm_story',
    motif: 'mesh_aura',
    audioMood: 'warm_lofi',
    palette: {
      background: '#FBF6EE',
      surface: '#FFFFFF',
      primaryText: '#231F1A',
      secondaryText: '#6B6054',
      accent: '#D97706',
    },
    gradientStops: ['#F59E0B', '#EA580C', '#0F766E'],
    typography: {
      headingFont: 'Georgia',
      bodyFont: 'Inter',
      style: 'editorial',
    },
    tone: 'warm, sensory place-based storytelling',
    copyVoice:
      'Warm, evocative, practical field-note storytelling inspired by independent travel journals. Sensory details paired with crisp itinerary specifics.',
  },
  finance_desk: {
    id: 'finance_desk',
    label: 'Finance Desk',
    brandInspiration: 'Modern Financial Briefing',
    theme: 'light',
    visualMode: 'mixed',
    mood: 'editorial',
    motif: 'editorial_rule',
    audioMood: 'editorial_ambient',
    palette: {
      background: '#F7F8FA',
      surface: '#FFFFFF',
      primaryText: '#0F172A',
      secondaryText: '#475569',
      accent: '#0F766E',
    },
    gradientStops: ['#0F766E', '#0284C7', '#1E293B'],
    typography: {
      headingFont: 'Georgia',
      bodyFont: 'Inter',
      style: 'editorial',
    },
    tone: 'clear, disciplined capital insight',
    copyVoice:
      'Sharp, data-literate, calm briefing voice inspired by modern financial desks. Focus on incentives, unit economics, and actionable takeaways.',
  },
  developer_dark: {
    id: 'developer_dark',
    label: 'Developer Engineering',
    brandInspiration: 'Developer Engineering',
    theme: 'dark',
    visualMode: 'technical_diagram',
    mood: 'technical',
    motif: 'terminal_dots',
    audioMood: 'tech_pulse',
    palette: {
      background: '#0C1118',
      surface: '#131A24',
      primaryText: '#F1F5F9',
      secondaryText: '#94A3B8',
      accent: '#38BDF8',
    },
    gradientStops: ['#38BDF8', '#6366F1', '#14B8A6'],
    typography: {
      headingFont: 'Inter',
      bodyFont: 'Inter',
      style: 'technical',
    },
    tone: 'direct, pragmatic engineering breakdown',
    copyVoice:
      'Direct, evidence-backed engineering voice. Lead with the tradeoff or benchmark, explain the mechanism clearly, skip fluff and hype.',
  },
};

const BRAND_MATCHERS: Array<{ id: BrandProfileId; pattern: RegExp }> = [
  { id: 'google_gemini', pattern: /\b(gemini|google\s+ai|deepmind|gemma|veo|notebooklm|google)\b/i },
  { id: 'anthropic_claude', pattern: /\b(anthropic|claude|sonnet|opus|haiku|constitutional\s+ai)\b/i },
  { id: 'openai', pattern: /\b(openai|chatgpt|gpt-\d|gpt\s+\d|sora|codex|o[134]-?(?:mini|pro)?)\b/i },
  { id: 'apple', pattern: /\b(apple|iphone|macbook|ipad|vision\s+pro|ios\s+\d|macos|wwdc|m[345]\s+(?:pro|max|ultra))\b/i },
  { id: 'nvidia', pattern: /\b(nvidia|cuda|blackwell|rubin|h100|h200|gb200|rtx|tensor\s+core|geforce)\b/i },
  { id: 'travel_journal', pattern: /\b(travel|kyoto|tokyo|japan|itinerary|flight|hotel|bali|paris|europe|trip|solo\s+travel|backpack)\b/i },
  { id: 'finance_desk', pattern: /\b(finance|investing|stocks?|etf|portfolio|compound|savings|budget|dividend|mortgage|tax|earnings|fintech)\b/i },
  { id: 'developer_dark', pattern: /\b(sqlite|postgres|redis|rust|typescript|node\.?js|docker|kubernetes|api|backend|frontend|compiler|latency|database|code|cli|sdk|git)\b/i },
];

/**
 * Detects the best matching Brand/Mood DNA profile from freeform prompt or title text.
 */
export function detectBrandProfileId(text?: string | null): BrandProfileId | null {
  if (!text || typeof text !== 'string') return null;
  const trimmed = text.trim();
  if (!trimmed) return null;

  for (const matcher of BRAND_MATCHERS) {
    if (matcher.pattern.test(trimmed)) {
      return matcher.id;
    }
  }
  return null;
}

/**
 * Lists quick preset descriptors for the UI CreativeDirectionPanel.
 */
export function getBrandPresetChoices(): Array<{
  id: BrandProfileId;
  label: string;
  accent: string;
  gradientStops: string[];
}> {
  const orderedIds: BrandProfileId[] = [
    'google_gemini',
    'anthropic_claude',
    'apple',
    'openai',
    'travel_journal',
    'developer_dark',
  ];
  return orderedIds.map((id) => {
    const profile = BRAND_DNA_PROFILES[id];
    return {
      id,
      label: profile.label,
      accent: profile.palette.accent,
      gradientStops: profile.gradientStops,
    };
  });
}

/**
 * Builds a complete CreativeDirection from a specific BrandProfileId preset.
 */
export function createDirectionFromBrandProfile(
  profileId: BrandProfileId,
  base?: Partial<CreativeDirection>
): CreativeDirection {
  const profile = BRAND_DNA_PROFILES[profileId];
  return parseCreativeDirection({
    theme: profile.theme,
    visualMode: profile.visualMode,
    palette: { ...profile.palette },
    typography: { ...profile.typography },
    tone: profile.tone,
    handle: base?.handle || '@regardless.ai',
    ...(base?.brandLabel ? { brandLabel: base.brandLabel } : {}),
    brandInspiration: profile.brandInspiration,
    mood: profile.mood,
    gradientStops: [...profile.gradientStops],
    motif: profile.motif,
    copyVoice: profile.copyVoice,
    audioMood: profile.audioMood,
  });
}

/**
 * Infers brand & mood art direction from topic text while respecting explicit user overrides
 * and model-supplied VisualDNA fields. When a user overrides a dark brand (e.g. Google Gemini)
 * to light mode, background/surface/text shift light while brand gradient stops and motif stay intact.
 */
export function inferBrandAndMoodDirection(
  topicText?: string | null,
  base?: Partial<CreativeDirection>,
  explicitOverrides?: string | null
): CreativeDirection {
  const detectedId = detectBrandProfileId(topicText);
  const profile = detectedId ? BRAND_DNA_PROFILES[detectedId] : null;
  const overrideText = (explicitOverrides ?? base?.userOverrides)?.trim();

  const mergedBase: Record<string, unknown> = {
    theme: base?.theme || profile?.theme || 'dark',
    visualMode: base?.visualMode || profile?.visualMode || 'typography',
    palette: {
      ...(profile?.palette || {}),
      ...(base?.palette || {}),
    },
    typography: {
      ...(profile?.typography || {}),
      ...(base?.typography || {}),
    },
    tone: base?.tone || profile?.tone || 'clear and informative',
    handle: base?.handle || '@regardless.ai',
    ...(base?.brandLabel ? { brandLabel: base.brandLabel } : {}),
    ...(base?.brandInspiration || profile?.brandInspiration
      ? { brandInspiration: base?.brandInspiration || profile?.brandInspiration }
      : {}),
    ...(base?.mood || profile?.mood ? { mood: base?.mood || profile?.mood } : {}),
    ...(base?.gradientStops?.length
      ? { gradientStops: base.gradientStops }
      : profile?.gradientStops
        ? { gradientStops: profile.gradientStops }
        : {}),
    ...(base?.motif || profile?.motif ? { motif: base?.motif || profile?.motif } : {}),
    ...(base?.copyVoice || profile?.copyVoice
      ? { copyVoice: base?.copyVoice || profile?.copyVoice }
      : {}),
    ...(base?.audioMood || profile?.audioMood
      ? { audioMood: base?.audioMood || profile?.audioMood }
      : {}),
  };

  let resolved = parseCreativeDirection(mergedBase, overrideText);

  if (overrideText) {
    const wantsLight = /\blight\b|\bwhite\s+background\b|\bdaylight\b|\bclean\s+white\b/i.test(
      overrideText
    );
    resolved = applyUserStyleOverrides(resolved, overrideText);

    // Keep brand signature gradientStops & motif intact even when shifting to light mode
    if (profile) {
      if (wantsLight && profile.lightOverridePalette) {
        const hasExplicitBg = /(?:background|bg)\s*[:=]?\s*#[0-9a-fA-F]{3,6}/i.test(overrideText);
        const hasExplicitAccent = /accent\s*[:=]?\s*#[0-9a-fA-F]{3,6}/i.test(overrideText);
        resolved = {
          ...resolved,
          theme: 'light',
          palette: {
            ...profile.lightOverridePalette,
            ...(hasExplicitBg ? { background: resolved.palette.background } : {}),
            ...(hasExplicitAccent ? { accent: resolved.palette.accent } : {}),
          },
          brandInspiration: resolved.brandInspiration || profile.brandInspiration,
          gradientStops: resolved.gradientStops || [...profile.gradientStops],
          motif: resolved.motif || profile.motif,
          mood: resolved.mood || profile.mood,
          audioMood: resolved.audioMood || profile.audioMood,
          copyVoice: resolved.copyVoice || profile.copyVoice,
        };
      } else {
        resolved = {
          ...resolved,
          brandInspiration: resolved.brandInspiration || profile.brandInspiration,
          gradientStops: resolved.gradientStops || [...profile.gradientStops],
          motif: resolved.motif || profile.motif,
          mood: resolved.mood || profile.mood,
          audioMood: resolved.audioMood || profile.audioMood,
          copyVoice: resolved.copyVoice || profile.copyVoice,
        };
      }
    }
  }

  return resolved;
}
