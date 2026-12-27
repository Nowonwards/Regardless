'use client';

import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import {
  Sparkles,
  Instagram as InstagramIcon,
  Linkedin as LinkedinIcon,
  Loader2,
  Minus,
  Plus,
  Check,
  AlertTriangle,
  ArrowRight,
  ExternalLink,
  X,
} from 'lucide-react';
import { Platform, IdeaContent, PostFormat, GroundingSource } from '@/types';
import { PLATFORM_SPECS, getPlatformSpec, enforcePlatformFormat } from '@/lib/platform-specs';
import { parseCreativeDirection } from '@/lib/creative-direction';
import { cn } from '@/lib/utils';
import { useToast } from '@/hooks/use-toast';

interface AiErrorState {
  title: string;
  message: string;
  actionUrl: string;
  actionLabel: string;
}

interface NewsIdeationFormProps {
  sessionId: string;
  platforms: Platform[];
  connectedPlatforms?: Platform[];
  isLoadingPlatforms?: boolean;
  dateRange?: { start: Date; end: Date };
  onIdeasGenerated?: (ideas: IdeaContent[]) => void;
  onSessionUpdate?: (title: string) => void;
}

const PLATFORM_CONFIG: {
  id: Platform;
  name: string;
  desc: string;
  icon: React.ReactNode;
}[] = [
  {
    id: 'INSTAGRAM',
    name: 'Instagram',
    desc: 'Carousels and posts',
    icon: <InstagramIcon className="h-5 w-5" />,
  },
  {
    id: 'LINKEDIN',
    name: 'LinkedIn',
    desc: 'Articles and image posts',
    icon: <LinkedinIcon className="h-5 w-5" />,
  },
  {
    id: 'PINTEREST',
    name: 'Pinterest',
    desc: 'Idea pins and visual cards',
    icon: <span className="font-mono font-bold text-sm">P</span>,
  },
];

const FOCUS_CHIPS = [
  { value: 'all', label: 'All tech news' },
  { value: 'ai-models', label: 'AI and ML' },
  { value: 'dev-tools', label: 'Dev tools' },
  { value: 'cloud-devops', label: 'Cloud and DevOps' },
  { value: 'startups-deals', label: 'Startups and funding' },
  { value: 'fintech', label: 'Fintech' },
];

export function NewsIdeationForm({
  sessionId,
  platforms: initialPlatforms,
  connectedPlatforms,
  isLoadingPlatforms = false,
  dateRange,
  onIdeasGenerated,
  onSessionUpdate,
}: NewsIdeationFormProps) {
  const effectiveConnected =
    connectedPlatforms !== undefined ? connectedPlatforms : initialPlatforms;

  const [selectedPlatforms, setSelectedPlatforms] = useState<Platform[]>(() => {
    if (effectiveConnected.length > 0) {
      return [effectiveConnected[0]];
    }
    return ['INSTAGRAM'];
  });
  const [preferredFormat, setPreferredFormat] = useState<PostFormat | 'auto'>('auto');

  useEffect(() => {
    if (connectedPlatforms) {
      if (connectedPlatforms.length > 0) {
        setSelectedPlatforms((prev) => {
          const active = prev[0];
          return active && connectedPlatforms.includes(active) ? [active] : [connectedPlatforms[0]];
        });
      } else if (!isLoadingPlatforms) {
        setSelectedPlatforms([]);
      }
    }
  }, [connectedPlatforms, isLoadingPlatforms]);

  const activePlatform: Platform = selectedPlatforms[0] || 'INSTAGRAM';
  const activeSpec = getPlatformSpec(activePlatform);

  const [focus, setFocus] = useState<string>('all');
  const [ideaCount, setIdeaCount] = useState<number>(4);
  const [customKeyword, setCustomKeyword] = useState<string>('');
  const [styleInstructions, setStyleInstructions] = useState<string>('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [aiError, setAiError] = useState<AiErrorState | null>(null);
  const [hasConnectedAiProvider, setHasConnectedAiProvider] = useState<boolean>(true);
  const [aiProviderChecked, setAiProviderChecked] = useState<boolean>(false);
  const { toast } = useToast();
  const bannerRef = useRef<HTMLDivElement>(null);
  const sidebarErrorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let isMounted = true;
    const checkAiProviders = async () => {
      try {
        const res = await fetch('/api/settings/ai');
        if (res.ok) {
          const data = await res.json();
          const config = data?.config;
          const hasProvider = Boolean(
            config?.gemini?.connected ||
              config?.ollama?.connected ||
              config?.composio?.connected
          );
          if (isMounted) {
            setHasConnectedAiProvider(hasProvider);
            setAiProviderChecked(true);
            if (!hasProvider) {
              setAiError({
                title: 'No AI Provider Connected',
                message:
                  'Please visit Settings > AI Providers to connect your Google Gemini, Ollama Cloud, or Composio API key so post ideas can be generated.',
                actionUrl: '/settings?tab=ai',
                actionLabel: 'Connect AI Provider',
              });
            }
          }
        }
      } catch (err) {
        console.warn('Failed to verify AI provider connection status:', err);
      }
    };
    checkAiProviders();
    return () => {
      isMounted = false;
    };
  }, []);

  const togglePlatform = (platform: Platform) => {
    const isConnected = effectiveConnected.includes(platform);
    if (!isConnected) return;
    setSelectedPlatforms([platform]);
    setPreferredFormat('auto');
  };

  const handleIncrement = () => {
    setIdeaCount((prev) => Math.min(6, prev + 1));
  };

  const handleDecrement = () => {
    setIdeaCount((prev) => Math.max(3, prev - 1));
  };

  const extractIdeasFromResponse = (
    content: string,
    sources?: GroundingSource[],
    searchQuery?: string,
    sourcePrompt?: string
  ): IdeaContent[] => {
    if (!content) return [];
    const parsedIdeas: IdeaContent[] = [];
    const seenTitles = new Set<string>();

    const jsonBlockRegex = /```(?:json)?\s*([\s\S]*?)\s*```/g;
    let match;
    while ((match = jsonBlockRegex.exec(content)) !== null) {
      try {
        const potentialJson = match[1].trim();
        if (potentialJson.startsWith('[') || potentialJson.startsWith('{')) {
          const parsed = JSON.parse(potentialJson);
          const list = Array.isArray(parsed) ? parsed : [parsed];
          for (const item of list) {
            if (item && (item.title || item.name)) {
              const title = String(item.title || item.name || 'Untitled Idea').trim();
              const normalized = title.toLowerCase();
              if (seenTitles.has(normalized)) continue;
              seenTitles.add(normalized);

              const validPlatform: Platform = activePlatform;

              const trimmedStyle = styleInstructions.trim() || undefined;
              const creativeDirection =
                item.creativeDirection || trimmedStyle
                  ? parseCreativeDirection(item.creativeDirection, trimmedStyle)
                  : undefined;

              const resolvedFormat =
                preferredFormat !== 'auto'
                  ? enforcePlatformFormat(preferredFormat, validPlatform)
                  : enforcePlatformFormat(item.suggestedFormat, validPlatform);

              parsedIdeas.push({
                id: item.id || `idea-${crypto.randomUUID().slice(0, 8)}`,
                title,
                description: item.description || item.concept || item.hook || '',
                platform: validPlatform,
                hook: item.hook || item.description || title,
                angle: item.angle || '',
                keyPoints: Array.isArray(item.keyPoints) ? item.keyPoints : [],
                suggestedFormat: resolvedFormat,
                hashtags: Array.isArray(item.hashtags) ? item.hashtags : ['#insights'],
                cta: item.cta,
                targetAudience: item.targetAudience ? String(item.targetAudience) : undefined,
                creativeDirection,
                ...(Array.isArray(sources) && sources.length > 0 ? { sources } : {}),
                ...(searchQuery ? { searchQuery } : {}),
                ...(sourcePrompt ? { sourcePrompt } : {}),
              });
            }
          }
        }
      } catch {
        // Continue
      }
    }

    return parsedIdeas;
  };

  const handleGenerate = async () => {
    if (selectedPlatforms.length === 0 || isGenerating) return;

    const showError = (err: AiErrorState) => {
      setAiError(err);
      toast({
        variant: 'destructive',
        title: err.title,
        description: err.message,
      });
      setTimeout(() => {
        if (sidebarErrorRef.current) {
          sidebarErrorRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        } else if (bannerRef.current) {
          bannerRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }, 50);
    };

    if (aiProviderChecked && !hasConnectedAiProvider) {
      showError({
        title: 'No AI Provider Connected',
        message:
          'Please visit Settings > AI Providers to connect your Ollama Cloud or Composio API key before generating ideas.',
        actionUrl: '/settings?tab=ai',
        actionLabel: 'Connect AI Provider',
      });
      return;
    }

    setIsGenerating(true);
    setAiError(null);

    const focusChip = FOCUS_CHIPS.find((f) => f.value === focus);
    const focusLabel = focusChip ? focusChip.label : 'All Tech News';
    const styleNote = styleInstructions.trim()
      ? ` Style: ${styleInstructions.trim()}`
      : '';
    const formatNote =
      preferredFormat !== 'auto'
        ? ` Preferred format: ${preferredFormat}.`
        : '';
    const messagePrompt = customKeyword.trim()
      ? `Generate ${ideaCount} ${activeSpec.name} post ideas focusing on "${customKeyword.trim()}" for ${activePlatform}.${formatNote}${styleNote}`
      : `Generate ${ideaCount} tech news ${activeSpec.name} post ideas for ${activePlatform} covering ${focusLabel}.${formatNote}${styleNote}`;

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: messagePrompt,
          sessionId,
          platforms: selectedPlatforms,
          dateRange,
          searchNews: true,
          styleOverrides: styleInstructions.trim() || undefined,
        }),
      });

      if (!response.ok) {
        let errTitle = 'Generation Request Failed';
        let errMsg = `Server returned HTTP ${response.status}`;
        let actionUrl = '/settings?tab=ai';
        let actionLabel = 'Check AI Settings';

        try {
          const errData = await response.json();
          if (errData.error || errData.message) {
            errMsg = errData.message || errData.error;
          }
          if (errData.code === 'NO_AI_PROVIDER') {
            errTitle = 'AI Provider Required';
            actionLabel = 'Connect AI Provider';
          } else if (response.status === 401) {
            errTitle = 'Authentication Required';
          }
          if (errData.actionUrl) actionUrl = errData.actionUrl;
          if (errData.actionLabel) actionLabel = errData.actionLabel;
        } catch {
          // Response body was not JSON
        }

        showError({
          title: errTitle,
          message: errMsg,
          actionUrl,
          actionLabel,
        });
        return;
      }

      const reader = response.body?.getReader();
      const decoder = new TextDecoder();
      let fullContent = '';
      let streamError: AiErrorState | null = null;
      let capturedSources: GroundingSource[] = [];
      let capturedQuery = '';
      let buffer = '';

      if (reader) {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() || '';

          for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line || !line.startsWith('data:')) continue;
            const jsonStr = line.replace(/^data:\s*/, '');

            try {
              const data = JSON.parse(jsonStr);
              if (data.type === 'error' || data.error) {
                const isAuth =
                  data.code === 'PROVIDER_AUTH_ERROR' ||
                  data.code === 'NO_AI_PROVIDER' ||
                  (data.message || data.error || '').toLowerCase().includes('401') ||
                  (data.message || data.error || '').toLowerCase().includes('api key');

                streamError = {
                  title: isAuth ? 'AI Provider Connection Required' : 'Generation Failed',
                  message:
                    data.message ||
                    data.error ||
                    'An error occurred while generating ideas. Please check your AI provider.',
                  actionUrl: data.actionUrl || '/settings?tab=ai',
                  actionLabel:
                    data.actionLabel ||
                    (isAuth ? 'Connect AI Provider' : 'Check AI Settings'),
                };
              } else if (data.type === 'search_result') {
                capturedSources = Array.isArray(data.sources) ? data.sources : [];
                capturedQuery = data.query || '';
              } else if (data.chunk || data.type === 'chunk') {
                fullContent += data.chunk || '';
              }
            } catch {
              // Ignore boundary parse errors
            }
          }
        }
      }

      if (streamError) {
        showError(streamError);
        return;
      }

      const extractedIdeas = extractIdeasFromResponse(
        fullContent,
        capturedSources,
        capturedQuery,
        messagePrompt
      );

      if (extractedIdeas.length > 0) {
        setAiError(null);
        if (onIdeasGenerated) {
          onIdeasGenerated(extractedIdeas);
        }
        if (onSessionUpdate) {
          onSessionUpdate(`Tech Ideation: ${customKeyword || focusLabel}`);
        }
      } else {
        const isMissingOrAuth =
          fullContent.includes('No AI provider') ||
          fullContent.includes('401') ||
          fullContent.toLowerCase().includes('invalid api key');

        showError({
          title: isMissingOrAuth ? 'AI Provider Setup Required' : 'No Ideas Generated',
          message:
            fullContent.trim() ||
            'The AI provider returned an unexpected response format without post ideas. Please verify your AI provider keys in Settings.',
          actionUrl: '/settings?tab=ai',
          actionLabel: 'Go to Settings > AI Providers',
        });
      }
    } catch (error) {
      console.error('Ideation generation failed:', error);
      const errMsg = error instanceof Error ? error.message : 'Network error';
      showError({
        title: 'Generation Failed',
        message: `Failed to communicate with the ideation service (${errMsg}). Please check your AI provider configuration.`,
        actionUrl: '/settings?tab=ai',
        actionLabel: 'Manage AI Providers',
      });
    } finally {
      setIsGenerating(false);
    }
  };

  const selectedPlatformNames = selectedPlatforms
    .map((p) => PLATFORM_CONFIG.find((c) => c.id === p)?.name || p)
    .join(', ');

  const currentFocusLabel = FOCUS_CHIPS.find((f) => f.value === focus)?.label || 'All tech news';

  return (
    <div className="w-full space-y-6 pb-12">
      {/* Prominent Full-Width AI Alert Banner */}
      {aiError && (
        <div
          ref={bannerRef}
          role="alert"
          className="w-full border-2 border-destructive bg-destructive/10 p-4 text-foreground shadow-[4px_4px_0_0_var(--destructive)] transition-all animate-in fade-in duration-150"
        >
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-none border-2 border-destructive bg-destructive text-destructive-foreground flex items-center justify-center shrink-0 mt-0.5">
              <AlertTriangle className="h-5 w-5 stroke-[2.5]" />
            </div>
            <div className="flex-1 min-w-0 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-sans font-bold text-sm text-destructive uppercase tracking-wide">
                  {aiError.title}
                </h3>
                <button
                  type="button"
                  onClick={() => setAiError(null)}
                  aria-label="Dismiss error"
                  className="text-muted-foreground hover:text-foreground p-0.5"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <p className="font-sans text-xs text-foreground/90 leading-relaxed font-medium">
                {aiError.message}
              </p>
              <div className="pt-2 flex items-center gap-3">
                <Link
                  href={aiError.actionUrl}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 border-2 border-destructive bg-destructive text-destructive-foreground text-xs font-mono font-bold hover:opacity-90 transition-opacity shadow-[2px_2px_0_0_var(--border)]"
                >
                  <span>{aiError.actionLabel}</span>
                  <ArrowRight className="h-3.5 w-3.5 stroke-[2.5]" />
                </Link>
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="flex flex-col min-[1080px]:flex-row items-start gap-8 w-full">
        {/* Form on the Left (Flexible) */}
        <div className="flex-1 w-full space-y-8 min-w-0">
          {/* Section 1: Platforms */}
        <section className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="font-sans font-bold text-lg text-foreground">Target Platform</h2>
              <p className="text-muted-foreground text-sm mt-0.5">
                Choose one platform so formats, copy length, and visuals match it natively.
              </p>
            </div>
            {aiProviderChecked && !hasConnectedAiProvider && (
              <Link
                href="/settings?tab=ai"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 border border-destructive bg-destructive/10 text-destructive font-mono text-xs font-bold hover:bg-destructive/20 shrink-0 self-start sm:self-auto"
              >
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                <span>AI Provider Not Connected</span>
              </Link>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            {PLATFORM_CONFIG.map((platform) => {
              const isConnected = effectiveConnected.includes(platform.id);
              const isSelected = selectedPlatforms.includes(platform.id);

              if (!isConnected) {
                return (
                  <div
                    key={platform.id}
                    className="border-2 border-border bg-card p-4 flex flex-col justify-between min-h-[120px] opacity-60 cursor-not-allowed select-none"
                  >
                    <div>
                      <div className="w-[30px] h-[30px] border-2 border-border bg-muted flex items-center justify-center mb-2 text-foreground">
                        {platform.icon}
                      </div>
                      <h3 className="font-sans font-bold text-sm text-foreground">
                        {platform.name}
                      </h3>
                      <p className="text-xs text-muted-foreground mt-0.5 leading-snug">
                        {platform.desc}
                      </p>
                    </div>
                    <Link
                      href="/settings"
                      className="font-mono text-[11px] text-muted-foreground mt-3 hover:underline"
                    >
                      Connect in Settings
                    </Link>
                  </div>
                );
              }

              return (
                <button
                  key={platform.id}
                  type="button"
                  onClick={() => togglePlatform(platform.id)}
                  className={cn(
                    'relative border-2 text-left p-4 flex flex-col justify-between min-h-[120px] transition-all bg-card cursor-pointer select-none',
                    isSelected
                      ? 'border-primary shadow-[5px_5px_0_0_var(--primary)] -translate-x-[2px] -translate-y-[2px]'
                      : 'border-border hover:shadow-[3px_3px_0_0_var(--border)]'
                  )}
                >
                  {/* Selected check square */}
                  {isSelected && (
                    <div
                      className="absolute top-2 right-2 w-[22px] h-[22px] bg-primary text-primary-foreground flex items-center justify-center select-none"
                      aria-hidden="true"
                    >
                      <Check className="h-3.5 w-3.5 stroke-[3]" />
                    </div>
                  )}

                  <div>
                    <div className="w-[30px] h-[30px] border-2 border-border bg-background flex items-center justify-center mb-2 text-foreground">
                      {platform.icon}
                    </div>
                    <h3 className="font-sans font-bold text-sm text-foreground">
                      {platform.name}
                    </h3>
                    <p className="text-xs text-muted-foreground mt-0.5 leading-snug">
                      {platform.desc}
                    </p>
                  </div>

                  <span className="font-mono text-[11px] font-bold text-emerald-600 dark:text-emerald-400 mt-3">
                    Connected
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Section 2: Native Post Format */}
        {activeSpec.allowedFormats.length > 1 && (
          <section className="space-y-3">
            <div>
              <h2 className="font-sans font-bold text-lg text-foreground">Format</h2>
              <p className="text-muted-foreground text-sm mt-0.5">
                Available formats tailored for {activeSpec.name}.
              </p>
            </div>
            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={() => setPreferredFormat('auto')}
                className={cn(
                  'border-2 border-border px-3.5 py-1.5 font-mono text-[13px] font-medium transition-none select-none',
                  preferredFormat === 'auto'
                    ? 'bg-foreground text-background'
                    : 'bg-card text-foreground hover:bg-muted'
                )}
              >
                Auto
              </button>
              {activeSpec.allowedFormats.map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => setPreferredFormat(fmt)}
                  className={cn(
                    'border-2 border-border px-3.5 py-1.5 font-mono text-[13px] font-medium transition-none select-none',
                    preferredFormat === fmt
                      ? 'bg-foreground text-background'
                      : 'bg-card text-foreground hover:bg-muted'
                  )}
                >
                  {activeSpec.formatLabels[fmt]}
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Section 3: Industry Focus */}
        <section className="space-y-3">
          <div>
            <h2 className="font-sans font-bold text-lg text-foreground">Industry focus</h2>
            <p className="text-muted-foreground text-sm mt-0.5">
              Limits which headlines the live search looks at.
            </p>
          </div>

          <div className="flex flex-wrap gap-2.5">
            {FOCUS_CHIPS.map((chip) => {
              const isSelected = focus === chip.value;
              return (
                <button
                  key={chip.value}
                  type="button"
                  onClick={() => setFocus(chip.value)}
                  className={cn(
                    'border-2 border-border px-3.5 py-1.5 font-mono text-[13px] font-medium transition-none select-none',
                    isSelected
                      ? 'bg-foreground text-background'
                      : 'bg-card text-foreground hover:bg-muted'
                  )}
                >
                  {chip.label}
                </button>
              );
            })}
          </div>
        </section>

        {/* Section 3: Number of ideas Stepper */}
        <section className="space-y-3">
          <div>
            <h2 className="font-sans font-bold text-lg text-foreground">Number of ideas</h2>
            <p className="text-muted-foreground text-sm mt-0.5">
              Four is the best balance of variety and review time.
            </p>
          </div>

          <div className="inline-flex items-center">
            <button
              type="button"
              onClick={handleDecrement}
              disabled={ideaCount <= 3}
              className="w-10 h-10 border-2 border-border bg-card flex items-center justify-center text-foreground hover:bg-muted active:bg-muted disabled:opacity-40 disabled:cursor-not-allowed select-none"
              aria-label="Decrease idea count"
            >
              <Minus className="h-4 w-4" />
            </button>

            <div className="w-[56px] h-10 border-y-2 border-border bg-card flex items-center justify-center font-mono font-bold text-base text-foreground select-none">
              {ideaCount}
            </div>

            <button
              type="button"
              onClick={handleIncrement}
              disabled={ideaCount >= 6}
              className="w-10 h-10 border-2 border-border bg-card flex items-center justify-center text-foreground hover:bg-muted active:bg-muted disabled:opacity-40 disabled:cursor-not-allowed select-none"
              aria-label="Increase idea count"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>
        </section>

        {/* Section 4: Topic or keyword */}
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <h2 className="font-sans font-bold text-lg text-foreground">Topic or keyword</h2>
            <span className="font-mono text-[11px] text-muted-foreground uppercase border border-border px-1.5 py-0.5">
              Optional
            </span>
          </div>
          <p className="text-muted-foreground text-sm">
            Leave blank to use the top tech headlines.
          </p>

          <input
            type="text"
            value={customKeyword}
            onChange={(e) => setCustomKeyword(e.target.value)}
            placeholder="e.g. Redis caching, personal finance habits, travel photography"
            className="w-full h-11 px-3 border-2 border-border bg-card font-sans text-sm text-foreground placeholder:text-muted-foreground outline-none focus:border-accent"
          />
        </section>

        {/* Section 5: Style Instructions (Optional) */}
        <section className="space-y-2">
          <div className="flex items-center gap-2">
            <h2 className="font-sans font-bold text-lg text-foreground">Style instructions</h2>
            <span className="font-mono text-[11px] text-muted-foreground uppercase border border-border px-1.5 py-0.5">
              Optional
            </span>
          </div>
          <p className="text-muted-foreground text-sm">
            Specify theme, palette, or visual feel (overrides AI styling defaults).
          </p>
          <input
            type="text"
            value={styleInstructions}
            onChange={(e) => setStyleInstructions(e.target.value)}
            placeholder="e.g. warm editorial light theme, serif headings, accent #C84B31"
            className="w-full h-11 px-3 border-2 border-border bg-card font-sans text-sm text-foreground placeholder:text-muted-foreground outline-none focus:border-accent"
          />
        </section>

        {/* Platform Spec Summary Row */}
        <div className="border-2 border-dashed border-border p-3.5 bg-card flex flex-col sm:flex-row sm:items-center justify-between gap-2 select-none">
          <div className="flex items-center gap-2.5 min-w-0">
            <Sparkles className="h-4 w-4 text-foreground shrink-0" aria-hidden="true" />
            <span className="font-sans text-sm text-foreground">
              {PLATFORM_SPECS[activePlatform].name}: {PLATFORM_SPECS[activePlatform].tagline} · Max {PLATFORM_SPECS[activePlatform].maxCaptionChars} chars · {PLATFORM_SPECS[activePlatform].recommendedHashtags} hashtags
            </span>
          </div>

          <span className="border border-border px-2 py-0.5 font-mono text-[11px] font-bold uppercase text-muted-foreground bg-muted shrink-0 w-fit">
            {PLATFORM_SPECS[activePlatform].aspectRatio}
          </span>
        </div>
      </div>

      {/* Right Summary Panel (Sticky, 340px) */}
      <div className="w-full min-[1080px]:w-[340px] shrink-0 min-[1080px]:sticky min-[1080px]:top-[20px]">
        <div className="border-2 border-border bg-card p-[18px] flex flex-col gap-4 shadow-[4px_4px_0_0_var(--border)]">
          <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            This run
          </span>

          <dl className="space-y-3">
            <div>
              <dt className="font-mono text-[11px] text-muted-foreground uppercase tracking-wider">
                Publishing to
              </dt>
              <dd className="font-sans font-bold text-sm text-foreground mt-0.5">
                {selectedPlatformNames || 'None selected'}
              </dd>
            </div>

            <div>
              <dt className="font-mono text-[11px] text-muted-foreground uppercase tracking-wider">
                Focus
              </dt>
              <dd className="font-sans font-bold text-sm text-foreground mt-0.5">
                {currentFocusLabel}
              </dd>
            </div>

            <div>
              <dt className="font-mono text-[11px] text-muted-foreground uppercase tracking-wider">
                Ideas
              </dt>
              <dd className="font-sans font-bold text-sm text-foreground mt-0.5">
                {ideaCount} post ideas
              </dd>
            </div>

            <div>
              <dt className="font-mono text-[11px] text-muted-foreground uppercase tracking-wider">
                Keyword
              </dt>
              <dd className="font-sans font-bold text-sm text-foreground mt-0.5">
                {customKeyword.trim() ? customKeyword.trim() : 'Top headlines'}
              </dd>
            </div>

            <div>
              <dt className="font-mono text-[11px] text-muted-foreground uppercase tracking-wider">
                AI Provider
              </dt>
              <dd className="font-sans font-bold text-sm mt-0.5">
                {hasConnectedAiProvider ? (
                  <span className="text-emerald-600 dark:text-emerald-400 font-mono text-xs">
                    Connected
                  </span>
                ) : (
                  <Link
                    href="/settings?tab=ai"
                    className="text-destructive hover:underline flex items-center gap-1 font-mono text-xs"
                  >
                    <AlertTriangle className="h-3 w-3 shrink-0" />
                    <span>Not connected • Setup</span>
                  </Link>
                )}
              </dd>
            </div>
          </dl>

          <div className="border-t-2 border-border pt-4 space-y-4">
            <p className="text-xs text-muted-foreground leading-relaxed">
              Each idea comes with a hook, an angle, key points and the news sources behind it.
            </p>

            {aiError && (
              <div
                ref={sidebarErrorRef}
                className="border-2 border-destructive bg-destructive/10 p-4 space-y-3 shadow-[4px_4px_0_0_var(--destructive)] animate-in fade-in"
              >
                <div className="flex items-center justify-between gap-1 text-destructive font-mono text-xs font-bold uppercase tracking-wider">
                  <div className="flex items-center gap-1.5">
                    <AlertTriangle className="h-4 w-4 shrink-0 text-destructive" />
                    <span>{aiError.title}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAiError(null)}
                    aria-label="Dismiss error"
                    className="text-muted-foreground hover:text-foreground"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
                <p className="text-xs text-foreground/90 leading-relaxed font-medium">
                  {aiError.message}
                </p>
                <Link
                  href={aiError.actionUrl}
                  className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 border-2 border-destructive bg-destructive text-destructive-foreground text-xs font-mono font-bold hover:opacity-90 transition-opacity shadow-[2px_2px_0_0_var(--border)]"
                >
                  <span>{aiError.actionLabel}</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            )}

            <button
              type="button"
              onClick={handleGenerate}
              disabled={selectedPlatforms.length === 0 || isGenerating}
              className={cn(
                'w-full py-3 px-4 font-sans font-bold text-sm border-2 border-border transition-transform flex items-center justify-center gap-2',
                selectedPlatforms.length > 0 && !isGenerating
                  ? aiError
                    ? 'bg-destructive text-destructive-foreground border-destructive shadow-[4px_4px_0_0_var(--border)] hover:opacity-90 active:translate-x-[1px] active:translate-y-[1px]'
                    : 'bg-primary text-primary-foreground shadow-[4px_4px_0_0_var(--border)] hover:translate-x-[1px] hover:translate-y-[1px] active:translate-x-[2px] active:translate-y-[2px]'
                  : 'bg-primary text-primary-foreground opacity-40 cursor-not-allowed shadow-none'
              )}
            >
              {isGenerating ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Generating ideas...</span>
                </>
              ) : aiError ? (
                <>
                  <AlertTriangle className="h-4 w-4" />
                  <span>Retry Idea Generation</span>
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  <span>Generate {ideaCount} ideas</span>
                </>
              )}
            </button>

            {aiError && (
              <div className="text-center pt-1">
                <Link
                  href={aiError.actionUrl}
                  className="text-xs font-mono font-bold text-destructive hover:underline inline-flex items-center gap-1"
                >
                  <span>{aiError.actionLabel}</span>
                  <ExternalLink className="h-3 w-3" />
                </Link>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  </div>
  );
}
