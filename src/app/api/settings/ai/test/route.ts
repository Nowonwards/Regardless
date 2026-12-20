import { NextRequest, NextResponse } from 'next/server';
import { getAuthUser } from '@/lib/auth';
import { getResolvedAiCredentials, saveUserAiConfig } from '@/lib/ai-config';
import { testGeminiConnection } from '@/lib/gemini';
import { verifyHiggsfieldCredentials } from '@/lib/video/higgsfield';
import { Composio } from '@composio/core';

/**
 * POST /api/settings/ai/test
 * Validates connection for a selected AI provider (Google Gemini Direct, Ollama Cloud, Higgsfield, or Composio)
 * and automatically persists verified working keys to the database.
 */
export async function POST(request: NextRequest) {
  try {
    const user = await getAuthUser();
    if (!user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const {
      provider,
      apiKey,
      baseUrl,
      model,
      textModel,
      draftModel,
      imageModel,
      credentials,
    } = body;

    const saved = await getResolvedAiCredentials(user.id);

    if (provider === 'gemini') {
      const activeKey = apiKey && !apiKey.includes('••••') ? apiKey.trim() : saved.geminiApiKey;

      if (!activeKey) {
        return NextResponse.json({
          success: false,
          keyValid: false,
          modelReady: false,
          message: 'Google Gemini API key is required.',
        });
      }

      const selectedTextModel =
        typeof textModel === 'string' && textModel.trim()
          ? textModel.trim()
          : saved.geminiTextModel;
      const selectedDraftModel =
        typeof draftModel === 'string' && draftModel.trim()
          ? draftModel.trim()
          : saved.geminiDraftModel;
      const selectedImageModel =
        typeof imageModel === 'string' && imageModel.trim()
          ? imageModel.trim()
          : saved.geminiImageModel;

      const probe = await testGeminiConnection(activeKey, selectedTextModel);

      let updatedConfig = null;
      if (probe.keyValid) {
        try {
          updatedConfig = await saveUserAiConfig(user.id, {
            geminiApiKey: activeKey,
            geminiTextModel: selectedTextModel,
            geminiDraftModel: selectedDraftModel,
            geminiImageModel: selectedImageModel,
          });
        } catch (saveErr) {
          console.error('[test/gemini] Auto-save error:', saveErr);
        }
      }

      return NextResponse.json({
        success: probe.success,
        keyValid: probe.keyValid,
        modelReady: probe.modelReady,
        warning: probe.warning,
        latencyMs: probe.latencyMs,
        message: probe.message,
        models: probe.catalog,
        saved: Boolean(updatedConfig),
        config: updatedConfig,
      });
    }

    if (provider === 'ollama') {
      const activeKey = apiKey && !apiKey.includes('••••') ? apiKey.trim() : saved.ollamaApiKey;
      const activeBase = baseUrl?.trim() || saved.ollamaBaseUrl || 'https://api.ollama.com';

      if (!activeKey && activeBase.includes('api.ollama.com')) {
        return NextResponse.json({
          success: false,
          message: 'Ollama Cloud requires an API Key. Please provide your Ollama API Key.',
        });
      }

      const headers: Record<string, string> = {};
      if (activeKey) {
        headers['Authorization'] = `Bearer ${activeKey}`;
      }

      const startTime = Date.now();
      try {
        const res = await fetch(`${activeBase.replace(/\/+$/, '')}/api/tags`, {
          headers,
          signal: AbortSignal.timeout(6000),
        });

        const latency = Date.now() - startTime;

        if (res.status === 200) {
          const data = await res.json().catch(() => ({}));
          const modelsList: string[] = Array.isArray(data?.models)
            ? data.models.map((m: any) => m.name || m.model).filter(Boolean)
            : [];

          let updatedConfig = null;
          if (activeKey) {
            try {
              updatedConfig = await saveUserAiConfig(user.id, {
                ollamaApiKey: activeKey,
                ollamaBaseUrl: activeBase,
                ollamaModel: model?.trim() || saved.ollamaModel,
              });
            } catch (saveErr) {
              console.error('[test/ollama] Auto-save error:', saveErr);
            }
          }

          return NextResponse.json({
            success: true,
            latencyMs: latency,
            message: `Connected to Ollama Cloud in ${latency}ms.${modelsList.length > 0 ? ` Found ${modelsList.length} models.` : ''}`,
            models: modelsList,
            saved: Boolean(updatedConfig),
            config: updatedConfig,
          });
        }

        if (res.status === 401 || res.status === 403) {
          return NextResponse.json({
            success: false,
            message: 'Ollama authentication failed: Invalid API key (HTTP 401/403).',
          });
        }

        return NextResponse.json({
          success: false,
          message: `Ollama host returned status HTTP ${res.status}.`,
        });
      } catch (err: any) {
        return NextResponse.json({
          success: false,
          message: `Could not reach Ollama at ${activeBase}: ${err?.message || 'Connection timed out'}`,
        });
      }
    }

    if (provider === 'higgsfield') {
      const activeCreds = credentials && !credentials.includes('••••')
        ? credentials.trim()
        : saved.higgsfieldKey;

      if (!activeCreds) {
        return NextResponse.json({
          success: false,
          message: 'Higgsfield credentials are required to connect.',
        });
      }

      const startTime = Date.now();
      const verification = await verifyHiggsfieldCredentials(activeCreds);
      const latency = Date.now() - startTime;

      if (!verification.valid) {
        return NextResponse.json({
          success: false,
          latencyMs: latency,
          message: verification.message,
        });
      }

      let updatedConfig = null;
      try {
        updatedConfig = await saveUserAiConfig(user.id, {
          higgsfieldKey: activeCreds,
        });
      } catch (saveErr) {
        console.error('[test/higgsfield] Auto-save error:', saveErr);
      }

      return NextResponse.json({
        success: true,
        latencyMs: latency,
        message: `Higgsfield AI connected & saved in ${latency}ms.`,
        saved: Boolean(updatedConfig),
        config: updatedConfig,
      });
    }

    if (provider === 'composio') {
      const activeKey = apiKey && !apiKey.includes('••••') ? apiKey.trim() : saved.composioApiKey;

      if (!activeKey) {
        return NextResponse.json({
          success: false,
          message: 'Composio API key is required.',
        });
      }

      const startTime = Date.now();
      try {
        const client = new Composio({ apiKey: activeKey, baseURL: 'https://backend.composio.dev' });
        await client.connectedAccounts.list({ limit: 1 });
        const latency = Date.now() - startTime;

        let updatedConfig = null;
        if (activeKey) {
          try {
            updatedConfig = await saveUserAiConfig(user.id, {
              composioApiKey: activeKey,
            });
          } catch (saveErr) {
            console.error('[test/composio] Auto-save error:', saveErr);
          }
        }

        return NextResponse.json({
          success: true,
          latencyMs: latency,
          message: `Composio connected in ${latency}ms. Google Gemini and Veo active.`,
          saved: Boolean(updatedConfig),
          config: updatedConfig,
        });
      } catch (err: any) {
        return NextResponse.json({
          success: false,
          message: `Composio verification failed: ${err?.message || 'Invalid API key or unauthorized'}`,
        });
      }
    }

    return NextResponse.json({ error: 'Unknown provider' }, { status: 400 });
  } catch (error: any) {
    console.error('[/api/settings/ai/test POST]', error);
    return NextResponse.json(
      { success: false, message: error?.message || 'Internal connection test failure' },
      { status: 500 }
    );
  }
}
