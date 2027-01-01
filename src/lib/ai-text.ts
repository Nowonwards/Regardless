import { ResolvedAiCredentials } from '@/lib/ai-config';
import {
  DEFAULT_GEMINI_DRAFT_MODEL,
  DEFAULT_GEMINI_TEXT_MODEL,
  generateDirectGeminiText,
  streamDirectGeminiText,
} from '@/lib/gemini';
import { generateCompletion, generateStreamCompletion, OllamaMessage } from '@/lib/ollama';
import { generateGeminiText } from '@/lib/composio';

export type ActiveTextEngine = 'gemini' | 'ollama' | 'composio_gemini';

export interface TextRoutingOptions {
  userId?: string;
  purpose?: 'chat' | 'draft' | 'fast';
  temperature?: number;
  maxOutputTokens?: number;
  responseMimeType?: string;
  think?: boolean;
  signal?: AbortSignal;
}

/**
 * Returns ordered text generation engines based on user routing preference
 * and connected API keys. Explicit provider choices are honored strictly;
 * cross-provider fallback only runs in "auto" mode or when a key is missing.
 */
export function getTextProviderOrder(creds: ResolvedAiCredentials): ActiveTextEngine[] {
  const configured = new Set<ActiveTextEngine>();
  if (creds.geminiApiKey) configured.add('gemini');
  if (creds.ollamaApiKey) configured.add('ollama');
  if (creds.composioApiKey) configured.add('composio_gemini');

  const preferred = creds.routing?.textProvider;
  if (preferred === 'gemini' && configured.has('gemini')) {
    return ['gemini'];
  }
  if (preferred === 'ollama' && configured.has('ollama')) {
    return ['ollama'];
  }
  if (preferred === 'composio_gemini' && configured.has('composio_gemini')) {
    return ['composio_gemini'];
  }

  const autoOrder: ActiveTextEngine[] = ['gemini', 'ollama', 'composio_gemini'];
  return autoOrder.filter((p) => configured.has(p));
}

function buildComposioPrompt(messages: OllamaMessage[]): {
  systemMsg?: string;
  userPrompt: string;
} {
  const systemMsg = messages
    .filter((m) => m.role === 'system')
    .map((m) => m.content)
    .join('\n\n')
    .trim();

  const nonSystem = messages.filter((m) => m.role !== 'system');
  const lastUser = nonSystem[nonSystem.length - 1]?.content || '';

  if (nonSystem.length <= 1) {
    return {
      systemMsg: systemMsg || undefined,
      userPrompt: lastUser,
    };
  }

  const historyText = nonSystem
    .slice(0, -1)
    .slice(-6)
    .map((m) => `${m.role.toUpperCase()}: ${m.content}`)
    .join('\n\n');

  return {
    systemMsg: systemMsg || undefined,
    userPrompt: `Previous conversation history:\n${historyText}\n\n---\n\n${lastUser}`,
  };
}

function resolveGeminiModelForPurpose(
  creds: ResolvedAiCredentials,
  purpose: 'chat' | 'draft' | 'fast'
): string {
  if (purpose === 'draft') {
    return creds.geminiDraftModel || creds.geminiTextModel || DEFAULT_GEMINI_DRAFT_MODEL;
  }
  return creds.geminiTextModel || DEFAULT_GEMINI_TEXT_MODEL;
}

/**
 * Generates non-streaming text using the configured primary engine and automatic fallback.
 */
export async function generateTextWithRouting(
  messages: OllamaMessage[],
  creds: ResolvedAiCredentials,
  options: TextRoutingOptions = {}
): Promise<string> {
  const order = getTextProviderOrder(creds);
  if (order.length === 0) {
    throw new Error('No AI text provider is connected.');
  }

  const purpose = options.purpose || 'chat';
  let lastError: unknown;

  for (const engine of order) {
    if (options.signal?.aborted) {
      throw new Error('Generation aborted');
    }

    try {
      if (engine === 'gemini' && creds.geminiApiKey) {
        const text = await generateDirectGeminiText(messages, {
          apiKey: creds.geminiApiKey,
          model: resolveGeminiModelForPurpose(creds, purpose),
          temperature: options.temperature,
          maxOutputTokens: options.maxOutputTokens,
          responseMimeType: options.responseMimeType,
          disableThinking: purpose === 'fast',
          signal: options.signal,
        });
        if (text) return text;
        throw new Error('Empty response from Google Gemini');
      }

      if (engine === 'ollama' && creds.ollamaApiKey) {
        const text = await generateCompletion(messages, {
          apiKey: creds.ollamaApiKey,
          host: creds.ollamaBaseUrl,
          model: creds.ollamaModel,
          temperature: options.temperature,
          num_predict: options.maxOutputTokens,
          signal: options.signal,
        });
        if (text) return text;
        throw new Error('Empty response from Ollama Cloud');
      }

      if (engine === 'composio_gemini' && creds.composioApiKey) {
        const { systemMsg, userPrompt } = buildComposioPrompt(messages);
        const text = await generateGeminiText(
          userPrompt,
          systemMsg,
          options.userId || 'default-user',
          creds.composioApiKey
        );
        if (text) return text;
        throw new Error('Empty response from Composio Gemini');
      }
    } catch (err) {
      lastError = err;
      if (options.signal?.aborted) {
        throw err;
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('All connected AI text providers failed.');
}

/**
 * Streams text chunks (and reasoning deltas when supported) across the routed engines.
 */
export async function streamTextWithRouting(
  messages: OllamaMessage[],
  creds: ResolvedAiCredentials,
  options: TextRoutingOptions,
  onChunk: (chunk: string) => void,
  onThinking?: (thinkingDelta: string) => void
): Promise<string> {
  const order = getTextProviderOrder(creds);
  if (order.length === 0) {
    throw new Error('No AI text provider is connected.');
  }

  const purpose = options.purpose || 'chat';
  let lastError: unknown;

  for (const engine of order) {
    if (options.signal?.aborted) {
      return '';
    }

    let streamedForEngine = '';
    const wrappedChunk = (chunk: string) => {
      streamedForEngine += chunk;
      onChunk(chunk);
    };

    try {
      if (engine === 'gemini' && creds.geminiApiKey) {
        const full = await streamDirectGeminiText(
          messages,
          {
            apiKey: creds.geminiApiKey,
            model: resolveGeminiModelForPurpose(creds, purpose),
            temperature: options.temperature,
            maxOutputTokens: options.maxOutputTokens,
            think: options.think !== false,
            signal: options.signal,
          },
          wrappedChunk,
          onThinking
        );
        if (full || options.signal?.aborted) return full;
        throw new Error('Empty response stream from Google Gemini');
      }

      if (engine === 'ollama' && creds.ollamaApiKey) {
        const full = await generateStreamCompletion(
          messages,
          {
            apiKey: creds.ollamaApiKey,
            host: creds.ollamaBaseUrl,
            model: creds.ollamaModel,
            temperature: options.temperature,
            num_predict: options.maxOutputTokens,
            think: options.think !== false,
            signal: options.signal,
          },
          wrappedChunk,
          onThinking
        );
        if (full || streamedForEngine || options.signal?.aborted) {
          return full || streamedForEngine;
        }
        throw new Error('Empty response stream from Ollama Cloud');
      }

      if (engine === 'composio_gemini' && creds.composioApiKey) {
        const { systemMsg, userPrompt } = buildComposioPrompt(messages);
        const text = await generateGeminiText(
          userPrompt,
          systemMsg,
          options.userId || 'default-user',
          creds.composioApiKey
        );
        if (text) {
          onChunk(text);
          return text;
        }
        throw new Error('Empty response from Composio Gemini');
      }
    } catch (err) {
      lastError = err;
      if (options.signal?.aborted || streamedForEngine.length > 0) {
        throw err;
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('All connected AI text providers failed.');
}
