import crypto from 'crypto';
import {
  buildGeminiImagePrompt,
  buildRemoteReelPrompt,
  CreativeDirection,
  SlideAspectRatio,
  SlideTypographyData,
} from '@/lib/creative-direction';
import { withTransientRetry } from '@/lib/async-utils';
import { saveAssetFile } from '@/lib/storage/local-storage';

export const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta';
export const DEFAULT_GEMINI_TEXT_MODEL = 'gemini-3.5-flash-lite';
export const DEFAULT_GEMINI_DRAFT_MODEL = 'gemini-3.5-flash-lite';
export const DEFAULT_GEMINI_IMAGE_MODEL = 'gemini-nano-banana-2.1';
export const DEFAULT_GEMINI_VIDEO_MODEL = 'gemini-omni-1.2-flash';
export const DEFAULT_GEMINI_TTS_MODELS = [
  'gemini-3.8-flash-lite-tts',
  'gemini-3.8-flash-tts',
  'gemini-2.5-flash-preview-tts',
] as const;
export const GEMINI_MODELS_CACHE_TTL_MS = 30 * 60 * 1000;

export interface GeminiModelOption {
  value: string;
  label: string;
  displayName: string;
  description: string;
  inputTokenLimit?: number;
  outputTokenLimit?: number;
  thinking: boolean;
  apiMode: 'generateContent' | 'predict';
  category: 'text' | 'image';
  recommended?: boolean;
}

export interface GeminiModelCatalog {
  textModels: GeminiModelOption[];
  imageModels: GeminiModelOption[];
  totalCount: number;
  fetchedAt: string;
  cached: boolean;
}

export interface GeminiChatMessage {
  role: string;
  content: string;
}

export const FALLBACK_GEMINI_TEXT_MODELS: GeminiModelOption[] = [
  {
    value: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash-Lite',
    displayName: 'Gemini 3.5 Flash-Lite',
    description: 'Fastest, most cost-effective 3.5 model for high-throughput execution.',
    inputTokenLimit: 1048576,
    outputTokenLimit: 65536,
    thinking: false,
    apiMode: 'generateContent',
    category: 'text',
    recommended: true,
  },
  {
    value: 'gemini-3.8-flash',
    label: 'Gemini 3.8 Flash (Thinking)',
    displayName: 'Gemini 3.8 Flash',
    description: 'Latest Flash flagship for agents, chat streaming, and complex workflows.',
    inputTokenLimit: 1048576,
    outputTokenLimit: 65536,
    thinking: true,
    apiMode: 'generateContent',
    category: 'text',
  },
  {
    value: 'gemini-3.6-flash',
    label: 'Gemini 3.6 Flash (Thinking)',
    displayName: 'Gemini 3.6 Flash',
    description: 'Balanced speed and multimodal reasoning across agentic and drafting tasks.',
    inputTokenLimit: 1048576,
    outputTokenLimit: 65536,
    thinking: true,
    apiMode: 'generateContent',
    category: 'text',
  },
  {
    value: 'gemini-3.1-flash-lite',
    label: 'Gemini 3.1 Flash-Lite',
    displayName: 'Gemini 3.1 Flash-Lite',
    description: 'High-efficiency frontier performance at a fraction of the cost.',
    inputTokenLimit: 1048576,
    outputTokenLimit: 65536,
    thinking: false,
    apiMode: 'generateContent',
    category: 'text',
  },
  {
    value: 'gemini-3-flash-preview',
    label: 'Gemini 3 Flash (Thinking)',
    displayName: 'Gemini 3 Flash',
    description: 'Frontier-class performance rivaling larger models at low latency.',
    inputTokenLimit: 1048576,
    outputTokenLimit: 65536,
    thinking: true,
    apiMode: 'generateContent',
    category: 'text',
  },
  {
    value: 'gemini-2.5-flash-lite',
    label: 'Gemini 2.5 Flash-Lite',
    displayName: 'Gemini 2.5 Flash-Lite',
    description: 'The fastest and most budget-friendly multimodal model in the 2.5 family.',
    inputTokenLimit: 1048576,
    outputTokenLimit: 65536,
    thinking: false,
    apiMode: 'generateContent',
    category: 'text',
  },
];

export const FALLBACK_GEMINI_IMAGE_MODELS: GeminiModelOption[] = [
  {
    value: 'gemini-nano-banana-2.1',
    label: 'Nano Banana 2.1',
    displayName: 'Nano Banana 2.1',
    description: 'High-efficiency image generation with improved typography and visual quality.',
    thinking: false,
    apiMode: 'generateContent',
    category: 'image',
    recommended: true,
  },
  {
    value: 'gemini-3.1-flash-image',
    label: 'Nano Banana 2 — Gemini 3.1 Flash Image',
    displayName: 'Nano Banana 2 (Gemini 3.1 Flash Image)',
    description: 'Production-scale visual creation combining Gemini 3 intelligence with speed.',
    thinking: false,
    apiMode: 'generateContent',
    category: 'image',
  },
  {
    value: 'gemini-3.1-flash-lite-image',
    label: 'Nano Banana 2 Lite — Gemini 3.1 Flash-Lite Image',
    displayName: 'Nano Banana 2 Lite',
    description: 'Fastest and cheapest Gemini image model for high-velocity slide rendering.',
    thinking: false,
    apiMode: 'generateContent',
    category: 'image',
  },
  {
    value: 'gemini-3-pro-image',
    label: 'Nano Banana Pro — Gemini 3 Pro Image',
    displayName: 'Nano Banana Pro',
    description: 'Studio-quality 4K visuals, complex layouts, and precise text rendering.',
    thinking: false,
    apiMode: 'generateContent',
    category: 'image',
  },
  {
    value: 'gemini-2.5-flash-image',
    label: 'Nano Banana — Gemini 2.5 Flash Image',
    displayName: 'Nano Banana (Gemini 2.5 Flash Image)',
    description: 'Native image generation and editing designed for fast creative workflows.',
    thinking: false,
    apiMode: 'generateContent',
    category: 'image',
  },
];

interface GeminiCacheEntry {
  catalog: Omit<GeminiModelCatalog, 'cached'>;
  timestamp: number;
}

type GlobalWithGeminiCache = typeof globalThis & {
  __regardlessGeminiModelsCache?: Map<string, GeminiCacheEntry>;
};

function getGeminiModelsCache(): Map<string, GeminiCacheEntry> {
  const g = globalThis as GlobalWithGeminiCache;
  if (!g.__regardlessGeminiModelsCache) {
    g.__regardlessGeminiModelsCache = new Map<string, GeminiCacheEntry>();
  }
  return g.__regardlessGeminiModelsCache;
}

const GEMINI_MODELS_CACHE_VERSION = 'v2';

function hashApiKey(apiKey: string): string {
  return crypto
    .createHash('sha256')
    .update(`${GEMINI_MODELS_CACHE_VERSION}:${apiKey}`)
    .digest('hex');
}

/**
 * Clears the in-memory Gemini model discovery cache (intended for unit tests).
 */
export function clearGeminiModelsCache(): void {
  getGeminiModelsCache().clear();
}

function formatTokenCount(tokens?: number): string {
  if (!tokens || tokens <= 0) return '';
  if (tokens >= 1000000) return `${Math.round(tokens / 100000) / 10}M ctx`.replace('.0M', 'M');
  if (tokens >= 1000) return `${Math.round(tokens / 1000)}K ctx`;
  return `${tokens} ctx`;
}

function normalizeModelId(rawName: string): string {
  return rawName.replace(/^models\//, '').trim();
}

function isExcludedTextModel(id: string): boolean {
  const lower = id.toLowerCase();
  if (lower === 'gemini-2.5-flash-lite') return false;
  const excludedTokens = [
    'gemini-2.5-flash',
    'gemini-2.5-pro',
    'gemini-2.0-',
    'gemini-1.5-',
    'gemini-1.0',
    'gemini-pro-vision',
    'transcribe',
    'omni',
    'nano-banana',
    'genie',
    'lyria',
    'decision',
    'antigravity',
    'embedding',
    'aqa',
    'bisect',
    'tts',
    'audio',
    'live',
    'native-audio',
    'robotics',
    'computer-use',
    'deep-research',
    'veo',
    'imagen',
    '-image',
    'image-generation',
  ];
  return excludedTokens.some((tok) => lower.includes(tok));
}

function textPriorityScore(id: string): number {
  const lower = id.toLowerCase();
  let score = 0;
  if (lower === 'gemini-3.5-flash-lite') score += 1250;
  else if (lower === 'gemini-3.8-flash') score += 1200;
  else if (lower === 'gemini-3.6-flash') score += 1150;
  else if (lower === 'gemini-3.1-flash-lite') score += 1050;
  else if (lower === 'gemini-3-flash-preview' || lower === 'gemini-3-flash') score += 1040;
  else if (lower.startsWith('gemini-4')) score += 950;
  else if (lower.startsWith('gemini-3.')) score += 900;
  else if (lower.startsWith('gemini-3')) score += 880;
  else if (lower === 'gemini-2.5-flash-lite') score += 850;
  else if (lower === 'gemini-flash-latest') score += 820;
  else if (lower === 'gemini-flash-lite-latest') score += 810;
  else if (lower === 'gemini-pro-latest') score += 800;

  if (lower.includes('flash-lite')) score += 45;
  else if (lower.includes('flash')) score += 50;
  if (lower.includes('preview') || lower.includes('exp')) score -= 40;
  if (lower.includes('-001') || lower.includes('-002')) score -= 10;
  if (lower.includes('latest')) score -= 20;
  return score;
}

function imagePriorityScore(id: string): number {
  const lower = id.toLowerCase();
  if (lower === 'gemini-nano-banana-2.1') return 1200;
  if (lower === 'gemini-3.1-flash-image') return 1150;
  if (lower === 'gemini-3.1-flash-lite-image') return 1100;
  if (lower === 'gemini-3-pro-image') return 1050;
  if (lower === 'gemini-2.5-flash-image') return 1000;
  if (lower.includes('nano-banana')) return 950;
  if (lower.startsWith('gemini-') && lower.includes('image') && !lower.includes('preview')) return 900;
  if (lower.startsWith('gemini-') && lower.includes('image')) return 800;
  if (lower.startsWith('imagen-')) return 400;
  return 500;
}

function supportsThinking(id: string, rawThinking?: unknown): boolean {
  if (typeof rawThinking === 'boolean') return rawThinking;
  const lower = id.toLowerCase();
  return (
    lower.includes('2.5') ||
    lower.includes('gemini-3') ||
    lower.includes('gemini-4') ||
    lower.includes('thinking')
  );
}

function extractGoogleErrorMessage(rawBody: string): string {
  try {
    const parsed = JSON.parse(rawBody);
    if (typeof parsed?.error?.message === 'string') {
      return parsed.error.message;
    }
    if (typeof parsed?.message === 'string') {
      return parsed.message;
    }
  } catch {
    // Raw text fallback
  }
  return rawBody.trim();
}

/**
 * Formats Google Gemini HTTP errors into concise, actionable messages.
 */
export function formatGeminiError(status: number, rawBody: string, model: string): string {
  const detail = extractGoogleErrorMessage(rawBody);
  const lower = detail.toLowerCase();

  if (
    status === 401 ||
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid')
  ) {
    return 'Invalid Google Gemini API key. Check your key in Google AI Studio and try again.';
  }

  if (
    status === 429 &&
    (lower.includes('limit: 0') || lower.includes('free_tier') || lower.includes('free tier'))
  ) {
    return (
      `Model "${model}" is unavailable on the Free Tier (quota limit: 0). ` +
      'Switch to a Flash model (e.g. gemini-3.5-flash-lite) or enable billing on your Google Cloud project.'
    );
  }

  if (status === 429) {
    return `Gemini rate limit or quota exceeded for "${model}". ${detail || 'Wait a moment or switch to a Flash-Lite model.'}`;
  }

  if (status === 403) {
    return (
      `Access denied for Gemini model "${model}" (HTTP 403). ` +
      (detail || 'Verify the Gemini API is enabled and your billing tier supports this model.')
    );
  }

  if (status === 404) {
    return `Gemini model "${model}" was not found or has been deprecated. Refresh models in Settings > AI Providers.`;
  }

  if (status === 503) {
    return (
      `Gemini model "${model}" is temporarily experiencing high demand (HTTP 503). ` +
      'Retry in a moment or switch to another Gemini model (e.g. gemini-3.6-flash or gemini-3.5-flash-lite) in Settings > AI Providers.'
    );
  }

  return detail || `Google Gemini API returned HTTP ${status} for model "${model}".`;
}

/**
 * Fetches available models directly from Google's official Gemini API for the supplied key.
 */
export async function listGeminiModels(
  apiKey: string,
  options: { forceRefresh?: boolean } = {}
): Promise<GeminiModelCatalog> {
  const cleanKey = apiKey.trim();
  if (!cleanKey) {
    throw new Error('Google Gemini API key is required.');
  }

  const cache = getGeminiModelsCache();
  const keyHash = hashApiKey(cleanKey);

  if (!options.forceRefresh) {
    const existing = cache.get(keyHash);
    if (existing && Date.now() - existing.timestamp < GEMINI_MODELS_CACHE_TTL_MS) {
      return {
        ...existing.catalog,
        cached: true,
      };
    }
  }

  const rawModels: any[] = [];
  let pageToken: string | undefined;
  let pagesFetched = 0;

  do {
    const url = new URL(`${GEMINI_API_BASE}/models`);
    url.searchParams.set('pageSize', '200');
    if (pageToken) {
      url.searchParams.set('pageToken', pageToken);
    }

    const res = await fetch(url.toString(), {
      method: 'GET',
      headers: {
        'x-goog-api-key': cleanKey,
      },
      signal: AbortSignal.timeout(10000),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(formatGeminiError(res.status, errText, 'models.list'));
    }

    const data = await res.json();
    if (Array.isArray(data?.models)) {
      rawModels.push(...data.models);
    }
    pageToken = typeof data?.nextPageToken === 'string' && data.nextPageToken ? data.nextPageToken : undefined;
    pagesFetched += 1;
  } while (pageToken && pagesFetched < 3);

  const textModels: GeminiModelOption[] = [];
  const imageModels: GeminiModelOption[] = [];
  const seenText = new Set<string>();
  const seenImage = new Set<string>();

  for (const item of rawModels) {
    const id = normalizeModelId(String(item?.name || item?.baseModelId || ''));
    if (!id) continue;

    const lowerId = id.toLowerCase();
    const methods: string[] = Array.isArray(item?.supportedGenerationMethods)
      ? item.supportedGenerationMethods.map((m: unknown) => String(m))
      : [];
    const displayName = String(item?.displayName || id).trim();
    const description = String(item?.description || '').trim();
    const inputTokenLimit =
      typeof item?.inputTokenLimit === 'number' ? item.inputTokenLimit : undefined;
    const outputTokenLimit =
      typeof item?.outputTokenLimit === 'number' ? item.outputTokenLimit : undefined;

    const isGeminiImage =
      ((lowerId.startsWith('gemini-') && (lowerId.includes('image') || lowerId.includes('nano-banana'))) ||
        lowerId.startsWith('nano-banana')) &&
      methods.includes('generateContent');

    if (isGeminiImage) {
      if (seenImage.has(id)) continue;
      seenImage.add(id);
      imageModels.push({
        value: id,
        label: displayName,
        displayName,
        description,
        inputTokenLimit,
        outputTokenLimit,
        thinking: false,
        apiMode: 'generateContent',
        category: 'image',
        recommended: lowerId === DEFAULT_GEMINI_IMAGE_MODEL,
      });
      continue;
    }

    if (
      lowerId.startsWith('gemini-') &&
      methods.includes('generateContent') &&
      !isExcludedTextModel(id)
    ) {
      if (seenText.has(id)) continue;
      seenText.add(id);
      const isThinking = supportsThinking(id, item?.thinking);
      const ctxBadge = formatTokenCount(inputTokenLimit);
      const suffixParts = [ctxBadge, isThinking ? 'Thinking' : ''].filter(Boolean);
      const label =
        suffixParts.length > 0 ? `${displayName} (${suffixParts.join(' · ')})` : displayName;

      textModels.push({
        value: id,
        label,
        displayName,
        description,
        inputTokenLimit,
        outputTokenLimit,
        thinking: isThinking,
        apiMode: 'generateContent',
        category: 'text',
        recommended: lowerId === DEFAULT_GEMINI_TEXT_MODEL,
      });
    }
  }

  textModels.sort((a, b) => textPriorityScore(b.value) - textPriorityScore(a.value));
  const resolvedImageModels =
    imageModels.length > 0 ? imageModels : FALLBACK_GEMINI_IMAGE_MODELS;
  resolvedImageModels.sort((a, b) => imagePriorityScore(b.value) - imagePriorityScore(a.value));

  const catalogBase: Omit<GeminiModelCatalog, 'cached'> = {
    textModels: textModels.length > 0 ? textModels : FALLBACK_GEMINI_TEXT_MODELS,
    imageModels: resolvedImageModels,
    totalCount: rawModels.length,
    fetchedAt: new Date().toISOString(),
  };

  cache.set(keyHash, {
    catalog: catalogBase,
    timestamp: Date.now(),
  });

  return {
    ...catalogBase,
    cached: false,
  };
}

/**
 * Validates the user's Gemini API key, refreshes the dynamic model list,
 * and runs a 1-token completion check against the chosen model.
 */
export async function testGeminiConnection(
  apiKey: string,
  textModel?: string
): Promise<{
  success: boolean;
  keyValid: boolean;
  modelReady: boolean;
  warning?: boolean;
  latencyMs?: number;
  message: string;
  catalog?: GeminiModelCatalog;
}> {
  const startTime = Date.now();
  let catalog: GeminiModelCatalog;

  try {
    catalog = await listGeminiModels(apiKey, { forceRefresh: true });
  } catch (err: any) {
    return {
      success: false,
      keyValid: false,
      modelReady: false,
      message: err?.message || 'Could not authenticate with Google Gemini API.',
    };
  }

  const targetModel =
    textModel?.trim() || catalog.textModels[0]?.value || DEFAULT_GEMINI_TEXT_MODEL;

  try {
    const probeRes = await fetch(
      `${GEMINI_API_BASE}/models/${encodeURIComponent(targetModel)}:generateContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey.trim(),
        },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: 'ok' }] }],
          generationConfig: { maxOutputTokens: 1, temperature: 0 },
        }),
        signal: AbortSignal.timeout(10000),
      }
    );

    const latencyMs = Date.now() - startTime;
    if (probeRes.ok) {
      return {
        success: true,
        keyValid: true,
        modelReady: true,
        warning: false,
        latencyMs,
        message: `Connected in ${latencyMs}ms. Model "${targetModel}" ready (${catalog.textModels.length} text, ${catalog.imageModels.length} image models loaded).`,
        catalog,
      };
    }

    const rawErr = await probeRes.text().catch(() => '');
    const formatted = formatGeminiError(probeRes.status, rawErr, targetModel);

    if (probeRes.status === 401) {
      return {
        success: false,
        keyValid: false,
        modelReady: false,
        latencyMs,
        message: formatted,
      };
    }

    return {
      success: true,
      keyValid: true,
      modelReady: false,
      warning: true,
      latencyMs,
      message: `API key valid (loaded ${catalog.textModels.length} text & ${catalog.imageModels.length} image models), but "${targetModel}" probe failed: ${formatted}`,
      catalog,
    };
  } catch (err: any) {
    const latencyMs = Date.now() - startTime;
    return {
      success: true,
      keyValid: true,
      modelReady: false,
      warning: true,
      latencyMs,
      message: `API key saved (${catalog.textModels.length} models loaded), but probe timed out: ${err?.message || 'Request failed'}`,
      catalog,
    };
  }
}

function toGeminiPayload(messages: GeminiChatMessage[]): {
  systemInstruction?: { parts: Array<{ text: string }> };
  contents: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }>;
} {
  const systemParts: string[] = [];
  const contents: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> = [];

  for (const msg of messages) {
    const text = String(msg?.content || '');
    if (!text) continue;
    if (msg.role === 'system') {
      systemParts.push(text);
      continue;
    }
    const role: 'user' | 'model' = msg.role === 'assistant' || msg.role === 'model' ? 'model' : 'user';
    const prev = contents[contents.length - 1];
    if (prev && prev.role === role) {
      prev.parts.push({ text });
    } else {
      contents.push({ role, parts: [{ text }] });
    }
  }

  if (contents.length === 0) {
    contents.push({ role: 'user', parts: [{ text: 'Hello' }] });
  }

  return {
    ...(systemParts.length > 0
      ? { systemInstruction: { parts: [{ text: systemParts.join('\n\n') }] } }
      : {}),
    contents,
  };
}

function extractNonThoughtText(candidate: any): string {
  const parts = candidate?.content?.parts;
  if (!Array.isArray(parts)) return '';
  return parts
    .filter((p: any) => !p?.thought && typeof p?.text === 'string')
    .map((p: any) => p.text)
    .join('');
}

function isUnsupportedThinkingError(status: number, body: string): boolean {
  if (status !== 400) return false;
  const lower = body.toLowerCase();
  return lower.includes('thinking') || lower.includes('thinkingconfig');
}

function isFallbackableGeminiModelError(status: number): boolean {
  return status === 429 || status === 404 || status === 403 || status === 503;
}

/**
 * Generates a complete text response using Google Gemini's direct REST API.
 */
export async function generateDirectGeminiText(
  messages: GeminiChatMessage[],
  options: {
    apiKey: string;
    model?: string;
    temperature?: number;
    maxOutputTokens?: number;
    responseMimeType?: string;
    disableThinking?: boolean;
    signal?: AbortSignal;
  }
): Promise<string> {
  const apiKey = options.apiKey.trim();
  const requestedModel = options.model?.trim() || DEFAULT_GEMINI_TEXT_MODEL;
  const payload = toGeminiPayload(messages);

  const buildBody = (targetModel: string, includeThinkingConfig: boolean) => {
    const generationConfig: Record<string, unknown> = {};
    if (typeof options.temperature === 'number') {
      generationConfig.temperature = options.temperature;
    }
    if (typeof options.maxOutputTokens === 'number') {
      generationConfig.maxOutputTokens = options.maxOutputTokens;
    }
    if (options.responseMimeType) {
      generationConfig.responseMimeType = options.responseMimeType;
    }
    if (includeThinkingConfig && options.disableThinking && supportsThinking(targetModel)) {
      generationConfig.thinkingConfig = { thinkingBudget: 0 };
    }

    return JSON.stringify({
      ...payload,
      ...(Object.keys(generationConfig).length > 0 ? { generationConfig } : {}),
    });
  };

  const executeForModel = async (targetModel: string): Promise<Response> => {
    const url = `${GEMINI_API_BASE}/models/${encodeURIComponent(targetModel)}:generateContent`;
    let res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: buildBody(targetModel, true),
      signal: options.signal,
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      if (options.disableThinking && isUnsupportedThinkingError(res.status, errBody)) {
        res = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: buildBody(targetModel, false),
          signal: options.signal,
        });
      } else {
        return new Response(errBody, { status: res.status, statusText: res.statusText });
      }
    }
    return res;
  };

  let activeModel = requestedModel;
  let res = await executeForModel(activeModel);

  if (
    !res.ok &&
    activeModel !== DEFAULT_GEMINI_TEXT_MODEL &&
    isFallbackableGeminiModelError(res.status)
  ) {
    console.warn(
      `[Gemini] Model "${activeModel}" unavailable (HTTP ${res.status}); falling back to "${DEFAULT_GEMINI_TEXT_MODEL}".`
    );
    activeModel = DEFAULT_GEMINI_TEXT_MODEL;
    res = await executeForModel(activeModel);
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(formatGeminiError(res.status, errText, activeModel));
  }

  const data = await res.json();
  const candidate = Array.isArray(data?.candidates) ? data.candidates[0] : undefined;
  return extractNonThoughtText(candidate);
}

/**
 * Streams a chat completion from Google Gemini (`streamGenerateContent?alt=sse`),
 * forwarding reasoning chunks to `onThinking` and output text to `onChunk`.
 */
export async function streamDirectGeminiText(
  messages: GeminiChatMessage[],
  options: {
    apiKey: string;
    model?: string;
    temperature?: number;
    maxOutputTokens?: number;
    think?: boolean;
    signal?: AbortSignal;
  },
  onChunk: (chunk: string) => void,
  onThinking?: (thinkingDelta: string) => void
): Promise<string> {
  const apiKey = options.apiKey.trim();
  const requestedModel = options.model?.trim() || DEFAULT_GEMINI_TEXT_MODEL;
  const payload = toGeminiPayload(messages);

  const buildBody = (targetModel: string, withThinking: boolean) => {
    const wantThoughts = options.think !== false && supportsThinking(targetModel);
    const generationConfig: Record<string, unknown> = {};
    if (typeof options.temperature === 'number') {
      generationConfig.temperature = options.temperature;
    }
    if (typeof options.maxOutputTokens === 'number') {
      generationConfig.maxOutputTokens = options.maxOutputTokens;
    }
    if (withThinking && wantThoughts) {
      generationConfig.thinkingConfig = { includeThoughts: true };
    }

    return JSON.stringify({
      ...payload,
      ...(Object.keys(generationConfig).length > 0 ? { generationConfig } : {}),
    });
  };

  const executeStreamForModel = async (targetModel: string): Promise<Response> => {
    const wantThoughts = options.think !== false && supportsThinking(targetModel);
    const url = `${GEMINI_API_BASE}/models/${encodeURIComponent(targetModel)}:streamGenerateContent?alt=sse`;
    let res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: buildBody(targetModel, true),
      signal: options.signal,
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      if (wantThoughts && isUnsupportedThinkingError(res.status, errBody)) {
        res = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: buildBody(targetModel, false),
          signal: options.signal,
        });
      } else {
        return new Response(errBody, { status: res.status, statusText: res.statusText });
      }
    }
    return res;
  };

  let model = requestedModel;
  let res = await executeStreamForModel(model);

  if (
    !res.ok &&
    model !== DEFAULT_GEMINI_TEXT_MODEL &&
    isFallbackableGeminiModelError(res.status)
  ) {
    console.warn(
      `[Gemini] Model "${model}" unavailable (HTTP ${res.status}); falling back to "${DEFAULT_GEMINI_TEXT_MODEL}".`
    );
    model = DEFAULT_GEMINI_TEXT_MODEL;
    res = await executeStreamForModel(model);
  }

  if (!res.ok) {
    const retryErr = await res.text().catch(() => '');
    throw new Error(formatGeminiError(res.status, retryErr, model));
  }

  if (!res.body) {
    throw new Error(`Google Gemini returned an empty response stream for "${model}".`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let fullContent = '';

  const processEventLine = (line: string) => {
    const trimmed = line.trim();
    if (!trimmed.startsWith('data:')) return;
    const jsonStr = trimmed.slice(5).trim();
    if (!jsonStr || jsonStr === '[DONE]') return;

    try {
      const parsed = JSON.parse(jsonStr);
      const parts = parsed?.candidates?.[0]?.content?.parts;
      if (!Array.isArray(parts)) return;

      for (const part of parts) {
        if (typeof part?.text !== 'string' || !part.text) continue;
        if (part.thought) {
          if (onThinking) onThinking(part.text);
        } else {
          fullContent += part.text;
          onChunk(part.text);
        }
      }
    } catch {
      // Partial SSE JSON chunk; wait for remaining bytes
    }
  };

  while (true) {
    if (options.signal?.aborted) break;
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';

    for (const line of lines) {
      processEventLine(line);
    }
  }

  if (buffer.trim()) {
    processEventLine(buffer);
  }

  return fullContent;
}

function mapAspectRatioForImagen(
  aspectRatio: '1:1' | '4:5' | '16:9' | '9:16' | '2:3'
): '1:1' | '3:4' | '4:3' | '9:16' | '16:9' {
  switch (aspectRatio) {
    case '4:5':
    case '2:3':
      return '3:4';
    case '16:9':
      return '16:9';
    case '9:16':
      return '9:16';
    default:
      return '1:1';
  }
}

function extensionFromMimeType(mimeType?: string): string {
  const lower = (mimeType || '').toLowerCase();
  if (lower.includes('jpeg') || lower.includes('jpg')) return 'jpg';
  if (lower.includes('webp')) return 'webp';
  return 'png';
}

function isUnsupportedImageConfigError(status: number, body: string): boolean {
  if (status !== 400) return false;
  const lower = body.toLowerCase();
  return lower.includes('imageconfig') || lower.includes('aspectratio');
}

/**
 * Generates a slide image directly using Google Gemini (`generateContent` with IMAGE modality)
 * or Imagen (`predict`), saves it via storage helper (Cloudinary/Drive when connected, else local), and returns the public URL.
 */
export async function generateDirectGeminiImage(
  promptOrData: string | SlideTypographyData,
  options: {
    apiKey: string;
    model?: string;
    aspectRatio?: SlideAspectRatio;
    signal?: AbortSignal;
    userId?: string;
    postId?: string;
    slideNumber?: number;
    label?: string;
  }
): Promise<string | null> {
  const apiKey = options.apiKey.trim();
  const model = options.model?.trim() || DEFAULT_GEMINI_IMAGE_MODEL;
  const aspectRatio: SlideAspectRatio = options.aspectRatio || '4:5';

  const basePrompt =
    typeof promptOrData === 'string'
      ? promptOrData
      : buildGeminiImagePrompt({
          headline: promptOrData.factLine,
          topic: promptOrData.takeLine,
          imagePrompt: promptOrData.imagePrompt,
          creativeDirection: promptOrData.creativeDirection,
          aspectRatio,
        });

  const finalPrompt = `${basePrompt} Target aspect ratio: ${aspectRatio}.`.trim();

  let base64Data: string | null = null;
  let mimeType = 'image/png';

  const executeImageRequest = async (): Promise<void> => {
    const signal = options.signal || AbortSignal.timeout(45000);

    if (model.toLowerCase().startsWith('imagen-')) {
      const res = await fetch(
        `${GEMINI_API_BASE}/models/${encodeURIComponent(model)}:predict`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: JSON.stringify({
            instances: [{ prompt: finalPrompt }],
            parameters: {
              sampleCount: 1,
              aspectRatio: mapAspectRatioForImagen(aspectRatio),
            },
          }),
          signal,
        }
      );

      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        const err = new Error(formatGeminiError(res.status, errText, model)) as Error & {
          status?: number;
        };
        err.status = res.status;
        throw err;
      }

      const data = await res.json();
      const prediction = Array.isArray(data?.predictions) ? data.predictions[0] : undefined;
      if (typeof prediction?.bytesBase64Encoded === 'string') {
        base64Data = prediction.bytesBase64Encoded;
        mimeType = prediction.mimeType || 'image/png';
      }
      return;
    }

    const endpoint = `${GEMINI_API_BASE}/models/${encodeURIComponent(model)}:generateContent`;
    const buildBody = (includeImageConfig: boolean) =>
      JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: finalPrompt }] }],
        generationConfig: {
          responseModalities: ['TEXT', 'IMAGE'],
          ...(includeImageConfig ? { imageConfig: { aspectRatio } } : {}),
        },
      });

    let res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: buildBody(true),
      signal,
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      if (isUnsupportedImageConfigError(res.status, errText)) {
        res = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: buildBody(false),
          signal: options.signal || AbortSignal.timeout(45000),
        });
      } else {
        const err = new Error(formatGeminiError(res.status, errText, model)) as Error & {
          status?: number;
        };
        err.status = res.status;
        throw err;
      }
    }

    if (!res.ok) {
      const retryErr = await res.text().catch(() => '');
      const err = new Error(formatGeminiError(res.status, retryErr, model)) as Error & {
        status?: number;
      };
      err.status = res.status;
      throw err;
    }

    const data = await res.json();
    const parts = data?.candidates?.[0]?.content?.parts;
    if (Array.isArray(parts)) {
      const imagePart = parts.find((p: any) => typeof p?.inlineData?.data === 'string');
      if (imagePart?.inlineData?.data) {
        base64Data = imagePart.inlineData.data;
        mimeType = imagePart.inlineData.mimeType || 'image/png';
      }
    }
  };

  if (options.signal?.aborted) {
    throw new Error('Image generation aborted');
  }
  await withTransientRetry(executeImageRequest, { retries: 1, baseDelayMs: 400 });

  if (!base64Data) {
    return null;
  }

  const buffer = Buffer.from(base64Data, 'base64');
  const ext = extensionFromMimeType(mimeType);
  const rand = crypto.randomBytes(4).toString('hex');
  const stored = await saveAssetFile(
    'uploads',
    `gemini-slide-${Date.now()}-${rand}.${ext}`,
    buffer,
    {
      userId: options.userId,
      postId: options.postId,
      kind: 'slide',
      slideNumber: options.slideNumber,
      label: options.label,
      mimeType,
    }
  );
  return stored.publicUrl;
}

/**
 * Generates natural spoken voiceover audio directly via the Gemini TTS API
 * (`responseModalities: ['AUDIO']` with `speechConfig`). Tries candidate TTS models
 * in order and returns `null` if unavailable so callers can gracefully fall back.
 */
export async function generateDirectGeminiSpeech(
  text: string,
  options: {
    apiKey: string;
    model?: string;
    voiceName?: string;
    signal?: AbortSignal;
  }
): Promise<{ buffer: Buffer; mimeType: string; model: string } | null> {
  const cleanText = text?.trim();
  const apiKey = options.apiKey?.trim();
  if (!cleanText || !apiKey) {
    return null;
  }

  const candidateModels = Array.from(
    new Set(
      [options.model?.trim(), ...DEFAULT_GEMINI_TTS_MODELS].filter(
        (m): m is string => Boolean(m)
      )
    )
  );
  const voiceName = options.voiceName?.trim() || 'Kore';

  for (const model of candidateModels) {
    try {
      const res = await fetch(
        `${GEMINI_API_BASE}/models/${encodeURIComponent(model)}:generateContent`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: JSON.stringify({
            contents: [
              {
                role: 'user',
                parts: [
                  {
                    text: `Read the following short-form video narration naturally, clearly, and engagingly:\n\n${cleanText}`,
                  },
                ],
              },
            ],
            generationConfig: {
              responseModalities: ['AUDIO'],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName },
                },
              },
            },
          }),
          signal: options.signal || AbortSignal.timeout(25000),
        }
      );

      if (!res.ok) {
        console.warn(`[Gemini TTS] Model "${model}" returned HTTP ${res.status}, trying fallback.`);
        continue;
      }

      const data = await res.json();
      const parts = data?.candidates?.[0]?.content?.parts;
      if (!Array.isArray(parts)) {
        continue;
      }

      const audioPart = parts.find((p: any) => typeof p?.inlineData?.data === 'string');
      if (audioPart?.inlineData?.data) {
        return {
          buffer: Buffer.from(audioPart.inlineData.data, 'base64'),
          mimeType: String(audioPart.inlineData.mimeType || 'audio/L16;rate=24000'),
          model,
        };
      }
    } catch (err) {
      console.warn(
        `[Gemini TTS] Request failed for model "${model}":`,
        err instanceof Error ? err.message : String(err)
      );
    }
  }

  return null;
}

function extractVideoCandidateFromInteraction(data: any): {
  base64?: string;
  uri?: string;
  mimeType: string;
} | null {
  const outputs = Array.isArray(data?.outputs) ? data.outputs : [];
  for (const item of outputs) {
    const mime = String(item?.mime_type || item?.mimeType || '');
    if (item?.type === 'video' || mime.startsWith('video/')) {
      if (typeof item?.data === 'string' && item.data.length > 0) {
        return { base64: item.data, mimeType: mime || 'video/mp4' };
      }
      if (typeof item?.uri === 'string' && item.uri.length > 0) {
        return { uri: item.uri, mimeType: mime || 'video/mp4' };
      }
    }
  }

  const outVideo = data?.output_video || data?.outputVideo;
  if (outVideo && typeof outVideo === 'object') {
    const mime = String(outVideo.mime_type || outVideo.mimeType || 'video/mp4');
    if (typeof outVideo.data === 'string' && outVideo.data.length > 0) {
      return { base64: outVideo.data, mimeType: mime };
    }
    if (typeof outVideo.uri === 'string' && outVideo.uri.length > 0) {
      return { uri: outVideo.uri, mimeType: mime };
    }
  }

  const parts = data?.candidates?.[0]?.content?.parts;
  if (Array.isArray(parts)) {
    for (const part of parts) {
      const inlineMime = String(part?.inlineData?.mimeType || '');
      if (inlineMime.startsWith('video/') && typeof part?.inlineData?.data === 'string') {
        return { base64: part.inlineData.data, mimeType: inlineMime };
      }
      const fileMime = String(part?.fileData?.mimeType || '');
      if (fileMime.startsWith('video/') && typeof part?.fileData?.fileUri === 'string') {
        return { uri: part.fileData.fileUri, mimeType: fileMime };
      }
    }
  }

  return null;
}

/**
 * Generates an AI video directly via Google AI Studio's Gemini Interactions API
 * (`POST /v1beta/interactions`), supporting both inline base64 and polled URI outputs.
 */
export async function generateDirectGeminiVideo(
  prompt: string,
  options: {
    apiKey: string;
    model?: string;
    aspectRatio?: '9:16' | '16:9' | '1:1';
    durationSec?: number;
    signal?: AbortSignal;
    pollIntervalMs?: number;
    maxWaitMs?: number;
  }
): Promise<{ buffer: Buffer; mimeType: string; model: string; interactionId?: string }> {
  const cleanPrompt = prompt?.trim();
  const apiKey = options.apiKey?.trim();
  if (!cleanPrompt) {
    throw new Error('Video prompt is required for Gemini Omni generation.');
  }
  if (!apiKey) {
    throw new Error('Google Gemini API key is required for Gemini Omni video generation.');
  }

  const model = options.model?.trim() || DEFAULT_GEMINI_VIDEO_MODEL;
  const pollIntervalMs = options.pollIntervalMs ?? 4000;
  const maxWaitMs = options.maxWaitMs ?? 120000;

  const createRes = await fetch(`${GEMINI_API_BASE}/interactions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify({
      model,
      input: cleanPrompt,
      response_modalities: ['video'],
    }),
    signal: options.signal || AbortSignal.timeout(90000),
  });

  if (!createRes.ok) {
    const errText = await createRes.text().catch(() => '');
    const err = new Error(formatGeminiError(createRes.status, errText, model)) as Error & {
      status?: number;
    };
    err.status = createRes.status;
    throw err;
  }

  let data: any = await createRes.json();
  const interactionId = typeof data?.id === 'string' ? data.id : undefined;

  const pendingStatuses = new Set(['in_progress', 'processing', 'running', 'queued']);
  const startedAt = Date.now();
  while (
    interactionId &&
    pendingStatuses.has(String(data?.status || '').toLowerCase()) &&
    Date.now() - startedAt < maxWaitMs
  ) {
    if (options.signal?.aborted) {
      throw new Error('Gemini Omni video generation aborted.');
    }
    await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
    const pollRes = await fetch(
      `${GEMINI_API_BASE}/interactions/${encodeURIComponent(interactionId)}`,
      {
        method: 'GET',
        headers: { 'x-goog-api-key': apiKey },
        signal: options.signal || AbortSignal.timeout(30000),
      }
    );
    if (!pollRes.ok) {
      const errText = await pollRes.text().catch(() => '');
      const err = new Error(formatGeminiError(pollRes.status, errText, model)) as Error & {
        status?: number;
      };
      err.status = pollRes.status;
      throw err;
    }
    data = await pollRes.json();
  }

  const finalStatus = String(data?.status || '').toLowerCase();
  if (finalStatus === 'failed' || finalStatus === 'error' || finalStatus === 'cancelled') {
    const message =
      data?.error?.message ||
      `Gemini Omni interaction ended with status "${finalStatus}".`;
    throw new Error(message);
  }
  if (pendingStatuses.has(finalStatus)) {
    throw new Error(`Gemini Omni video generation timed out after ${Math.round(maxWaitMs / 1000)}s.`);
  }

  const candidate = extractVideoCandidateFromInteraction(data);
  if (!candidate) {
    throw new Error(`Gemini Omni (${model}) returned no video output.`);
  }

  if (candidate.base64) {
    return {
      buffer: Buffer.from(candidate.base64, 'base64'),
      mimeType: candidate.mimeType,
      model,
      interactionId,
    };
  }

  let downloadUrl = candidate.uri!;
  if (
    downloadUrl.includes('generativelanguage.googleapis.com') &&
    !downloadUrl.includes('alt=media')
  ) {
    downloadUrl += downloadUrl.includes('?') ? '&alt=media' : '?alt=media';
  }

  const videoRes = await fetch(downloadUrl, {
    method: 'GET',
    headers: { 'x-goog-api-key': apiKey },
    signal: options.signal || AbortSignal.timeout(60000),
  });
  if (!videoRes.ok) {
    throw new Error(
      `Failed to download Gemini Omni video output (HTTP ${videoRes.status}).`
    );
  }

  return {
    buffer: Buffer.from(await videoRes.arrayBuffer()),
    mimeType: videoRes.headers.get('content-type') || candidate.mimeType || 'video/mp4',
    model,
    interactionId,
  };
}

/**
 * Generates a Reel directly with Google AI Studio's Gemini Omni video model and composites
 * kinetic brand captions + voiceover on top via `generateLocalReelVideo`. Falls back cleanly
 * with an explicit `fallbackWarning` unless `allowCodeFallback: false` is passed.
 */
export async function generateReelWithDirectGemini(
  postId: string,
  title: string,
  keyPoints: string[] = [],
  reelData?: any,
  creativeDirection?: Partial<CreativeDirection>,
  userId?: string,
  options: {
    geminiApiKey: string;
    model?: string;
    allowCodeFallback?: boolean;
  } = { geminiApiKey: '' }
): Promise<{
  videoUrl: string;
  localFilePath: string;
  posterUrl?: string;
  durationSeconds: number;
  scenes?: any[];
  beats?: any[];
  timeline?: any;
  timelineUrl?: string;
  qaReport?: any;
  aiVideoGenerated: boolean;
  videoModel: string;
  fallbackWarning?: string;
}> {
  const model = options.model?.trim() || DEFAULT_GEMINI_VIDEO_MODEL;
  const videoPrompt = buildRemoteReelPrompt(title, keyPoints, reelData, creativeDirection);
  const { generateLocalReelVideo } = await import('./video/reel-generator');
  let brollTempPath: string | undefined;
  let failureMessage: string | undefined;

  try {
    const video = await generateDirectGeminiVideo(videoPrompt, {
      apiKey: options.geminiApiKey,
      model,
      aspectRatio: '9:16',
    });

    const fs = await import('fs');
    const os = await import('os');
    const path = await import('path');
    brollTempPath = path.join(os.tmpdir(), `regardless-gemini-omni-${postId}-${Date.now()}.mp4`);
    fs.writeFileSync(brollTempPath, video.buffer);

    const composited = await generateLocalReelVideo(
      postId,
      reelData,
      title,
      keyPoints,
      creativeDirection,
      userId,
      { geminiApiKey: options.geminiApiKey, brollVideoPath: brollTempPath }
    );

    return {
      ...composited,
      aiVideoGenerated: true,
      videoModel: video.model,
    };
  } catch (err) {
    failureMessage = err instanceof Error ? err.message : String(err);
    if (options.allowCodeFallback === false) {
      throw err;
    }
    console.warn(`[Gemini Omni Reel] Direct video generation failed, falling back to Local Motion Canvas:`, failureMessage);
  } finally {
    if (brollTempPath) {
      try {
        const fs = await import('fs');
        if (fs.existsSync(brollTempPath)) fs.unlinkSync(brollTempPath);
      } catch {}
    }
  }

  const fallback = await generateLocalReelVideo(
    postId,
    reelData,
    title,
    keyPoints,
    creativeDirection,
    userId,
    { geminiApiKey: options.geminiApiKey }
  );

  return {
    ...fallback,
    aiVideoGenerated: false,
    videoModel: model,
    fallbackWarning: `Gemini Omni (${model}) unavailable: ${failureMessage}. Rendered using Local Motion Canvas fallback.`,
  };
}
