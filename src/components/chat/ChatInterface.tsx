'use client';

import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  Sparkles,
  Instagram as InstagramIcon,
  Linkedin as LinkedinIcon,
  Loader2,
  Send,
  Plus,
  ExternalLink,
  Check,
  Search,
  Shuffle,
  Square,
  RefreshCw,
  Layers,
  Image as ImageIcon,
  Film,
  FileText,
  Pin,
} from 'lucide-react';
import { Toggle } from '@/components/ui/toggle-switch';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Platform, IdeaContent, PostFormat } from '@/types';
import { PLATFORM_SPECS, getPlatformSpec, enforcePlatformFormat } from '@/lib/platform-specs';
import {
  extractStyleOverridesFromPrompt,
  parseCreativeDirection,
  userRequestedVideoOrReel,
} from '@/lib/creative-direction';
import { cn } from '@/lib/utils';
import { ChatSessionSummary } from '@/app/(dashboard)/chat/page';
import { selectCuratedSuggestions } from '@/lib/chat/suggestion-pool';
import {
  CachedSuggestion,
  buildSuggestionsCacheKey,
  getCachedSuggestions,
  setCachedSuggestions,
} from '@/lib/chat/suggestions-cache';
import { ThinkingBlock } from './ThinkingBlock';
import { useChatStream, PipelineStep } from './use-chat-stream';

export interface TavilySource {
  title: string;
  url: string;
  content: string;
  publishedDate?: string;
  score?: number;
}

export interface UsedIdeaInfo {
  title: string;
  status: string;
  isPublished: boolean;
  isScheduled: boolean;
  hasDraft: boolean;
  postId?: string;
}

interface ChatMessageItem {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  ideas?: IdeaContent[];
  searchSources?: TavilySource[];
  searchQuery?: string;
  searchAnswer?: string;
  createdAt?: string | Date;
  thinking?: string;
  steps?: PipelineStep[];
  thinkingMs?: number;
  errorMessage?: string;
}

interface ChatInterfaceProps {
  sessionId: string;
  platforms: Platform[];
  connectedPlatforms?: Platform[];
  isLoadingPlatforms?: boolean;
  dateRange?: { start: Date; end: Date };
  sessions?: ChatSessionSummary[];
  onSelectSession?: (id: string) => void;
  onCreateNewChat?: () => void;
  onIdeasGenerated?: (ideas: IdeaContent[]) => void;
  onSessionUpdate?: (title: string, newSessionId?: string) => void;
  injectedIdeas?: IdeaContent[];
  initialPrompt?: string | null;
  initialPlatform?: Platform | null;
}

type SelectableIdeaFormat = PostFormat;

function getFormatOptionsForPlatform(
  platform: Platform
): Array<{ value: PostFormat; label: string }> {
  const spec = getPlatformSpec(platform);
  return spec.allowedFormats.map((fmt) => ({
    value: fmt,
    label: spec.formatLabels[fmt] || fmt,
  }));
}

function normalizeIdeaFormat(fmt?: string | null, platform: Platform = 'INSTAGRAM'): PostFormat {
  return enforcePlatformFormat(fmt, platform);
}

function extractIdeasFromContent(
  text: string,
  defaultPlatform: Platform = 'INSTAGRAM',
  userPromptText?: string,
  sources?: TavilySource[],
  searchQuery?: string
): IdeaContent[] {
  if (!text) return [];
  const ideas: IdeaContent[] = [];
  const seenTitles = new Set<string>();
  const detectedOverride = extractStyleOverridesFromPrompt(userPromptText);
  const enforceNonVideoGuard = Boolean(userPromptText && !userRequestedVideoOrReel(userPromptText));

  const jsonBlockRegex = /```(?:json)?\s*([\s\S]*?)\s*```/g;
  let match;
  while ((match = jsonBlockRegex.exec(text)) !== null) {
    try {
      const potentialJson = match[1].trim();
      if (potentialJson.startsWith('[') || potentialJson.startsWith('{')) {
        const parsed = JSON.parse(potentialJson);
        const list = Array.isArray(parsed) ? parsed : [parsed];
        for (const item of list) {
          if (item && (item.title || item.name)) {
            const title = String(item.title || item.name || 'Untitled Idea').trim();
            const normalizedTitle = title.toLowerCase();
            if (seenTitles.has(normalizedTitle)) continue;
            seenTitles.add(normalizedTitle);

            const creativeDirection =
              item.creativeDirection || detectedOverride
                ? parseCreativeDirection(item.creativeDirection, detectedOverride)
                : undefined;

            const ideaPlatform = (item.platform || defaultPlatform || 'INSTAGRAM').toUpperCase() as Platform;
            const rawFormat = String(item.suggestedFormat || '').trim().toLowerCase();
            let resolvedFormat: PostFormat = normalizeIdeaFormat(rawFormat, ideaPlatform);
            if (enforceNonVideoGuard && resolvedFormat === 'video') {
              resolvedFormat = 'carousel';
            }

            ideas.push({
              id: item.id || `idea-${crypto.randomUUID().slice(0, 8)}`,
              title,
              description: item.description || item.concept || item.hook || '',
              platform: ideaPlatform,
              hook: item.hook || title,
              angle: item.angle || '',
              keyPoints: Array.isArray(item.keyPoints) ? item.keyPoints : [],
              suggestedFormat: resolvedFormat,
              hashtags: Array.isArray(item.hashtags) ? item.hashtags : ['#insights'],
              cta: item.cta,
              targetAudience: item.targetAudience ? String(item.targetAudience) : undefined,
              creativeDirection,
              ...(Array.isArray(sources) && sources.length > 0 ? { sources } : {}),
              ...(searchQuery ? { searchQuery } : {}),
              ...(userPromptText ? { sourcePrompt: userPromptText } : {}),
            });
          }
        }
      }
    } catch {
      // Continue
    }
  }
  return ideas;
}

function cleanAssistantContent(text: string): string {
  if (!text) return '';
  let cleaned = text.replace(/```(?:json)?\s*[\{\[][\s\S]*?[\}\]]\s*```/gi, '');
  cleaned = cleaned.replace(/```(?:json)?\s*[\s\S]*?```/gi, '');
  return cleaned.trim();
}

function getRecencyGroup(dateVal: string | Date | undefined): 'Today' | 'Yesterday' | 'Earlier this week' | 'Earlier' {
  if (!dateVal) return 'Earlier';
  const date = new Date(dateVal);
  if (isNaN(date.getTime())) return 'Earlier';

  const now = new Date();
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const dateMidnight = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

  const diffDays = Math.round((todayMidnight - dateMidnight) / (1000 * 60 * 60 * 24));

  if (diffDays <= 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 7) return 'Earlier this week';
  return 'Earlier';
}

function formatRelativeTime(dateVal: string | Date | undefined): string {
  if (!dateVal) return '';
  const date = new Date(dateVal);
  if (isNaN(date.getTime())) return '';

  const now = Date.now();
  const diffSec = Math.floor((now - date.getTime()) / 1000);

  if (diffSec < 60) return 'just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour}h ago`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  const diffWeek = Math.floor(diffDay / 7);
  if (diffWeek < 4) return `${diffWeek}w ago`;
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function ChatInterface({
  sessionId,
  platforms: initialPlatforms,
  connectedPlatforms,
  isLoadingPlatforms = false,
  dateRange,
  sessions = [],
  onSelectSession,
  onCreateNewChat,
  onIdeasGenerated,
  onSessionUpdate,
  injectedIdeas,
  initialPrompt,
  initialPlatform,
}: ChatInterfaceProps) {
  const router = useRouter();
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const isInitialMount = useRef(true);
  const consumedPromptRef = useRef<string | null>(null);
  const [pendingBatchIdeas, setPendingBatchIdeas] = useState<IdeaContent[] | null>(null);

  const effectiveConnected = connectedPlatforms !== undefined ? connectedPlatforms : initialPlatforms;

  const [selectedPlatforms, setSelectedPlatforms] = useState<Platform[]>(() => {
    if (initialPlatform && (effectiveConnected.length === 0 || effectiveConnected.includes(initialPlatform))) {
      return [initialPlatform];
    }
    if (effectiveConnected.length > 0) return [effectiveConnected[0]];
    return ['INSTAGRAM'];
  });

  useEffect(() => {
    if (connectedPlatforms && connectedPlatforms.length > 0) {
      setSelectedPlatforms((prev) => {
        if (initialPlatform && connectedPlatforms.includes(initialPlatform)) {
          return [initialPlatform];
        }
        const active = prev[0];
        if (active && connectedPlatforms.includes(active)) {
          return [active];
        }
        return [connectedPlatforms[0]];
      });
    }
  }, [connectedPlatforms, initialPlatform]);

  const [searchNews, setSearchNews] = useState(true);
  const [inputMessage, setInputMessage] = useState('');

  useEffect(() => {
    if (!initialPrompt || consumedPromptRef.current === initialPrompt) return;
    consumedPromptRef.current = initialPrompt;
    setInputMessage(initialPrompt);
  }, [initialPrompt]);
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [streamingContent, setStreamingContent] = useState('');
  const [activeSearchSources, setActiveSearchSources] = useState<TavilySource[]>([]);
  const [activeSearchQuery, setActiveSearchQuery] = useState<string>('');

  // Suggestions state (initialized from 30-minute in-memory cache when available)
  const initialPlatformsKey = (
    effectiveConnected.length > 0 ? effectiveConnected : ['INSTAGRAM']
  ).join(',');
  const initialSuggestionsKey = buildSuggestionsCacheKey('client', true, initialPlatformsKey);
  const [suggestions, setSuggestions] = useState<CachedSuggestion[]>(
    () => getCachedSuggestions(initialSuggestionsKey) || []
  );
  const [isLoadingSuggestions, setIsLoadingSuggestions] = useState<boolean>(
    () => !getCachedSuggestions(initialSuggestionsKey)
  );

  // Stream Hook for typed thinking and step events
  const streamHook = useChatStream();
  const lastUserPromptRef = useRef<string>('');
  const activeStreamSessionIdRef = useRef<string | null>(null);
  const isGeneratingRef = useRef<boolean>(false);

  // Selected ideas for drafting
  const [selectedIdeaIds, setSelectedIdeaIds] = useState<Set<string>>(new Set());
  const [ideaFormatOverrides, setIdeaFormatOverrides] = useState<
    Record<string, SelectableIdeaFormat>
  >({});
  const [isDraftingBatch, setIsDraftingBatch] = useState(false);
  const [draftProgress, setDraftProgress] = useState<{
    isDrafting: boolean;
    isDone: boolean;
    steps: PipelineStep[];
    startTime: number | null;
  }>({
    isDrafting: false,
    isDone: false,
    steps: [],
    startTime: null,
  });
  const [usedIdeas, setUsedIdeas] = useState<UsedIdeaInfo[]>([]);

  // Fetch dynamic suggestions from API on mount (with 30-minute in-memory cache + 2.5s fallback)
  const fetchSuggestions = useCallback(
    async (currentExclude: string[] = []) => {
      const cacheKey = buildSuggestionsCacheKey(
        'client',
        searchNews,
        selectedPlatforms.join(',')
      );

      if (currentExclude.length === 0) {
        const cached = getCachedSuggestions(cacheKey);
        if (cached && cached.length === 4) {
          setSuggestions(cached);
          setIsLoadingSuggestions(false);
          return;
        }
      }

      setIsLoadingSuggestions(true);
      let resolved = false;

      // 2.5s timeout: swap in curated pool client-side so screen is never empty
      const timer = setTimeout(() => {
        if (!resolved) {
          resolved = true;
          const fallback = selectCuratedSuggestions(currentExclude);
          setSuggestions(fallback);
          setIsLoadingSuggestions(false);
        }
      }, 2500);

      try {
        const params = new URLSearchParams();
        if (currentExclude.length > 0) {
          params.set('exclude', currentExclude.join(','));
        }
        params.set('news', searchNews ? '1' : '0');
        if (selectedPlatforms.length > 0) {
          params.set('channels', selectedPlatforms.join(','));
        }

        const res = await fetch(`/api/chat/suggestions?${params.toString()}`);
        if (res.ok) {
          const data = await res.json();
          if (!resolved && Array.isArray(data.suggestions) && data.suggestions.length === 4) {
            resolved = true;
            clearTimeout(timer);
            setCachedSuggestions(cacheKey, data.suggestions);
            setSuggestions(data.suggestions);
            setIsLoadingSuggestions(false);
            return;
          }
        }
      } catch (err) {
        console.warn('Failed to fetch suggestions from API:', err);
      }

      if (!resolved) {
        resolved = true;
        clearTimeout(timer);
        const fallback = selectCuratedSuggestions(currentExclude);
        setSuggestions(fallback);
        setIsLoadingSuggestions(false);
      }
    },
    [searchNews, selectedPlatforms]
  );

  useEffect(() => {
    const cacheKey = buildSuggestionsCacheKey(
      'client',
      searchNews,
      selectedPlatforms.join(',')
    );
    const cached = getCachedSuggestions(cacheKey);
    if (cached && cached.length === 4) {
      setSuggestions(cached);
      setIsLoadingSuggestions(false);
      return;
    }

    fetchSuggestions([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // Only on mount

  const handleShuffleSuggestions = () => {
    if (isLoadingSuggestions) return;
    const currentTitles = suggestions.map((s) => s.title);
    fetchSuggestions(currentTitles);
  };

  // Auto-scroll inside messages container only (never scrolling parent containers or window)
  const scrollToBottom = (behavior: ScrollBehavior = 'smooth') => {
    if (messagesContainerRef.current && typeof messagesContainerRef.current.scrollTo === 'function') {
      messagesContainerRef.current.scrollTo({
        top: messagesContainerRef.current.scrollHeight,
        behavior,
      });
    }
  };

  useEffect(() => {
    // Avoid auto-scrolling on initial empty state mount
    if (isInitialMount.current) {
      isInitialMount.current = false;
      if (messages.length > 0) {
        scrollToBottom('auto');
      }
      return;
    }

    if (messages.length > 0 || isGenerating || streamingContent || activeSearchSources.length > 0) {
      const behavior: ScrollBehavior = isGenerating || streamingContent ? 'auto' : 'smooth';
      scrollToBottom(behavior);
    }
  }, [messages, streamingContent, activeSearchSources, isGenerating]);

  // Adjust textarea height dynamically with max limit
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      const newHeight = Math.min(200, Math.max(64, textareaRef.current.scrollHeight));
      textareaRef.current.style.height = `${newHeight}px`;
    }
  }, [inputMessage]);

  // Load session messages from DB
  useEffect(() => {
    if (
      isGeneratingRef.current ||
      (sessionId && sessionId !== 'new' && sessionId === activeStreamSessionIdRef.current)
    ) {
      return;
    }

    activeStreamSessionIdRef.current = null;
    setStreamingContent('');
    setActiveSearchSources([]);
    setActiveSearchQuery('');
    setSelectedIdeaIds(new Set());
    setIdeaFormatOverrides({});

    if (!sessionId || sessionId === 'new') {
      setUsedIdeas([]);
      setMessages([]);
      if (messagesContainerRef.current) {
        messagesContainerRef.current.scrollTop = 0;
      }
      return;
    }

    const fetchSessionHistory = async () => {
      try {
        const res = await fetch(`/api/chat/history?sessionId=${encodeURIComponent(sessionId)}`);
        if (res.ok) {
          const data = await res.json();
          if (data.usedIdeas && Array.isArray(data.usedIdeas)) {
            setUsedIdeas(data.usedIdeas);
          } else {
            setUsedIdeas([]);
          }
          if (data.messages && data.messages.length > 0) {
            let lastUserPrompt = '';
            const mapped: ChatMessageItem[] = data.messages.map((m: any) => {
              if (m.role === 'user' && m.content) {
                lastUserPrompt = m.content;
              }
              const meta = (m.metadata as any) || {};
              const sources: TavilySource[] = Array.isArray(meta.searchSources) ? meta.searchSources : [];
              const parsedIdeas =
                m.role === 'assistant'
                  ? extractIdeasFromContent(
                      m.content,
                      selectedPlatforms[0] || 'INSTAGRAM',
                      lastUserPrompt,
                      sources,
                      meta.searchQuery
                    )
                  : [];
              return {
                id: m.id,
                role: m.role,
                content: m.role === 'assistant' ? cleanAssistantContent(m.content) : m.content,
                ideas: parsedIdeas,
                searchSources: sources,
                searchQuery: meta.searchQuery,
                searchAnswer: meta.searchAnswer,
                errorMessage: meta.error ? String(meta.errorMessage || m.content) : undefined,
                createdAt: m.createdAt,
              };
            });
            const lastUserMsg = [...mapped].reverse().find((m) => m.role === 'user');
            if (lastUserMsg) {
              lastUserPromptRef.current = lastUserMsg.content;
            }
            setMessages(mapped);
            return;
          }
        }
      } catch (err) {
        console.warn('Failed to fetch session history:', err);
      }

      setUsedIdeas([]);
      setMessages([]);
    };

    fetchSessionHistory();
  }, [sessionId]);

  // Listen to injected ideas from news form tab
  useEffect(() => {
    if (injectedIdeas && injectedIdeas.length > 0) {
      const newMsg: ChatMessageItem = {
        id: `ideas-${Date.now()}`,
        role: 'assistant',
        content: 'Here are the tech news post ideas generated for your selected channels:',
        ideas: injectedIdeas,
        createdAt: new Date(),
      };
      setMessages((prev) => [...prev, newMsg]);
      setSelectedIdeaIds(new Set(injectedIdeas.map((i) => i.id)));
    }
  }, [injectedIdeas]);

  const getIdeaUsage = (ideaTitle: string): UsedIdeaInfo | undefined => {
    if (!ideaTitle) return undefined;
    const normalized = ideaTitle.trim().toLowerCase();
    return usedIdeas.find((u) => u.title.trim().toLowerCase() === normalized);
  };

  const togglePlatform = (p: Platform) => {
    setSelectedPlatforms([p]);
  };

  const toggleIdeaSelection = (id: string) => {
    setSelectedIdeaIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleSendMessage = async (
    customPrompt?: string,
    options?: { isRetry?: boolean }
  ) => {
    const textToSend = (customPrompt || inputMessage).trim();
    if (!textToSend || isGenerating) return;

    const isRetry = Boolean(options?.isRetry);
    lastUserPromptRef.current = textToSend;
    if (!isRetry) {
      setInputMessage('');
    }

    isGeneratingRef.current = true;
    if (!isRetry) {
      const userMessage: ChatMessageItem = {
        id: `user-${Date.now()}`,
        role: 'user',
        content: textToSend,
        createdAt: new Date(),
      };
      setMessages((prev) => [...prev, userMessage]);
    }
    setIsGenerating(true);
    setStreamingContent('');
    setActiveSearchSources([]);
    setActiveSearchQuery('');
    streamHook.startStream();

    const abortController = new AbortController();
    streamHook.abortControllerRef.current = abortController;

    let latestSources: TavilySource[] = [];
    let latestQuery = '';
    let latestAnswer = '';
    let fullContent = '';

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: textToSend,
          sessionId,
          platforms: selectedPlatforms,
          dateRange,
          searchNews,
          isRetry,
        }),
        signal: abortController.signal,
      });

      if (!response.ok) {
        let errMessage = `Generation failed (HTTP ${response.status})`;
        try {
          const errData = await response.json();
          if (errData.message || errData.error) {
            errMessage = errData.message || errData.error;
          }
        } catch {
          // Non-JSON response
        }
        throw new Error(errMessage);
      }

      const reader = response.body?.getReader();
      const decoder = new TextDecoder();
      let streamError: string | null = null;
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
            streamHook.processLine(line);

            try {
              const data = JSON.parse(line.slice(5).trim());
              if (data.type === 'session_info') {
                if (data.sessionId) {
                  activeStreamSessionIdRef.current = data.sessionId;
                  if (onSessionUpdate) {
                    onSessionUpdate(data.title || 'Chat', data.sessionId);
                  }
                }
              } else if (data.type === 'search_result') {
                latestSources = data.sources || [];
                latestQuery = data.query || '';
                latestAnswer = data.answer || '';
                setActiveSearchSources(latestSources);
                setActiveSearchQuery(latestQuery);
              } else if (data.type === 'text' || data.type === 'chunk' || data.chunk) {
                fullContent += data.delta || data.chunk || '';
                setStreamingContent(fullContent);
              } else if (data.done || data.type === 'done') {
                if (data.sources && latestSources.length === 0) {
                  latestSources = data.sources;
                }
                if (data.sessionId) {
                  activeStreamSessionIdRef.current = data.sessionId;
                  if (onSessionUpdate) {
                    onSessionUpdate(data.title || 'Chat', data.sessionId);
                  }
                }
              } else if (data.error || data.type === 'error') {
                streamError = data.message || data.error;
              }
            } catch {
              // Ignore boundary parse errors
            }
          }
        }
      }

      if (streamError && !fullContent) {
        throw new Error(streamError);
      }

      streamHook.flushBatchedDeltas();

      const extractedIdeas = extractIdeasFromContent(
        fullContent,
        selectedPlatforms[0] || 'INSTAGRAM',
        lastUserPromptRef.current,
        latestSources,
        latestQuery
      );
      const cleaned = cleanAssistantContent(fullContent);

      const assistantMessage: ChatMessageItem = {
        id: `assistant-${Date.now()}`,
        role: 'assistant',
        content: cleaned,
        ideas: extractedIdeas,
        searchSources: latestSources,
        searchQuery: latestQuery,
        searchAnswer: latestAnswer,
        thinking: streamHook.state.thinking,
        steps: streamHook.state.steps,
        thinkingMs: streamHook.state.thinkingMs,
        createdAt: new Date(),
      };

      setMessages((prev) => [...prev, assistantMessage]);
      setStreamingContent('');
      setActiveSearchSources([]);
      setActiveSearchQuery('');

      if (extractedIdeas.length > 0 && onIdeasGenerated) {
        onIdeasGenerated(extractedIdeas);
      }
    } catch (err: any) {
      if (err?.name === 'AbortError' || abortController.signal.aborted) {
        // User clicked Stop
        const partial = cleanAssistantContent(fullContent);
        const extracted = extractIdeasFromContent(
          fullContent,
          selectedPlatforms[0] || 'INSTAGRAM',
          lastUserPromptRef.current,
          latestSources,
          latestQuery
        );
        const stoppedMessage: ChatMessageItem = {
          id: `assistant-${Date.now()}`,
          role: 'assistant',
          content: partial || 'Generation stopped by user.',
          ideas: extracted,
          searchSources: latestSources,
          searchQuery: latestQuery,
          searchAnswer: latestAnswer,
          thinking: streamHook.state.thinking,
          steps: streamHook.state.steps.map((s) =>
            s.status === 'running' ? { ...s, status: 'done' as const, detail: 'Stopped' } : s
          ),
          thinkingMs: streamHook.state.thinkingMs,
          createdAt: new Date(),
        };
        setMessages((prev) => [...prev, stoppedMessage]);
        if (activeStreamSessionIdRef.current && onSessionUpdate) {
          onSessionUpdate('', activeStreamSessionIdRef.current);
        }
        return;
      }

      console.error('Chat error:', err);
      const errMsg = err instanceof Error ? err.message : 'Unknown error';
      const isAiProvider =
        errMsg.toLowerCase().includes('provider') ||
        errMsg.toLowerCase().includes('api key') ||
        errMsg.toLowerCase().includes('ollama') ||
        errMsg.toLowerCase().includes('composio') ||
        errMsg.toLowerCase().includes('credit') ||
        errMsg.toLowerCase().includes('unauthorized');

      const formattedContent = isAiProvider
        ? errMsg
        : `Sorry, I encountered an error while processing that request: ${errMsg}`;

      setMessages((prev) => [
        ...prev,
        {
          id: `error-${Date.now()}`,
          role: 'assistant',
          content: formattedContent,
          errorMessage: errMsg,
          steps: streamHook.state.steps,
          thinking: streamHook.state.thinking,
          thinkingMs: streamHook.state.thinkingMs,
          createdAt: new Date(),
        },
      ]);
      if (activeStreamSessionIdRef.current && onSessionUpdate) {
        onSessionUpdate('', activeStreamSessionIdRef.current);
      }
    } finally {
      isGeneratingRef.current = false;
      setIsGenerating(false);
      setStreamingContent('');
      setActiveSearchSources([]);
      setActiveSearchQuery('');
    }
  };

  const handleStopStreaming = () => {
    if (streamHook.abortControllerRef.current) {
      streamHook.stopStream();
    }
  };

  const handleRetry = (errorMsgId?: string) => {
    let promptToRetry = '';
    if (errorMsgId) {
      const errIdx = messages.findIndex((m) => m.id === errorMsgId);
      if (errIdx > 0) {
        for (let i = errIdx - 1; i >= 0; i -= 1) {
          if (messages[i].role === 'user' && messages[i].content.trim()) {
            promptToRetry = messages[i].content.trim();
            break;
          }
        }
      }
      setMessages((prev) => prev.filter((m) => m.id !== errorMsgId));
    }
    if (!promptToRetry) {
      promptToRetry = lastUserPromptRef.current;
    }
    if (promptToRetry) {
      handleSendMessage(promptToRetry, { isRetry: true });
    }
  };

  const executeGenerateDrafts = async (targetIdeas: IdeaContent[]) => {
    if (targetIdeas.length === 0) return;

    setIsDraftingBatch(true);
    const startTime = Date.now();
    setDraftProgress({
      isDrafting: true,
      isDone: false,
      startTime,
      steps: [
        {
          id: 'draft_llm',
          label: `Writing drafts for ${targetIdeas.length} selected idea${targetIdeas.length > 1 ? 's' : ''}`,
          status: 'running',
          detail: 'Generating platform-native copy & slide outlines',
        },
        {
          id: 'draft_critique',
          label: 'Fact-checking & critiquing draft against sources',
          status: 'running',
          detail: 'Verifying claims & auto-fixing high-risk flags',
        },
        {
          id: 'draft_slides',
          label: 'Generating slide graphics & visual layouts',
          status: 'running',
          detail: 'OG Typography / AI image rendering',
        },
      ],
    });

    const currentSessionId = sessionId && sessionId !== 'new' ? sessionId : undefined;

    try {
      const res = await fetch('/api/drafts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: currentSessionId,
          ideaTitles: targetIdeas.map((i) => i.title),
          ideas: targetIdeas,
        }),
      });

      if (res.ok) {
        setDraftProgress((prev) => ({
          ...prev,
          isDrafting: false,
          isDone: true,
          steps: prev.steps.map((s) => ({ ...s, status: 'done' as const })),
        }));

        const newlyUsed: UsedIdeaInfo[] = targetIdeas.map((i) => ({
          title: i.title,
          status: 'DRAFTED',
          isPublished: false,
          isScheduled: false,
          hasDraft: true,
        }));
        setUsedIdeas((prev) => {
          const map = new Map(prev.map((item) => [item.title.toLowerCase(), item]));
          newlyUsed.forEach((item) => map.set(item.title.toLowerCase(), item));
          return Array.from(map.values());
        });
        setSelectedIdeaIds((prev) => {
          const next = new Set(prev);
          for (const t of targetIdeas) {
            next.delete(t.id);
          }
          return next;
        });
        router.push('/drafts');
      } else {
        const errData = await res.json().catch(() => ({}));
        if (errData?.code === 'CLOUDINARY_REQUIRED' && typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('regardless:cloudinary-required', {
              detail: { message: errData.error },
            })
          );
        }
        throw new Error(errData?.error || 'Draft creation failed');
      }
    } catch (err) {
      console.error('Draft generation error:', err);
      const errMessage = err instanceof Error ? err.message : 'Failed';
      setDraftProgress((prev) => ({
        ...prev,
        isDrafting: false,
        steps: prev.steps.map((s) => ({
          ...s,
          status: 'error' as const,
          detail: errMessage,
        })),
      }));
    } finally {
      setIsDraftingBatch(false);
    }
  };

  const handleGenerateDrafts = async () => {
    const allIdeas = messages.flatMap((m) => m.ideas || []);
    const targetIdeas = allIdeas
      .filter((i) => selectedIdeaIds.has(i.id))
      .map((i) => ({
        ...i,
        suggestedFormat: (ideaFormatOverrides[i.id] || i.suggestedFormat) as PostFormat,
      }));
    if (targetIdeas.length === 0) return;

    if (targetIdeas.length > 3) {
      setPendingBatchIdeas(targetIdeas);
      return;
    }

    await executeGenerateDrafts(targetIdeas);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  const platformDisplayNames: Record<Platform, string> = {
    INSTAGRAM: 'Instagram',
    LINKEDIN: 'LinkedIn',
    PINTEREST: 'Pinterest',
  };

  const platformSummary = selectedPlatforms.map((p) => platformDisplayNames[p]).join(', ');
  const setupSummary = `${platformSummary || 'No channel'} · live news ${searchNews ? 'on' : 'off'}`;

  const allAvailableIdeas = messages.flatMap((m) => m.ideas || []);
  const selectedCount = selectedIdeaIds.size;

  const [chatFilter, setChatFilter] = useState('');

  const filteredSessions = useMemo(() => {
    const q = chatFilter.trim().toLowerCase();
    if (!q) return sessions;
    return sessions.filter((s) => (s.title || 'Tech News Ideation').toLowerCase().includes(q));
  }, [sessions, chatFilter]);

  const groupedSessions = useMemo(() => {
    const groups: Record<'Today' | 'Yesterday' | 'Earlier this week' | 'Earlier', ChatSessionSummary[]> = {
      Today: [],
      Yesterday: [],
      'Earlier this week': [],
      Earlier: [],
    };

    filteredSessions.forEach((s) => {
      const g = getRecencyGroup(s.updatedAt || s.createdAt);
      groups[g].push(s);
    });

    return groups;
  }, [filteredSessions]);

  return (
    <div className="w-full flex flex-col min-[1080px]:grid min-[1080px]:grid-cols-[minmax(0,1fr)_316px] gap-6 min-[1080px]:h-[calc(100vh-170px)] min-[1080px]:min-h-[560px] pr-2 pb-2">
      {/* Thread on Left (Flex 1) */}
      <div className="flex-1 flex flex-col min-w-0 max-[1079px]:order-2 max-[1079px]:h-[76vh] max-[1079px]:min-h-[450px] h-full min-h-0">
        {/* Scrolling Message Area */}
        <div
          ref={messagesContainerRef}
          className="flex-1 min-h-0 overflow-y-auto space-y-5 pr-1 pb-4"
        >
          {messages.length === 0 && !isGenerating ? (
            /* Empty State */
            <div className="flex flex-col justify-center min-h-full py-4 max-w-2xl mx-auto">
              <h2 className="font-sans font-black text-[clamp(28px,4vw,44px)] leading-tight tracking-tight text-foreground">
                What should we post about?
              </h2>
              <p className="text-muted-foreground text-sm mt-1">
                Ask for ideas, paste a news link, or start from a suggestion.
              </p>

              {/* 2x2 Suggestion Cards Grid */}
              {isLoadingSuggestions ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 mt-6">
                  {[0, 1, 2, 3].map((idx) => (
                    <div
                      key={idx}
                      className="border-2 border-border bg-[var(--mut)] p-[14px] rounded-none min-h-[96px] flex flex-col justify-between select-none"
                    >
                      <div className="h-4 bg-[var(--dim)]/25 w-3/4 rounded-none" />
                      <div className="h-3 bg-[var(--dim)]/15 w-full rounded-none mt-2" />
                    </div>
                  ))}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 mt-6">
                  {suggestions.map((card) => (
                    <button
                      key={card.id || card.title}
                      type="button"
                      onClick={() => handleSendMessage(card.prompt)}
                      className="border-2 border-border bg-card p-[14px] text-left transition-transform hover:-translate-x-[2px] hover:-translate-y-[2px] hover:shadow-[5px_5px_0_0_var(--border)] group rounded-none"
                    >
                      <h3 className="font-sans font-bold text-[15px] text-foreground leading-snug">
                        {card.title}
                      </h3>
                      <p className="text-muted-foreground text-[13px] mt-1 leading-normal">
                        {card.description}
                      </p>
                    </button>
                  ))}
                </div>
              )}

              {/* Shuffle Button under the grid */}
              <div className="mt-3.5 flex justify-start">
                <button
                  type="button"
                  onClick={handleShuffleSuggestions}
                  disabled={isLoadingSuggestions}
                  className="inline-flex items-center gap-1.5 font-mono text-xs text-muted-foreground hover:text-foreground border-2 border-border bg-card px-2.5 py-1.5 transition-colors disabled:opacity-50 disabled:cursor-not-allowed rounded-none"
                  aria-label="Shuffle suggestions"
                >
                  <Shuffle className="h-3.5 w-3.5 shrink-0" />
                  <span>Shuffle</span>
                </button>
              </div>
            </div>
          ) : (
            /* Messages List */
            <>
              {messages.map((message) => {
                const isUser = message.role === 'user';
                return (
                  <div
                    key={message.id}
                    className={cn(
                      'flex flex-col',
                      isUser ? 'items-end' : 'items-start'
                    )}
                  >
                    {/* Message Bubble */}
                    <div
                      className={cn(
                        'p-4 text-sm leading-relaxed border-2 border-border rounded-none',
                        isUser
                          ? 'bg-sidebar text-sidebar-foreground max-w-[78%]'
                          : 'bg-card text-foreground w-full'
                      )}
                    >
                      {/* Assistant Thinking Block */}
                      {!isUser && (message.steps?.length || message.thinking || message.thinkingMs) ? (
                        <ThinkingBlock
                          isStreaming={false}
                          isDone={true}
                          steps={message.steps || []}
                          thinking={message.thinking || ''}
                          thinkingMs={message.thinkingMs || 0}
                          error={message.errorMessage}
                        />
                      ) : null}
                      {/* Search Sources Display */}
                      {message.searchSources && message.searchSources.length > 0 && (
                        <div className="mb-3.5 p-3 border-2 border-border bg-muted/30 space-y-2">
                          <div className="flex items-center justify-between text-xs font-mono font-bold">
                            <span className="text-foreground">Verified Tavily Live Sources ({message.searchSources.length})</span>
                            {message.searchQuery && (
                              <span className="text-muted-foreground text-[11px] truncate max-w-[200px]">
                                &quot;{message.searchQuery}&quot;
                              </span>
                            )}
                          </div>
                          {message.searchAnswer && (
                            <p className="text-xs text-muted-foreground leading-relaxed">
                              {message.searchAnswer}
                            </p>
                          )}
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                            {message.searchSources.map((source, sIdx) => {
                              let hostname = '';
                              try {
                                hostname = new URL(source.url).hostname.replace('www.', '');
                              } catch {
                                hostname = 'Source';
                              }
                              return (
                                <a
                                  key={sIdx}
                                  href={source.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="flex items-center justify-between gap-1 p-1.5 border border-border bg-card text-[11px] hover:text-primary truncate"
                                >
                                  <span className="truncate">{source.title || hostname}</span>
                                  <ExternalLink className="h-3 w-3 shrink-0 text-muted-foreground" />
                                </a>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {!isUser && message.errorMessage ? (
                        <div className="space-y-3">
                          <div className="font-mono text-xs font-bold uppercase tracking-wider text-destructive">
                            AI Provider Notice
                          </div>
                          <p className="whitespace-pre-wrap font-sans text-sm text-foreground">
                            {message.content}
                          </p>
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <Link
                              href="/settings?tab=ai"
                              className="inline-flex items-center gap-1.5 border-2 border-border bg-primary text-primary-foreground px-3 py-1.5 font-sans text-xs font-bold shadow-[2px_2px_0_0_var(--border)] hover:translate-x-[1px] hover:translate-y-[1px]"
                            >
                              <span>Open Settings → AI Providers</span>
                            </Link>
                            <button
                              type="button"
                              onClick={() => handleRetry(message.id)}
                              className="inline-flex items-center gap-1.5 border-2 border-border bg-card text-foreground px-3 py-1.5 font-sans text-xs font-bold hover:bg-muted"
                            >
                              <RefreshCw className="h-3.5 w-3.5" />
                              <span>Retry</span>
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="whitespace-pre-wrap font-sans text-sm">
                          {message.content}
                        </div>
                      )}

                      {/* Assistant Ideas Selectable Cards */}
                      {message.ideas && message.ideas.length > 0 && (
                        <div className="mt-4 pt-3 border-t-2 border-border space-y-3">
                          <div className="grid grid-cols-1 gap-2.5">
                            {message.ideas.map((idea) => {
                              const usage = getIdeaUsage(idea.title);
                              const isUsed = Boolean(usage && (usage.isPublished || usage.hasDraft || usage.isScheduled));
                              const isSelected = selectedIdeaIds.has(idea.id);

                              return (
                                <label
                                  key={idea.id}
                                  htmlFor={`idea-checkbox-${idea.id}`}
                                  role="checkbox"
                                  aria-checked={isSelected}
                                  aria-disabled={isUsed}
                                  tabIndex={isUsed ? -1 : 0}
                                  onKeyDown={(e) => {
                                    if (isUsed) return;
                                    if (e.key === ' ' || e.key === 'Enter') {
                                      e.preventDefault();
                                      toggleIdeaSelection(idea.id);
                                    }
                                  }}
                                  onClick={(e) => {
                                    if (isUsed) {
                                      e.preventDefault();
                                      return;
                                    }
                                    // 6. Do not toggle when the user selects text inside the card
                                    const selection = window.getSelection();
                                    if (selection && selection.toString().trim().length > 0) {
                                      e.preventDefault();
                                      return;
                                    }
                                    // and do not toggle when a link or button inside the card is clicked
                                    const target = e.target as HTMLElement | null;
                                    if (target?.closest('button, a, [role="button"]')) {
                                      e.preventDefault();
                                      return;
                                    }
                                  }}
                                  className={cn(
                                    'group block p-3.5 border-2 transition-all select-none',
                                    isUsed ? 'cursor-not-allowed opacity-60' : 'cursor-pointer',
                                    isSelected
                                      ? 'border-accent shadow-[4px_4px_0_0_var(--accent)] bg-card'
                                      : 'border-border bg-card hover:border-accent/60',
                                    'focus:outline-none focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent has-[:focus-visible]:outline-offset-2'
                                  )}
                                >
                                  <div className="flex items-start gap-3">
                                    <div className="p-3 -m-3 flex items-center justify-center shrink-0 self-start mt-0.5">
                                      <input
                                        id={`idea-checkbox-${idea.id}`}
                                        type="checkbox"
                                        checked={isSelected}
                                        disabled={isUsed}
                                        tabIndex={-1}
                                        aria-hidden="true"
                                        onChange={() => toggleIdeaSelection(idea.id)}
                                        className="h-5 w-5 rounded-none border-2 border-border accent-accent cursor-pointer shrink-0 focus:outline-none"
                                      />
                                    </div>
                                    <div className="flex-1 min-w-0">
                                      <h4 className="font-sans font-bold text-[15px] text-foreground leading-snug">
                                        {idea.title}
                                      </h4>
                                      {idea.hook && (
                                        <p className="text-muted-foreground text-xs mt-1 leading-normal">
                                          Hook: {idea.hook}
                                        </p>
                                      )}
                                      <div className="flex flex-wrap items-center justify-between gap-2 mt-2 text-xs text-muted-foreground font-mono">
                                        <div className="flex flex-wrap items-center gap-2">
                                          {(() => {
                                            const effectiveFormat =
                                              ideaFormatOverrides[idea.id] ||
                                              normalizeIdeaFormat(idea.suggestedFormat, idea.platform);
                                            const badgeClass =
                                              effectiveFormat === 'video'
                                                ? 'border-primary bg-primary/10 text-primary'
                                                : 'border-border bg-muted/60 text-foreground';
                                            const formatLabel =
                                              effectiveFormat === 'video'
                                                ? 'Reel'
                                                : effectiveFormat === 'single-image'
                                                  ? 'Single Image'
                                                  : effectiveFormat === 'text'
                                                    ? 'Text Post'
                                                    : effectiveFormat === 'pin'
                                                      ? 'Pin (2:3)'
                                                      : 'Carousel';
                                            const countMeta =
                                              effectiveFormat === 'video'
                                                ? 'Short video'
                                                : effectiveFormat === 'single-image'
                                                  ? '1 image'
                                                  : effectiveFormat === 'text'
                                                    ? 'Copy only'
                                                    : effectiveFormat === 'pin'
                                                      ? '1 vertical graphic'
                                                      : `${idea.keyPoints?.length || 5} slides`;
                                            return (
                                              <>
                                                <span
                                                  className={cn(
                                                    'inline-flex items-center gap-1 px-1.5 py-0.5 border font-bold uppercase tracking-wider text-[10px]',
                                                    badgeClass
                                                  )}
                                                >
                                                  {effectiveFormat === 'video' ? (
                                                    <Film className="h-3 w-3" />
                                                  ) : effectiveFormat === 'single-image' ? (
                                                    <ImageIcon className="h-3 w-3" />
                                                  ) : effectiveFormat === 'text' ? (
                                                    <FileText className="h-3 w-3" />
                                                  ) : effectiveFormat === 'pin' ? (
                                                    <Pin className="h-3 w-3" />
                                                  ) : (
                                                    <Layers className="h-3 w-3" />
                                                  )}
                                                  {formatLabel}
                                                </span>
                                                <span>{countMeta}</span>
                                              </>
                                            );
                                          })()}
                                          <span>•</span>
                                          <span className="uppercase">{idea.platform}</span>
                                          {isUsed && (
                                            <span className="text-primary font-bold">• Already drafted</span>
                                          )}
                                        </div>

                                        {!isUsed && getFormatOptionsForPlatform(idea.platform).length > 1 && (
                                          <div
                                            role="group"
                                            aria-label={`Format for ${idea.title}`}
                                            className="inline-flex items-center border border-border bg-background"
                                          >
                                            {getFormatOptionsForPlatform(idea.platform).map((opt) => {
                                              const effectiveFormat =
                                                ideaFormatOverrides[idea.id] ||
                                                normalizeIdeaFormat(idea.suggestedFormat, idea.platform);
                                              const isCurrent = effectiveFormat === opt.value;
                                              return (
                                                <button
                                                  key={opt.value}
                                                  type="button"
                                                  aria-pressed={isCurrent}
                                                  onClick={(e) => {
                                                    e.preventDefault();
                                                    e.stopPropagation();
                                                    setIdeaFormatOverrides((prev) => ({
                                                      ...prev,
                                                      [idea.id]: opt.value,
                                                    }));
                                                  }}
                                                  className={cn(
                                                    'px-2 py-0.5 text-[10px] font-mono uppercase tracking-wider transition-colors cursor-pointer',
                                                    isCurrent
                                                      ? 'bg-foreground text-background font-bold'
                                                      : 'bg-background text-muted-foreground hover:text-foreground'
                                                  )}
                                                >
                                                  {opt.label}
                                                </button>
                                              );
                                            })}
                                          </div>
                                        )}
                                      </div>
                                    </div>
                                  </div>
                                </label>
                              );
                            })}
                          </div>

                          {/* Draft Progress ThinkingBlock */}
                          {(draftProgress.isDrafting || draftProgress.isDone || draftProgress.steps.length > 0) && (
                            <div className="pt-2">
                              <ThinkingBlock
                                isStreaming={draftProgress.isDrafting}
                                isDone={draftProgress.isDone}
                                steps={draftProgress.steps}
                                thinking=""
                                startTime={draftProgress.startTime}
                              />
                            </div>
                          )}

                          {/* Draft N Selected Button */}
                          <div className="pt-2 flex justify-end">
                            <button
                              type="button"
                              onClick={handleGenerateDrafts}
                              disabled={selectedCount === 0 || isDraftingBatch}
                              className={cn(
                                'font-sans font-bold text-xs px-4 py-2 border-2 border-border transition-all flex items-center gap-2 rounded-none',
                                selectedCount > 0
                                  ? 'bg-primary text-primary-foreground shadow-[3px_3px_0_0_var(--border)] hover:translate-x-[1px] hover:translate-y-[1px]'
                                  : 'bg-primary text-primary-foreground opacity-45 cursor-not-allowed shadow-none'
                              )}
                            >
                              {isDraftingBatch ? (
                                <>
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  <span>Drafting ideas...</span>
                                </>
                              ) : (
                                <span>Draft {selectedCount} selected</span>
                              )}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}

              {/* Streaming Content */}
              {isGenerating && (
                <div className="flex flex-col items-start w-full">
                  <div className="p-4 border-2 border-border bg-card text-foreground w-full rounded-none">
                    {/* ThinkingBlock replaces bare loading spinner */}
                    <ThinkingBlock
                      isStreaming={isGenerating || streamHook.state.isStreaming}
                      isDone={streamHook.state.isDone}
                      steps={streamHook.state.steps}
                      thinking={streamHook.state.thinking}
                      thinkingMs={streamHook.state.thinkingMs}
                      startTime={streamHook.state.startTime}
                      error={streamHook.state.error}
                    />

                    {activeSearchSources.length > 0 && (
                      <div className="mb-3.5 p-3 border-2 border-border bg-muted/30 space-y-2">
                        <div className="flex items-center justify-between text-xs font-mono font-bold">
                          <span className="text-foreground">
                            Verified Tavily Live Sources ({activeSearchSources.length})
                          </span>
                          {activeSearchQuery && (
                            <span className="text-muted-foreground text-[11px] truncate max-w-[200px]">
                              &quot;{activeSearchQuery}&quot;
                            </span>
                          )}
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                          {activeSearchSources.map((source, sIdx) => {
                            let hostname = '';
                            try {
                              hostname = new URL(source.url).hostname.replace('www.', '');
                            } catch {
                              hostname = 'Source';
                            }
                            return (
                              <div
                                key={sIdx}
                                className="flex items-center justify-between gap-1 p-1.5 border border-border bg-card text-[11px] truncate"
                              >
                                <span className="truncate">{source.title || hostname}</span>
                                <ExternalLink className="h-3 w-3 shrink-0 text-muted-foreground" />
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {streamingContent && (
                      <div className="whitespace-pre-wrap font-sans text-sm">
                        {cleanAssistantContent(streamingContent)}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Pinned Composer */}
        <div className="shrink-0 pt-4 pr-[6px] pb-[6px]">
          <div className="border-2 border-[var(--bd)] bg-card shadow-[5px_5px_0_0_var(--bd)] focus-within:shadow-[5px_5px_0_0_var(--acc)] transition-[box-shadow] [transition-duration:80ms] rounded-none">
            <textarea
              ref={textareaRef}
              value={inputMessage}
              onChange={(e) => setInputMessage(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Ask for ideas, paste a news link, or start from a suggestion..."
              className="composer-textarea w-full min-h-[64px] max-h-[200px] p-[14px] text-sm font-sans bg-transparent text-foreground placeholder:text-muted-foreground resize-none border-none outline-none leading-relaxed overflow-y-auto block rounded-none"
              rows={2}
            />

            <div className="border-t-2 border-[var(--bd)] px-[14px] py-2.5 flex items-center justify-between gap-3 bg-card">
              <span className="font-mono text-xs text-muted-foreground truncate">
                {setupSummary}
              </span>

              {isGenerating ? (
                <button
                  type="button"
                  onClick={handleStopStreaming}
                  className="font-sans font-bold text-xs px-4 py-2 inline-flex items-center gap-1.5 shrink-0 transition-transform bg-card text-foreground border-2 border-[var(--bd)] shadow-[3px_3px_0_0_var(--bd)] hover:translate-x-[1px] hover:translate-y-[1px] active:translate-x-[2px] active:translate-y-[2px] cursor-pointer rounded-none"
                  aria-label="Stop generation"
                >
                  <Square className="h-3.5 w-3.5 fill-current" />
                  <span>Stop</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => handleSendMessage()}
                  disabled={!inputMessage.trim()}
                  className={cn(
                    'font-sans font-bold text-xs px-4 py-2 inline-flex items-center gap-1.5 shrink-0 transition-transform focus-visible:outline-2 focus-visible:outline-[var(--acc)] focus-visible:outline-offset-2 rounded-none',
                    inputMessage.trim()
                      ? 'bg-primary text-primary-foreground border-2 border-[var(--bd)] shadow-[3px_3px_0_0_var(--bd)] hover:translate-x-[1px] hover:translate-y-[1px] active:translate-x-[2px] active:translate-y-[2px] motion-reduce:transform-none cursor-pointer'
                      : 'bg-[var(--mut)] text-[var(--dim)] border-2 border-[var(--dim)] shadow-none cursor-not-allowed'
                  )}
                  aria-label="Send message"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>Send</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Right Rail (316px wide on desktop >= 1080px, stretched to grid height) */}
      <section
        aria-label="Chat settings and history"
        className="w-full min-[1080px]:w-[316px] flex flex-col min-h-0 max-[1079px]:order-1 max-[1079px]:h-auto h-full"
      >
        {/* One Unified Panel */}
        <div className="border-2 border-[var(--bd)] bg-card shadow-[5px_5px_0_0_var(--bd)] rounded-none mr-[6px] mb-[6px] flex flex-col flex-1 min-h-0">
          {/* Section 1: Channels (padding 16px 16px 14px) */}
          <div className="p-[16px_16px_14px] flex flex-col border-b-2 border-[var(--bd)] shrink-0">
            <div className="flex items-center justify-between pb-2">
              <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted-foreground font-medium select-none">
                Channels
              </span>
              <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted-foreground font-bold select-none">
                Target: {platformDisplayNames[selectedPlatforms[0] || 'INSTAGRAM']}
              </span>
            </div>

            <div className="flex flex-col">
              {(
                [
                  {
                    id: 'INSTAGRAM' as Platform,
                    name: 'Instagram',
                    icon: <InstagramIcon className="h-3.5 w-3.5" />,
                  },
                  {
                    id: 'LINKEDIN' as Platform,
                    name: 'LinkedIn',
                    icon: <LinkedinIcon className="h-3.5 w-3.5" />,
                  },
                  {
                    id: 'PINTEREST' as Platform,
                    name: 'Pinterest',
                    icon: <span className="font-mono font-bold text-xs">P</span>,
                  },
                ] as const
              ).map((item) => {
                const isConnected = effectiveConnected.includes(item.id);
                const isOn = selectedPlatforms[0] === item.id;

                return (
                  <div key={item.id} className="flex items-center justify-between gap-2 py-[5px]">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-[28px] h-[28px] border-2 border-[var(--bd)] bg-background flex items-center justify-center shrink-0">
                        {item.icon}
                      </div>
                      <div className="flex flex-col min-w-0">
                        <span className="font-sans font-bold text-[14.5px] leading-tight text-foreground truncate">
                          {item.name}
                        </span>
                        <span
                          className={cn(
                            'font-mono text-[10.5px] leading-tight truncate',
                            isConnected ? 'text-[var(--ok)] font-medium' : 'text-muted-foreground'
                          )}
                        >
                          {isConnected ? PLATFORM_SPECS[item.id].shortFormatsSummary : 'Not connected'}
                        </span>
                      </div>
                    </div>

                    {isConnected ? (
                      <Toggle
                        checked={isOn}
                        onCheckedChange={() => togglePlatform(item.id)}
                        aria-label={`Select ${item.name}`}
                      />
                    ) : (
                      <Link
                        href="/settings"
                        className="border-2 border-[var(--bd)] bg-card px-2.5 py-1 text-xs font-sans font-bold hover:bg-muted shrink-0 text-foreground transition-colors"
                      >
                        Connect
                      </Link>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Section 2: Live tech news search (padding 16px) */}
          <div className="p-4 flex items-center justify-between gap-3 border-b-2 border-[var(--bd)] shrink-0">
            <div className="space-y-0.5">
              <h3 className="font-sans font-bold text-[14.5px] leading-tight text-foreground">
                Live tech news search
              </h3>
              <p className="text-[13px] text-muted-foreground leading-[1.3] mt-0.5">
                Checks facts with Tavily before drafting.
              </p>
            </div>
            <Toggle
              checked={searchNews}
              onCheckedChange={setSearchNews}
              aria-label="Toggle Live tech news search"
            />
          </div>

          {/* Section 3: Recent chats (flex:1; min-height:0; padding-top 16px; no side padding) */}
          <div className="flex-1 min-h-0 flex flex-col pt-4">
            {/* Top block (padding 0 16px) */}
            <div className="px-4 flex flex-col gap-2.5 pb-3 shrink-0">
              <div className="flex items-center justify-between">
                <h3 className="font-sans font-extrabold text-[16px] leading-tight text-foreground">
                  Recent chats
                </h3>
                <button
                  type="button"
                  onClick={onCreateNewChat}
                  className="bg-primary text-primary-foreground border-2 border-[var(--bd)] shadow-[3px_3px_0_0_var(--bd)] font-sans font-bold text-[13px] px-2.5 py-1 inline-flex items-center gap-1.5 transition-transform hover:translate-x-[1px] hover:translate-y-[1px] active:translate-x-[2px] active:translate-y-[2px] motion-reduce:transform-none cursor-pointer"
                >
                  <Plus className="h-[14px] w-[14px]" />
                  <span>New chat</span>
                </button>
              </div>

              {/* Filter input */}
              <div className="border-2 border-[var(--bd)] bg-background flex items-center gap-2 px-2.5 py-1.5 focus-within:shadow-[3px_3px_0_0_var(--acc)] transition-[box-shadow] duration-75">
                <Search className="h-[14px] w-[14px] text-muted-foreground shrink-0" />
                <input
                  type="text"
                  value={chatFilter}
                  onChange={(e) => setChatFilter(e.target.value)}
                  placeholder="Filter chats"
                  aria-label="Filter chats"
                  className="composer-textarea w-full bg-transparent border-none outline-none text-[13.5px] font-sans text-foreground placeholder:text-muted-foreground p-0 focus:outline-none focus:ring-0 leading-normal"
                />
              </div>

              {/* Live announcement of filtered count */}
              <div className="sr-only" aria-live="polite">
                {filteredSessions.length} chats found
              </div>
            </div>

            {/* List: flex:1; min-height:0; overflow-y:auto (THE ONLY SCROLLBAR) */}
            <div className="recent-chats-scroll flex-1 min-h-0 overflow-y-auto max-[1079px]:flex-none max-[1079px]:max-h-[240px]">
              {sessions.length === 0 ? (
                <div className="px-4 py-3 text-xs font-mono text-muted-foreground">
                  No chats yet. Start one above.
                </div>
              ) : filteredSessions.length === 0 ? (
                <div className="px-4 py-3 text-xs font-mono text-muted-foreground">
                  No chats match &quot;{chatFilter.trim()}&quot;.
                </div>
              ) : (
                (['Today', 'Yesterday', 'Earlier this week', 'Earlier'] as const).map((groupKey) => {
                  const groupItems = groupedSessions[groupKey];
                  if (groupItems.length === 0) return null;

                  return (
                    <div key={groupKey} className="flex flex-col">
                      <div className="sticky top-0 z-10 font-mono text-[10.5px] uppercase tracking-wider text-muted-foreground px-4 pt-3 pb-1 bg-card select-none">
                        {groupKey}
                      </div>
                      {groupItems.map((s) => {
                        const isActive = s.id === sessionId;
                        const fullTitle = s.title || 'Tech News Ideation';
                        const timeStr = formatRelativeTime(s.updatedAt || s.createdAt);
                        const ideaCount =
                          Array.isArray(s.ideas) && s.ideas.length > 0 ? s.ideas.length : undefined;
                        const metaText =
                          ideaCount !== undefined
                            ? `${timeStr} · ${ideaCount} ${ideaCount === 1 ? 'idea' : 'ideas'}`
                            : timeStr;

                        return (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => onSelectSession && onSelectSession(s.id)}
                            title={fullTitle}
                            className={cn(
                              'w-full text-left py-2 pr-4 pl-3 border-l-4 transition-colors block cursor-pointer',
                              'focus-visible:outline-2 focus-visible:outline-[var(--acc)] focus-visible:-outline-offset-2',
                              isActive
                                ? 'border-[var(--pri)] bg-[var(--mut)]'
                                : 'border-transparent hover:bg-[var(--mut)]'
                            )}
                          >
                            <span
                              className={cn(
                                'text-[14px] leading-tight truncate block text-foreground',
                                isActive ? 'font-bold' : 'font-medium'
                              )}
                            >
                              {fullTitle}
                            </span>
                            <span className="font-mono text-[11px] text-muted-foreground mt-1 truncate block">
                              {metaText}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  );
                })
              )}
            </div>

            {/* Footer */}
            <div className="border-t-2 border-[var(--bd)] px-4 py-2.5 flex items-center justify-between gap-2 bg-card mt-auto shrink-0">
              <span className="font-mono text-[11px] text-muted-foreground truncate">
                {filteredSessions.length} of {sessions.length} chats
              </span>
              <Link
                href="/history?tab=chats"
                className="text-[13px] font-bold underline decoration-2 underline-offset-2 text-foreground hover:text-primary transition-colors shrink-0"
              >
                View all in History
              </Link>
            </div>
          </div>
        </div>
      </section>

      <ConfirmDialog
        open={Boolean(pendingBatchIdeas)}
        onOpenChange={(open) => {
          if (!open) setPendingBatchIdeas(null);
        }}
        title="Generate large draft batch?"
        description={`You selected ${pendingBatchIdeas?.length || 0} ideas. Generating slides and reels makes paid API calls per asset. Continue?`}
        confirmLabel="Generate drafts"
        isLoading={isDraftingBatch}
        onConfirm={async () => {
          const ideasToRun = pendingBatchIdeas;
          setPendingBatchIdeas(null);
          if (ideasToRun) {
            await executeGenerateDrafts(ideasToRun);
          }
        }}
      />
    </div>
  );
}

