'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  RefreshCw,
  Shield,
  Video,
  Image as ImageIcon,
  MessageSquare,
  AlertCircle,
} from 'lucide-react';
import { ProviderRow } from './ai/ProviderRow';
import { Meter } from './ai/Meter';
import { StatusTag } from './ai/StatusTag';
import { RoutingOption } from './ai/RoutingOption';
import { SaveBar } from './ai/SaveBar';
import { useToast } from '@/hooks/use-toast';
import {
  AiProviderId,
  ReelProvider,
  SlideProvider,
  TextProvider,
  UserAiConfigResponse,
} from '@/lib/ai-config';

const DEFAULT_GEMINI_TEXT_MODEL = 'gemini-3.5-flash-lite';
const DEFAULT_GEMINI_DRAFT_MODEL = 'gemini-3.5-flash-lite';
const DEFAULT_GEMINI_IMAGE_MODEL = 'gemini-nano-banana-2.1';

const FALLBACK_GEMINI_TEXT_OPTIONS = [
  { value: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite' },
  { value: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash (Thinking)' },
  { value: 'gemini-3.6-flash', label: 'Gemini 3.6 Flash (Thinking)' },
  { value: 'gemini-3.1-flash-lite', label: 'Gemini 3.1 Flash-Lite' },
  { value: 'gemini-3-flash-preview', label: 'Gemini 3 Flash (Thinking)' },
  { value: 'gemini-2.5-flash-lite', label: 'Gemini 2.5 Flash-Lite' },
];

const FALLBACK_GEMINI_IMAGE_OPTIONS = [
  { value: 'gemini-nano-banana-2.1', label: 'Nano Banana 2.1' },
  { value: 'gemini-3.1-flash-image', label: 'Nano Banana 2 — Gemini 3.1 Flash Image' },
  {
    value: 'gemini-3.1-flash-lite-image',
    label: 'Nano Banana 2 Lite — Gemini 3.1 Flash-Lite Image',
  },
  { value: 'gemini-3-pro-image', label: 'Nano Banana Pro — Gemini 3 Pro Image' },
  { value: 'gemini-2.5-flash-image', label: 'Nano Banana — Gemini 2.5 Flash Image' },
];

export const OLLAMA_CLOUD_MODELS = [
  { value: 'gemma4:31b', label: 'Gemma 4 (31B parameter)' },
  { value: 'gemma4:26b', label: 'Gemma 4 (26B parameter)' },
  { value: 'llama3.3:70b', label: 'Llama 3.3 (70B parameter)' },
  { value: 'llama3.1:8b', label: 'Llama 3.1 (8B parameter)' },
  { value: 'qwen2.5:72b', label: 'Qwen 2.5 (72B parameter)' },
  { value: 'deepseek-r1:70b', label: 'DeepSeek R1 (70B parameter)' },
  { value: 'mistral-large:latest', label: 'Mistral Large' },
];

export function AiProvidersTab() {
  const { toast } = useToast();

  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);

  // Google Gemini (Direct) states
  const [geminiConnected, setGeminiConnected] = useState(false);
  const [geminiMaskedKey, setGeminiMaskedKey] = useState<string | null>(null);
  const [geminiKey, setGeminiKey] = useState('');
  const [geminiTextModel, setGeminiTextModel] = useState(DEFAULT_GEMINI_TEXT_MODEL);
  const [geminiDraftModel, setGeminiDraftModel] = useState(DEFAULT_GEMINI_DRAFT_MODEL);
  const [geminiImageModel, setGeminiImageModel] = useState(DEFAULT_GEMINI_IMAGE_MODEL);
  const [geminiTextModels, setGeminiTextModels] = useState(FALLBACK_GEMINI_TEXT_OPTIONS);
  const [geminiImageModels, setGeminiImageModels] = useState(FALLBACK_GEMINI_IMAGE_OPTIONS);
  const [loadingGeminiModels, setLoadingGeminiModels] = useState(false);
  const [geminiModelsMeta, setGeminiModelsMeta] = useState<string | null>(null);
  const [geminiModelsError, setGeminiModelsError] = useState<string | null>(null);

  // Ollama Cloud states
  const [ollamaConnected, setOllamaConnected] = useState(false);
  const [ollamaMaskedKey, setOllamaMaskedKey] = useState<string | null>(null);
  const [ollamaKey, setOllamaKey] = useState('');
  const [ollamaBaseUrl, setOllamaBaseUrl] = useState('https://api.ollama.com');
  const [ollamaModel, setOllamaModel] = useState('gemma4:31b');

  // Higgsfield & Composio states
  const [hfConnected, setHfConnected] = useState(false);
  const [hfMaskedKey, setHfMaskedKey] = useState<string | null>(null);
  const [hfKey, setHfKey] = useState('');

  const [composioConnected, setComposioConnected] = useState(false);
  const [composioMaskedKey, setComposioMaskedKey] = useState<string | null>(null);
  const [composioKey, setComposioKey] = useState('');

  // Routing choices
  const [reelProvider, setReelProvider] = useState<ReelProvider>('local_motion');
  const [slideProvider, setSlideProvider] = useState<SlideProvider>('og_typography');
  const [textProvider, setTextProvider] = useState<TextProvider>('auto');

  // Baseline saved configuration for dirty comparison
  const savedStateRef = useRef({
    reelProvider: 'local_motion' as ReelProvider,
    slideProvider: 'og_typography' as SlideProvider,
    textProvider: 'auto' as TextProvider,
    ollamaBaseUrl: 'https://api.ollama.com',
    ollamaModel: 'gemma4:31b',
    geminiTextModel: DEFAULT_GEMINI_TEXT_MODEL,
    geminiDraftModel: DEFAULT_GEMINI_DRAFT_MODEL,
    geminiImageModel: DEFAULT_GEMINI_IMAGE_MODEL,
  });

  const [isDirty, setIsDirty] = useState(false);
  const [savingRouting, setSavingRouting] = useState(false);

  // Single provider open state (one at a time)
  const [openProvider, setOpenProvider] = useState<AiProviderId | null>('gemini');

  // Testing & Saving states per provider
  const [testingProvider, setTestingProvider] = useState<AiProviderId | null>(null);
  const [savingKeyProvider, setSavingKeyProvider] = useState<AiProviderId | null>(null);
  const [disconnectingProvider, setDisconnectingProvider] = useState<AiProviderId | null>(null);

  const [testResultGemini, setTestResultGemini] = useState<{
    success: boolean;
    warning?: boolean;
    message: string;
  } | null>(null);
  const [testResultOllama, setTestResultOllama] = useState<{
    success: boolean;
    warning?: boolean;
    message: string;
  } | null>(null);
  const [testResultHf, setTestResultHf] = useState<{
    success: boolean;
    warning?: boolean;
    message: string;
  } | null>(null);
  const [testResultComposio, setTestResultComposio] = useState<{
    success: boolean;
    warning?: boolean;
    message: string;
  } | null>(null);

  const applyGeminiCatalog = useCallback((catalog: any) => {
    if (!catalog) return;
    const nextText = Array.isArray(catalog.textModels) && catalog.textModels.length > 0
      ? catalog.textModels
      : FALLBACK_GEMINI_TEXT_OPTIONS;
    const pinnedFlashLite25 = FALLBACK_GEMINI_TEXT_OPTIONS.find(
      (opt) => opt.value === 'gemini-2.5-flash-lite'
    );
    const mergedText =
      pinnedFlashLite25 &&
      !nextText.some((opt: { value: string }) => opt.value === pinnedFlashLite25.value)
        ? [...nextText, pinnedFlashLite25]
        : nextText;
    const nextImage = Array.isArray(catalog.imageModels) && catalog.imageModels.length > 0
      ? catalog.imageModels
      : FALLBACK_GEMINI_IMAGE_OPTIONS;

    setGeminiTextModels(mergedText);
    setGeminiImageModels(nextImage);
    setGeminiModelsMeta(
      `${mergedText.length} text · ${nextImage.length} image models loaded (${catalog.cached ? 'cached' : 'live'})`
    );
    setGeminiModelsError(null);
  }, []);

  const fetchGeminiModels = useCallback(
    async (opts?: { apiKey?: string; refresh?: boolean }) => {
      setLoadingGeminiModels(true);
      setGeminiModelsError(null);
      try {
        const res = await fetch('/api/settings/ai/gemini/models', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            apiKey: opts?.apiKey?.trim() || undefined,
            refresh: Boolean(opts?.refresh),
          }),
        });
        const data = await res.json();
        if (res.ok && data.success) {
          applyGeminiCatalog(data);
        } else {
          setGeminiModelsError(data.error || 'Could not load Gemini models from Google.');
        }
      } catch (err: any) {
        setGeminiModelsError(err?.message || 'Failed to reach Google Gemini models endpoint.');
      } finally {
        setLoadingGeminiModels(false);
      }
    },
    [applyGeminiCatalog]
  );

  // Check dirty state against saved baseline
  const checkDirty = useCallback(
    (
      rProvider: ReelProvider,
      sProvider: SlideProvider,
      tProvider: TextProvider,
      bUrl: string,
      mod: string,
      gText: string = geminiTextModel,
      gDraft: string = geminiDraftModel,
      gImage: string = geminiImageModel
    ) => {
      const saved = savedStateRef.current;
      const dirty =
        rProvider !== saved.reelProvider ||
        sProvider !== saved.slideProvider ||
        tProvider !== saved.textProvider ||
        bUrl !== saved.ollamaBaseUrl ||
        mod !== saved.ollamaModel ||
        gText !== saved.geminiTextModel ||
        gDraft !== saved.geminiDraftModel ||
        gImage !== saved.geminiImageModel;
      setIsDirty(dirty);
    },
    [geminiTextModel, geminiDraftModel, geminiImageModel]
  );

  // Fetch initial config from server
  const fetchConfig = useCallback(async () => {
    setLoading(true);
    setFetchError(null);
    try {
      const res = await fetch('/api/settings/ai');
      if (res.status >= 400 || res.ok === false) {
        throw new Error(`Failed to load AI settings (HTTP ${res.status || 500})`);
      }
      const data: { config: UserAiConfigResponse } = await res.json();
      const cfg = data.config;

      const isGeminiConn = Boolean(cfg.gemini?.connected && cfg.gemini?.hasKey);
      const isOllamaConn = Boolean(cfg.ollama?.connected && cfg.ollama?.hasKey);
      const isHfConn = Boolean(cfg.higgsfield?.connected && cfg.higgsfield?.hasKey);
      const isCompConn = Boolean(cfg.composio?.connected && cfg.composio?.hasKey);

      setGeminiConnected(isGeminiConn);
      setGeminiMaskedKey(cfg.gemini?.apiKeyMasked || null);
      const gText = cfg.gemini?.textModel || cfg.gemini?.model || DEFAULT_GEMINI_TEXT_MODEL;
      const gDraft = cfg.gemini?.draftModel || gText || DEFAULT_GEMINI_DRAFT_MODEL;
      const gImage = cfg.gemini?.imageModel || DEFAULT_GEMINI_IMAGE_MODEL;
      setGeminiTextModel(gText);
      setGeminiDraftModel(gDraft);
      setGeminiImageModel(gImage);

      setOllamaConnected(isOllamaConn);
      setOllamaMaskedKey(cfg.ollama.apiKeyMasked || null);
      const bUrl = cfg.ollama.baseUrl || 'https://api.ollama.com';
      const mod = cfg.ollama.model || 'gemma4:31b';
      setOllamaBaseUrl(bUrl);
      setOllamaModel(mod);

      setHfConnected(isHfConn);
      setHfMaskedKey(cfg.higgsfield.apiKeyMasked || null);

      setComposioConnected(isCompConn);
      setComposioMaskedKey(cfg.composio.apiKeyMasked || null);

      // Routing with automatic fallback to built-ins if provider disconnected
      let rReel = cfg.routing.reelProvider || 'local_motion';
      let rSlide = cfg.routing.slideProvider || 'og_typography';
      let rText = cfg.routing.textProvider || 'auto';

      let fallbackNeeded = false;
      if (rReel === 'higgsfield' && !isHfConn) {
        rReel = 'local_motion';
        fallbackNeeded = true;
      } else if (rReel === 'composio_gemini' && !isCompConn) {
        rReel = 'local_motion';
        fallbackNeeded = true;
      }

      if (rSlide === 'gemini' && !isGeminiConn) {
        rSlide = 'og_typography';
        fallbackNeeded = true;
      } else if (rSlide === 'composio_gemini' && !isCompConn) {
        rSlide = 'og_typography';
        fallbackNeeded = true;
      } else if (rSlide === 'higgsfield' && !isHfConn) {
        rSlide = 'og_typography';
        fallbackNeeded = true;
      }

      if (rText === 'gemini' && !isGeminiConn) {
        rText = 'auto';
        fallbackNeeded = true;
      } else if (rText === 'ollama' && !isOllamaConn) {
        rText = 'auto';
        fallbackNeeded = true;
      } else if (rText === 'composio_gemini' && !isCompConn) {
        rText = 'auto';
        fallbackNeeded = true;
      }

      setReelProvider(rReel);
      setSlideProvider(rSlide);
      setTextProvider(rText);

      savedStateRef.current = {
        reelProvider: rReel,
        slideProvider: rSlide,
        textProvider: rText,
        ollamaBaseUrl: bUrl,
        ollamaModel: mod,
        geminiTextModel: gText,
        geminiDraftModel: gDraft,
        geminiImageModel: gImage,
      };

      setIsDirty(fallbackNeeded);

      // Default open row: first connected, otherwise 'gemini'
      if (isGeminiConn) {
        setOpenProvider('gemini');
      } else if (isOllamaConn) {
        setOpenProvider('ollama');
      } else if (isHfConn) {
        setOpenProvider('higgsfield');
      } else if (isCompConn) {
        setOpenProvider('composio');
      } else {
        setOpenProvider('gemini');
      }

      if (isGeminiConn) {
        void fetchGeminiModels();
      }
    } catch (err: any) {
      console.error('Fetch AI settings error:', err);
      setFetchError(err?.message || 'Failed to load AI providers');
    } finally {
      setLoading(false);
    }
  }, [fetchGeminiModels]);

  useEffect(() => {
    fetchConfig();
  }, [fetchConfig]);

  // Warn on tab/window close if unsaved changes exist
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (isDirty) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isDirty]);

  // Test provider connection
  const handleTestProvider = async (provider: AiProviderId) => {
    setTestingProvider(provider);
    if (provider === 'gemini') setTestResultGemini(null);
    if (provider === 'ollama') setTestResultOllama(null);
    if (provider === 'higgsfield') setTestResultHf(null);
    if (provider === 'composio') setTestResultComposio(null);

    try {
      const payload: Record<string, any> = { provider };
      if (provider === 'gemini') {
        payload.apiKey = geminiKey.trim() || undefined;
        payload.textModel = geminiTextModel.trim() || undefined;
        payload.draftModel = geminiDraftModel.trim() || undefined;
        payload.imageModel = geminiImageModel.trim() || undefined;
      } else if (provider === 'ollama') {
        payload.apiKey = ollamaKey.trim() || undefined;
        payload.baseUrl = ollamaBaseUrl.trim() || undefined;
        payload.model = ollamaModel.trim() || undefined;
      } else if (provider === 'higgsfield') {
        payload.apiKey = hfKey.trim() || undefined;
        payload.credentials = hfKey.trim() || undefined;
      } else if (provider === 'composio') {
        payload.apiKey = composioKey.trim() || undefined;
      }

      const res = await fetch('/api/settings/ai/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();

      const result = {
        success: Boolean(data.success),
        warning: Boolean(data.warning),
        message: data.success
          ? data.message || 'Connection OK'
          : data.message || 'Connection failed',
      };

      if (provider === 'gemini') {
        setTestResultGemini(result);
        if (data.models) {
          applyGeminiCatalog(data.models);
        }
      }
      if (provider === 'ollama') setTestResultOllama(result);
      if (provider === 'higgsfield') setTestResultHf(result);
      if (provider === 'composio') setTestResultComposio(result);

      if (data.success && data.config) {
        if (provider === 'gemini') {
          setGeminiConnected(true);
          setGeminiMaskedKey(data.config.gemini?.apiKeyMasked || null);
          setGeminiKey('');
        } else if (provider === 'ollama') {
          setOllamaConnected(true);
          setOllamaMaskedKey(data.config.ollama.apiKeyMasked || null);
          setOllamaKey('');
        } else if (provider === 'higgsfield') {
          setHfConnected(true);
          setHfMaskedKey(data.config.higgsfield.apiKeyMasked || null);
          setHfKey('');
        } else if (provider === 'composio') {
          setComposioConnected(true);
          setComposioMaskedKey(data.config.composio.apiKeyMasked || null);
          setComposioKey('');
        }
      }
    } catch {
      const fail = { success: false, message: 'Connection test failed' };
      if (provider === 'gemini') setTestResultGemini(fail);
      if (provider === 'ollama') setTestResultOllama(fail);
      if (provider === 'higgsfield') setTestResultHf(fail);
      if (provider === 'composio') setTestResultComposio(fail);
    } finally {
      setTestingProvider(null);
    }
  };

  // Save single provider key
  const handleSaveKey = async (provider: AiProviderId) => {
    setSavingKeyProvider(provider);
    const providerName =
      provider === 'gemini'
        ? 'Google Gemini (Direct)'
        : provider === 'ollama'
        ? 'Ollama Cloud'
        : provider === 'higgsfield'
        ? 'Higgsfield AI'
        : 'Composio (Gemini and Veo)';

    try {
      const payload: Record<string, any> = {};
      if (provider === 'gemini') {
        if (!geminiKey.trim() && !geminiConnected) {
          toast({
            title: 'Key required',
            description: 'Paste a Google Gemini API key first.',
            variant: 'destructive',
          });
          setSavingKeyProvider(null);
          return;
        }
        if (geminiKey.trim()) payload.geminiApiKey = geminiKey.trim();
        payload.geminiTextModel = geminiTextModel.trim();
        payload.geminiDraftModel = geminiDraftModel.trim();
        payload.geminiImageModel = geminiImageModel.trim();
      } else if (provider === 'ollama') {
        if (!ollamaKey.trim() && !ollamaConnected) {
          toast({
            title: 'Key required',
            description: 'Paste an Ollama Cloud API key first.',
            variant: 'destructive',
          });
          setSavingKeyProvider(null);
          return;
        }
        if (ollamaKey.trim()) payload.ollamaApiKey = ollamaKey.trim();
        payload.ollamaBaseUrl = ollamaBaseUrl.trim();
        payload.ollamaModel = ollamaModel.trim();
      } else if (provider === 'higgsfield') {
        if (!hfKey.trim() && !hfConnected) {
          toast({
            title: 'Key required',
            description: 'Paste Higgsfield credentials or secret key first.',
            variant: 'destructive',
          });
          setSavingKeyProvider(null);
          return;
        }
        if (hfKey.trim()) payload.higgsfieldKey = hfKey.trim();
      } else if (provider === 'composio') {
        if (!composioKey.trim() && !composioConnected) {
          toast({
            title: 'Key required',
            description: 'Paste a Composio API key first.',
            variant: 'destructive',
          });
          setSavingKeyProvider(null);
          return;
        }
        if (composioKey.trim()) payload.composioApiKey = composioKey.trim();
      }

      const res = await fetch('/api/settings/ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();

      if (data.success && data.config) {
        toast({
          title: 'Success',
          description: `${providerName} key saved`,
        });

        if (provider === 'gemini') {
          const freshKey = geminiKey.trim();
          setGeminiConnected(true);
          setGeminiMaskedKey(data.config.gemini?.apiKeyMasked || null);
          setGeminiKey('');
          setTestResultGemini(null);
          savedStateRef.current.geminiTextModel = geminiTextModel;
          savedStateRef.current.geminiDraftModel = geminiDraftModel;
          savedStateRef.current.geminiImageModel = geminiImageModel;
          void fetchGeminiModels({ apiKey: freshKey || undefined, refresh: true });
        } else if (provider === 'ollama') {
          setOllamaConnected(true);
          setOllamaMaskedKey(data.config.ollama.apiKeyMasked || null);
          setOllamaKey('');
          setTestResultOllama(null);
        } else if (provider === 'higgsfield') {
          setHfConnected(true);
          setHfMaskedKey(data.config.higgsfield.apiKeyMasked || null);
          setHfKey('');
          setTestResultHf(null);
        } else if (provider === 'composio') {
          setComposioConnected(true);
          setComposioMaskedKey(data.config.composio.apiKeyMasked || null);
          setComposioKey('');
          setTestResultComposio(null);
        }
      } else {
        toast({
          title: 'Save failed',
          description: data.error || 'Failed to save provider key',
          variant: 'destructive',
        });
      }
    } catch (err: any) {
      toast({
        title: 'Error',
        description: err?.message || 'Failed to communicate with server',
        variant: 'destructive',
      });
    } finally {
      setSavingKeyProvider(null);
    }
  };

  // Disconnect single provider
  const handleDisconnect = async (provider: AiProviderId) => {
    const providerName =
      provider === 'gemini'
        ? 'Google Gemini (Direct)'
        : provider === 'ollama'
        ? 'Ollama Cloud'
        : provider === 'higgsfield'
        ? 'Higgsfield AI'
        : 'Composio (Gemini and Veo)';

    setDisconnectingProvider(provider);
    try {
      const res = await fetch(`/api/settings/ai?provider=${provider}`, {
        method: 'DELETE',
      });
      const data = await res.json();

      if (data.success) {
        toast({
          title: 'Disconnected',
          description: `${providerName} disconnected`,
        });

        if (provider === 'gemini') {
          setGeminiConnected(false);
          setGeminiMaskedKey(null);
          setGeminiKey('');
          setTestResultGemini(null);
          setGeminiModelsMeta(null);
          setGeminiModelsError(null);
        } else if (provider === 'ollama') {
          setOllamaConnected(false);
          setOllamaMaskedKey(null);
          setOllamaKey('');
          setTestResultOllama(null);
        } else if (provider === 'higgsfield') {
          setHfConnected(false);
          setHfMaskedKey(null);
          setHfKey('');
          setTestResultHf(null);
        } else if (provider === 'composio') {
          setComposioConnected(false);
          setComposioMaskedKey(null);
          setComposioKey('');
          setTestResultComposio(null);
        }

        // Move any task using this provider to its built-in engine and mark dirty
        let newReel = reelProvider;
        let newSlide = slideProvider;
        let newText = textProvider;
        let changed = false;

        if (provider === 'gemini' && newReel === 'gemini') {
          newReel = 'local_motion';
          changed = true;
        }
        if (provider === 'higgsfield' && newReel === 'higgsfield') {
          newReel = 'local_motion';
          changed = true;
        }
        if (provider === 'composio' && newReel === 'composio_gemini') {
          newReel = 'local_motion';
          changed = true;
        }

        if (provider === 'gemini' && newSlide === 'gemini') {
          newSlide = 'og_typography';
          changed = true;
        }
        if (provider === 'composio' && newSlide === 'composio_gemini') {
          newSlide = 'og_typography';
          changed = true;
        }
        if (provider === 'higgsfield' && newSlide === 'higgsfield') {
          newSlide = 'og_typography';
          changed = true;
        }

        if (provider === 'gemini' && newText === 'gemini') {
          newText = 'auto';
          changed = true;
        }
        if (provider === 'ollama' && newText === 'ollama') {
          newText = 'auto';
          changed = true;
        }
        if (provider === 'composio' && newText === 'composio_gemini') {
          newText = 'auto';
          changed = true;
        }

        if (changed) {
          setReelProvider(newReel);
          setSlideProvider(newSlide);
          setTextProvider(newText);
          setIsDirty(true);
        }
      } else {
        toast({
          title: 'Disconnect failed',
          description: data.error || 'Failed to disconnect provider',
          variant: 'destructive',
        });
      }
    } catch (err: any) {
      toast({
        title: 'Error',
        description: err?.message || 'Failed to disconnect provider',
        variant: 'destructive',
      });
    } finally {
      setDisconnectingProvider(null);
    }
  };

  // Sticky save bar: save changes
  const handleSaveRoutingAndConfig = async () => {
    setSavingRouting(true);
    try {
      const payload = {
        reelProvider,
        slideProvider,
        textProvider,
        ollamaBaseUrl: ollamaBaseUrl.trim(),
        ollamaModel: ollamaModel.trim(),
        geminiTextModel: geminiTextModel.trim(),
        geminiDraftModel: geminiDraftModel.trim(),
        geminiImageModel: geminiImageModel.trim(),
      };

      const res = await fetch('/api/settings/ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();

      if (data.success) {
        toast({
          title: 'Saved',
          description: 'Configuration and routing saved',
        });

        savedStateRef.current = {
          reelProvider,
          slideProvider,
          textProvider,
          ollamaBaseUrl,
          ollamaModel,
          geminiTextModel,
          geminiDraftModel,
          geminiImageModel,
        };
        setIsDirty(false);
      } else {
        toast({
          title: 'Save failed',
          description: data.error || 'Failed to save configuration',
          variant: 'destructive',
        });
      }
    } catch (err: any) {
      toast({
        title: 'Error',
        description: err?.message || 'Network error saving configuration',
        variant: 'destructive',
      });
    } finally {
      setSavingRouting(false);
    }
  };

  // Sticky save bar: discard
  const handleDiscard = () => {
    const saved = savedStateRef.current;
    setReelProvider(saved.reelProvider);
    setSlideProvider(saved.slideProvider);
    setTextProvider(saved.textProvider);
    setOllamaBaseUrl(saved.ollamaBaseUrl);
    setOllamaModel(saved.ollamaModel);
    setGeminiTextModel(saved.geminiTextModel);
    setGeminiDraftModel(saved.geminiDraftModel);
    setGeminiImageModel(saved.geminiImageModel);
    setIsDirty(false);
  };

  // Locked routing option click handler
  const handleLockedOptionClick = (
    neededProvider: AiProviderId,
    neededProviderName: string
  ) => {
    setOpenProvider(neededProvider);
    toast({
      title: 'Provider locked',
      description: `Connect ${neededProviderName} to use this engine`,
    });
    setTimeout(() => {
      const row = document.getElementById(`provider-row-${neededProvider}`);
      row?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 50);
  };

  const connectedCount = [
    geminiConnected,
    ollamaConnected,
    hfConnected,
    composioConnected,
  ].filter(Boolean).length;

  // Loading skeleton state
  if (loading) {
    return (
      <div className="space-y-4 animate-pulse" aria-busy="true" aria-label="Loading AI providers">
        <div className="flex items-center justify-between py-2">
          <div className="space-y-2">
            <div className="h-7 w-48 border-2 border-border bg-muted" />
            <div className="h-4 w-72 border-2 border-border bg-muted" />
          </div>
          <div className="h-8 w-32 border-2 border-border bg-muted" />
        </div>
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-20 border-2 border-border bg-muted" />
        ))}
        <div className="h-48 border-2 border-border bg-muted mt-8" />
      </div>
    );
  }

  // Error state
  if (fetchError) {
    return (
      <div className="border-2 border-[var(--bad)] bg-card p-6 space-y-4">
        <div className="flex items-center gap-2 text-[var(--bad)] font-sans font-bold text-base">
          <AlertCircle className="h-5 w-5" />
          <span>Failed to load AI providers</span>
        </div>
        <p className="font-mono text-xs text-muted-foreground">{fetchError}</p>
        <button
          type="button"
          onClick={fetchConfig}
          className="font-sans font-bold text-sm px-4 py-2 border-2 border-border bg-card text-foreground cursor-pointer shadow-[3px_3px_0_0_var(--border)] active:translate-x-[2px] active:translate-y-[2px]"
        >
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* 1. Header row */}
      <div className="flex items-end gap-4 flex-wrap justify-between pb-2">
        <div>
          <h2 className="text-2xl font-extrabold tracking-tight font-sans text-foreground leading-tight">
            AI providers
          </h2>
          <p className="text-sm text-[var(--dim)] mt-0.5 font-sans">
            Connect the engines Regardless can use. Open a provider to add its key.
          </p>
        </div>

        <div className="flex items-center gap-3.5 flex-wrap">
          <Meter connectedCount={connectedCount} total={4} />

          <StatusTag
            label={`${connectedCount} of 4 connected`}
            variant={connectedCount > 0 ? 'on' : 'off'}
          />

          <button
            type="button"
            onClick={fetchConfig}
            className="font-sans font-bold text-[13px] px-[11px] py-[5px] border-2 border-border bg-card text-foreground cursor-pointer shadow-[3px_3px_0_0_var(--border)] active:translate-x-[2px] active:translate-y-[2px] active:shadow-[1px_1px_0_0_var(--border)] inline-flex items-center gap-1.5 hover:bg-muted focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2 transition-transform"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* 2. Provider rows (one open at a time) */}
      <div className="space-y-4">
        {/* Google Gemini (Direct) */}
        <ProviderRow
          id="gemini"
          name="Google Gemini (Direct)"
          desc="Direct Gemini API key with live Google model discovery per task"
          tags={['Chat & Thinking', 'Drafting', 'Slide Images']}
          connected={geminiConnected}
          isOpen={openProvider === 'gemini'}
          onToggle={() =>
            setOpenProvider(openProvider === 'gemini' ? null : 'gemini')
          }
          maskedKey={geminiMaskedKey}
          keyInput={geminiKey}
          onKeyInputChange={setGeminiKey}
          keyLabel="Google Gemini API key"
          keyPlaceholder={
            geminiConnected
              ? 'Paste a new key to replace the active one'
              : 'AIza...'
          }
          docsUrl="https://aistudio.google.com/apikey"
          docsUrlLabel="aistudio.google.com/apikey"
          steps={[
            'Open Google AI Studio and sign in with your Google account.',
            'Click Create API key (Free Tier needs no billing card for Flash models).',
            'Paste your key here and click Test connection to fetch live models.',
            'Choose different Gemini models below for Chat, Drafting, and Slides.',
          ]}
          geminiTextModel={geminiTextModel}
          onGeminiTextModelChange={(val) => {
            setGeminiTextModel(val);
            checkDirty(
              reelProvider,
              slideProvider,
              textProvider,
              ollamaBaseUrl,
              ollamaModel,
              val,
              geminiDraftModel,
              geminiImageModel
            );
          }}
          geminiDraftModel={geminiDraftModel}
          onGeminiDraftModelChange={(val) => {
            setGeminiDraftModel(val);
            checkDirty(
              reelProvider,
              slideProvider,
              textProvider,
              ollamaBaseUrl,
              ollamaModel,
              geminiTextModel,
              val,
              geminiImageModel
            );
          }}
          geminiImageModel={geminiImageModel}
          onGeminiImageModelChange={(val) => {
            setGeminiImageModel(val);
            checkDirty(
              reelProvider,
              slideProvider,
              textProvider,
              ollamaBaseUrl,
              ollamaModel,
              geminiTextModel,
              geminiDraftModel,
              val
            );
          }}
          geminiTextModelOptions={geminiTextModels}
          geminiImageModelOptions={geminiImageModels}
          loadingModels={loadingGeminiModels}
          modelsMetaText={geminiModelsMeta}
          modelsError={geminiModelsError}
          onRefreshModels={() =>
            fetchGeminiModels({
              apiKey: geminiKey.trim() || undefined,
              refresh: true,
            })
          }
          onTest={() => handleTestProvider('gemini')}
          testing={testingProvider === 'gemini'}
          testResult={testResultGemini}
          onSaveKey={() => handleSaveKey('gemini')}
          savingKey={savingKeyProvider === 'gemini'}
          onDisconnect={() => handleDisconnect('gemini')}
          disconnecting={disconnectingProvider === 'gemini'}
        />

        {/* Ollama Cloud */}
        <ProviderRow
          id="ollama"
          name="Ollama Cloud"
          desc="Text and idea generation, chat streaming"
          tags={['Ideation', 'Post copy', 'Streaming chat']}
          connected={ollamaConnected}
          isOpen={openProvider === 'ollama'}
          onToggle={() =>
            setOpenProvider(openProvider === 'ollama' ? null : 'ollama')
          }
          maskedKey={ollamaMaskedKey}
          keyInput={ollamaKey}
          onKeyInputChange={setOllamaKey}
          keyLabel="Ollama Cloud API key"
          keyPlaceholder={
            ollamaConnected
              ? 'Paste a new key to replace the active one'
              : 'ollama_api_...'
          }
          docsUrl="https://ollama.com/settings/keys"
          docsUrlLabel="ollama.com/settings/keys"
          steps={[
            'Sign in at ollama.com, or create a free account.',
            'Open Account settings, then API keys.',
            'Copy your Cloud API key and paste it into the field.',
            'The cloud model defaults to gemma4:31b (Google Gemma 4 31B).',
          ]}
          baseUrl={ollamaBaseUrl}
          onBaseUrlChange={(val) => {
            setOllamaBaseUrl(val);
            checkDirty(reelProvider, slideProvider, textProvider, val, ollamaModel);
          }}
          model={ollamaModel}
          onModelChange={(val) => {
            setOllamaModel(val);
            checkDirty(reelProvider, slideProvider, textProvider, ollamaBaseUrl, val);
          }}
          modelOptions={OLLAMA_CLOUD_MODELS}
          onTest={() => handleTestProvider('ollama')}
          testing={testingProvider === 'ollama'}
          testResult={testResultOllama}
          onSaveKey={() => handleSaveKey('ollama')}
          savingKey={savingKeyProvider === 'ollama'}
          onDisconnect={() => handleDisconnect('ollama')}
          disconnecting={disconnectingProvider === 'ollama'}
        />

        {/* Higgsfield AI */}
        <ProviderRow
          id="higgsfield"
          name="Higgsfield AI"
          desc="Cinema-grade video reels and slide visuals"
          tags={['Seedance 2.5 Reels', 'Soul Text2Image', '9:16 video']}
          connected={hfConnected}
          isOpen={openProvider === 'higgsfield'}
          onToggle={() =>
            setOpenProvider(openProvider === 'higgsfield' ? null : 'higgsfield')
          }
          maskedKey={hfMaskedKey}
          keyInput={hfKey}
          onKeyInputChange={setHfKey}
          keyLabel="Higgsfield credentials or key"
          keyPlaceholder="hf_credentials_..."
          docsUrl="https://cloud.higgsfield.ai"
          docsUrlLabel="cloud.higgsfield.ai"
          steps={[
            'Log in to the Higgsfield console at cloud.higgsfield.ai.',
            'Open Developer, then API credentials.',
            'Generate a new secret key and paste it above.',
            'It powers 9:16 cinematic reels and high-fidelity slide graphics.',
          ]}
          onTest={() => handleTestProvider('higgsfield')}
          testing={testingProvider === 'higgsfield'}
          testResult={testResultHf}
          onSaveKey={() => handleSaveKey('higgsfield')}
          savingKey={savingKeyProvider === 'higgsfield'}
          onDisconnect={() => handleDisconnect('higgsfield')}
          disconnecting={disconnectingProvider === 'higgsfield'}
        />

        {/* Composio (Gemini and Veo) */}
        <ProviderRow
          id="composio"
          name="Composio (Gemini and Veo)"
          desc="Gemini Flash, Flash Image and Google Veo"
          tags={['Gemini 2.5 Flash', 'Gemini Flash Image', 'Google Veo video']}
          connected={composioConnected}
          isOpen={openProvider === 'composio'}
          onToggle={() =>
            setOpenProvider(openProvider === 'composio' ? null : 'composio')
          }
          maskedKey={composioMaskedKey}
          keyInput={composioKey}
          onKeyInputChange={setComposioKey}
          keyLabel="Composio API key"
          keyPlaceholder="comp_api_..."
          docsUrl="https://app.composio.dev/settings"
          docsUrlLabel="app.composio.dev/settings"
          steps={[
            'Log in to your Composio dashboard at app.composio.dev.',
            'Go to Settings, then API keys, and copy your project key.',
            'Or use the button below to authorize with Composio OAuth.',
            'It enables Gemini 2.5 Flash ideation, typography images and Veo video.',
          ]}
          onTest={() => handleTestProvider('composio')}
          testing={testingProvider === 'composio'}
          testResult={testResultComposio}
          onSaveKey={() => handleSaveKey('composio')}
          savingKey={savingKeyProvider === 'composio'}
          onDisconnect={() => handleDisconnect('composio')}
          disconnecting={disconnectingProvider === 'composio'}
        />
      </div>

      {/* 3. Task routing section */}
      <div className="mt-10 space-y-7">
        <div>
          <h2 className="text-2xl font-extrabold tracking-tight font-sans text-foreground leading-tight">
            Task routing
          </h2>
          <p className="text-sm text-[var(--dim)] mt-0.5 font-sans">
            Choose one engine for each generation task. Engines that need a key stay locked until you connect them.
          </p>
        </div>

        {/* Group 1: Reels and video engine */}
        <div className="space-y-3">
          <h3 className="text-base font-extrabold font-sans text-foreground flex items-center gap-2.5">
            <span className="text-primary">
              <Video className="h-5 w-5" />
            </span>
            <span>Reels and video engine</span>
          </h3>
          <div
            className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4"
            role="radiogroup"
            aria-label="Reels and video engine"
          >
            <RoutingOption
              id="v0"
              name="Google Gemini Omni"
              tag="gemini-omni-1.2-flash"
              desc="Direct Google AI Studio video generation via Gemini Omni 1.2 Flash."
              isReady={geminiConnected}
              isSelected={reelProvider === 'gemini'}
              isLocked={!geminiConnected}
              onSelect={() => {
                setReelProvider('gemini');
                checkDirty('gemini', slideProvider, textProvider, ollamaBaseUrl, ollamaModel);
              }}
              onLockedClick={() => handleLockedOptionClick('gemini', 'Google Gemini')}
            />

            <RoutingOption
              id="v1"
              name="Higgsfield AI"
              tag="Cinematic"
              desc="Seedance 2.5 text-to-video. Cinema-grade photoreal 9:16 motion visuals."
              isReady={hfConnected}
              isSelected={reelProvider === 'higgsfield'}
              isLocked={!hfConnected}
              onSelect={() => {
                setReelProvider('higgsfield');
                checkDirty('higgsfield', slideProvider, textProvider, ollamaBaseUrl, ollamaModel);
              }}
              onLockedClick={() => handleLockedOptionClick('higgsfield', 'Higgsfield AI')}
            />

            <RoutingOption
              id="v2"
              name="Composio Google Veo"
              tag="Veo engine"
              desc="Google Veo cinematic video generation via Composio."
              isReady={composioConnected}
              isSelected={reelProvider === 'composio_gemini'}
              isLocked={!composioConnected}
              onSelect={() => {
                setReelProvider('composio_gemini');
                checkDirty('composio_gemini', slideProvider, textProvider, ollamaBaseUrl, ollamaModel);
              }}
              onLockedClick={() =>
                handleLockedOptionClick('composio', 'Composio (Gemini and Veo)')
              }
            />

            <RoutingOption
              id="v3"
              name="Local Motion Canvas"
              tag="1080p HD + AI Voice"
              desc="1080p animated motion graphics with smooth transitions and Gemini AI voiceover."
              isReady={true}
              isSelected={reelProvider === 'local_motion'}
              isLocked={false}
              onSelect={() => {
                setReelProvider('local_motion');
                checkDirty('local_motion', slideProvider, textProvider, ollamaBaseUrl, ollamaModel);
              }}
              onLockedClick={() => {}}
            />
          </div>
        </div>

        {/* Group 2: Images for carousel slides */}
        <div className="space-y-3">
          <h3 className="text-base font-extrabold font-sans text-foreground flex items-center gap-2.5">
            <span className="text-primary">
              <ImageIcon className="h-5 w-5" />
            </span>
            <span>Images for carousel slides</span>
          </h3>
          <div
            className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4"
            role="radiogroup"
            aria-label="Images for carousel slides"
          >
            <RoutingOption
              id="i0"
              name="Google Gemini (Direct)"
              tag={geminiImageModel}
              desc="Direct Gemini image or Imagen generation using your Google AI Studio key."
              isReady={geminiConnected}
              isSelected={slideProvider === 'gemini'}
              isLocked={!geminiConnected}
              onSelect={() => {
                setSlideProvider('gemini');
                checkDirty(reelProvider, 'gemini', textProvider, ollamaBaseUrl, ollamaModel);
              }}
              onLockedClick={() =>
                handleLockedOptionClick('gemini', 'Google Gemini (Direct)')
              }
            />

            <RoutingOption
              id="i1"
              name="Composio Google Gemini"
              tag="Gemini image"
              desc="Gemini 2.5 Flash Image via Composio. Visual compositions for tech slides."
              isReady={composioConnected}
              isSelected={slideProvider === 'composio_gemini'}
              isLocked={!composioConnected}
              onSelect={() => {
                setSlideProvider('composio_gemini');
                checkDirty(reelProvider, 'composio_gemini', textProvider, ollamaBaseUrl, ollamaModel);
              }}
              onLockedClick={() =>
                handleLockedOptionClick('composio', 'Composio (Gemini and Veo)')
              }
            />

            <RoutingOption
              id="i2"
              name="Higgsfield AI"
              tag="Soul Text2Image"
              desc="Soul Text2Image generation. Hyper-detailed editorial social graphics."
              isReady={hfConnected}
              isSelected={slideProvider === 'higgsfield'}
              isLocked={!hfConnected}
              onSelect={() => {
                setSlideProvider('higgsfield');
                checkDirty(reelProvider, 'higgsfield', textProvider, ollamaBaseUrl, ollamaModel);
              }}
              onLockedClick={() => handleLockedOptionClick('higgsfield', 'Higgsfield AI')}
            />

            <RoutingOption
              id="i3"
              name="Typography OG Engine"
              tag="Programmatic"
              desc="High-contrast branded typography cards with sharp editorial aesthetics."
              isReady={true}
              isSelected={slideProvider === 'og_typography'}
              isLocked={false}
              onSelect={() => {
                setSlideProvider('og_typography');
                checkDirty(reelProvider, 'og_typography', textProvider, ollamaBaseUrl, ollamaModel);
              }}
              onLockedClick={() => {}}
            />
          </div>
        </div>

        {/* Group 3: Text, post copy and ideation chat */}
        <div className="space-y-3">
          <h3 className="text-base font-extrabold font-sans text-foreground flex items-center gap-2.5">
            <span className="text-primary">
              <MessageSquare className="h-5 w-5" />
            </span>
            <span>Text, post copy and ideation chat</span>
          </h3>
          <div
            className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4"
            role="radiogroup"
            aria-label="Text, post copy and ideation chat"
          >
            <RoutingOption
              id="t0"
              name="Google Gemini (Direct)"
              tag={geminiTextModel}
              desc="Direct streaming chat, suggestions and copy drafting via Google AI Studio."
              isReady={geminiConnected}
              isSelected={textProvider === 'gemini'}
              isLocked={!geminiConnected}
              onSelect={() => {
                setTextProvider('gemini');
                checkDirty(reelProvider, slideProvider, 'gemini', ollamaBaseUrl, ollamaModel);
              }}
              onLockedClick={() =>
                handleLockedOptionClick('gemini', 'Google Gemini (Direct)')
              }
            />

            <RoutingOption
              id="t1"
              name="Ollama Cloud"
              tag="Gemma 4 (31B)"
              desc="Google Gemma 4 31B parameter model via Ollama Cloud API key."
              isReady={ollamaConnected}
              isSelected={textProvider === 'ollama'}
              isLocked={!ollamaConnected}
              onSelect={() => {
                setTextProvider('ollama');
                checkDirty(reelProvider, slideProvider, 'ollama', ollamaBaseUrl, ollamaModel);
              }}
              onLockedClick={() => handleLockedOptionClick('ollama', 'Ollama Cloud')}
            />

            <RoutingOption
              id="t2"
              name="Composio Google Gemini"
              tag="Gemini 2.5 Flash"
              desc="Advanced multimodal reasoning and long-context drafting via Composio."
              isReady={composioConnected}
              isSelected={textProvider === 'composio_gemini'}
              isLocked={!composioConnected}
              onSelect={() => {
                setTextProvider('composio_gemini');
                checkDirty(reelProvider, slideProvider, 'composio_gemini', ollamaBaseUrl, ollamaModel);
              }}
              onLockedClick={() =>
                handleLockedOptionClick('composio', 'Composio (Gemini and Veo)')
              }
            />

            <RoutingOption
              id="t3"
              name="Smart Hybrid Auto"
              tag="Auto fallback"
              desc="Tries connected engines in priority order and falls back automatically."
              isReady={true}
              isSelected={textProvider === 'auto'}
              isLocked={false}
              onSelect={() => {
                setTextProvider('auto');
                checkDirty(reelProvider, slideProvider, 'auto', ollamaBaseUrl, ollamaModel);
              }}
              onLockedClick={() => {}}
            />
          </div>
        </div>
      </div>

      {/* 4. Security note box */}
      <div className="border-2 border-border bg-card p-3.5 sm:p-4 flex gap-3.5 mt-2">
        <span className="text-primary shrink-0">
          <Shield className="h-5 w-5 stroke-[2.2]" />
        </span>
        <div className="text-sm font-sans space-y-1">
          <b className="font-bold text-foreground">Security and API protection</b>
          <ul className="list-disc pl-4.5 text-[var(--dim)] space-y-1">
            <li>API keys and credentials are encrypted at rest and never shared or logged.</li>
            <li>Each generation request uses the engine you chose for that task.</li>
            <li>You can change, test or revoke any connection from this page.</li>
          </ul>
        </div>
      </div>

      {/* 5. Sticky Save Bar for Routing & Configuration */}
      <SaveBar
        isDirty={isDirty}
        saving={savingRouting}
        onDiscard={handleDiscard}
        onSave={handleSaveRoutingAndConfig}
      />
    </div>
  );
}
