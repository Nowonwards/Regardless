/** @jest-environment node */
import {
  clearGeminiModelsCache,
  DEFAULT_GEMINI_VIDEO_MODEL,
  formatGeminiError,
  generateDirectGeminiImage,
  generateDirectGeminiSpeech,
  generateDirectGeminiText,
  generateDirectGeminiVideo,
  generateReelWithDirectGemini,
  listGeminiModels,
  streamDirectGeminiText,
  testGeminiConnection,
} from '@/lib/gemini';
import { getTextProviderOrder } from '@/lib/ai-text';

jest.mock('@/lib/composio', () => ({
  generateGeminiText: jest.fn(),
}));

jest.mock('@/lib/ollama', () => ({
  generateCompletion: jest.fn(),
  generateStreamCompletion: jest.fn(),
}));

const mockSaveAssetFile = jest.fn();

jest.mock('@/lib/storage/local-storage', () => ({
  saveAssetFile: (...args: unknown[]) => mockSaveAssetFile(...args),
}));

describe('Direct Gemini REST client & model discovery', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    jest.clearAllMocks();
    clearGeminiModelsCache();
    mockSaveAssetFile.mockResolvedValue({
      publicUrl: '/uploads/gemini-slide-mock.png',
      localFilePath: 'public/uploads/gemini-slide-mock.png',
      absolutePath: '/tmp/gemini-slide-mock.png',
    });
  });

  afterEach(() => {
    global.fetch = originalFetch;
    clearGeminiModelsCache();
  });

  it('lists and categorizes official Gemini text and image models using x-goog-api-key header, filters deprecated models, and caches for 30m', async () => {
    const mockModelsPayload = {
      models: [
        {
          name: 'models/gemini-3.6-flash',
          displayName: 'Gemini 3.6 Flash',
          description: 'Balanced multimodal model',
          inputTokenLimit: 1048576,
          thinking: true,
          supportedGenerationMethods: ['generateContent'],
        },
        {
          name: 'models/gemini-3.8-flash',
          displayName: 'Gemini 3.8 Flash',
          description: 'Latest Flash model',
          inputTokenLimit: 1048576,
          thinking: true,
          supportedGenerationMethods: ['generateContent'],
        },
        {
          name: 'models/gemini-3.5-flash-lite',
          displayName: 'Gemini 3.5 Flash-Lite',
          description: 'High throughput model',
          inputTokenLimit: 1048576,
          supportedGenerationMethods: ['generateContent'],
        },
        {
          name: 'models/gemini-2.5-flash',
          displayName: 'Gemini 2.5 Flash',
          description: 'Deprecated text model',
          supportedGenerationMethods: ['generateContent'],
        },
        {
          name: 'models/gemini-3.1-flash-image',
          displayName: 'Nano Banana 2',
          description: 'Image generation model',
          supportedGenerationMethods: ['generateContent'],
        },
        {
          name: 'models/gemini-nano-banana-2.1',
          displayName: 'Nano Banana 2.1',
          description: 'High-efficiency image model',
          supportedGenerationMethods: ['generateContent'],
        },
        {
          name: 'models/imagen-3.0-generate-002',
          displayName: 'Imagen 3',
          description: 'Shut down Imagen model',
          supportedGenerationMethods: ['predict'],
        },
        {
          name: 'models/text-embedding-004',
          displayName: 'Text Embedding 004',
          supportedGenerationMethods: ['embedContent'],
        },
        {
          name: 'models/gemini-3.8-live',
          displayName: 'Gemini 3.8 Live',
          supportedGenerationMethods: ['bidiGenerateContent'],
        },
      ],
    };

    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => mockModelsPayload,
    });
    global.fetch = fetchMock as any;

    const first = await listGeminiModels('AIzaTestKey123456789');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [calledUrl, calledInit] = fetchMock.mock.calls[0];
    expect(String(calledUrl)).not.toContain('AIzaTestKey123456789');
    expect(calledInit.headers['x-goog-api-key']).toBe('AIzaTestKey123456789');

    expect(first.cached).toBe(false);
    expect(first.textModels.map((m) => m.value)).toEqual([
      'gemini-3.5-flash-lite',
      'gemini-3.8-flash',
      'gemini-3.6-flash',
    ]);
    expect(first.imageModels.map((m) => m.value)).toEqual([
      'gemini-nano-banana-2.1',
      'gemini-3.1-flash-image',
    ]);

    // Second call uses in-memory cache
    const second = await listGeminiModels('AIzaTestKey123456789');
    expect(second.cached).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // forceRefresh bypasses cache
    const refreshed = await listGeminiModels('AIzaTestKey123456789', {
      forceRefresh: true,
    });
    expect(refreshed.cached).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('returns modelReady: true on 200 probe, warning on Free Tier limit: 0, and failure on invalid API key', async () => {
    const modelsOk = {
      ok: true,
      status: 200,
      json: async () => ({
        models: [
          {
            name: 'models/gemini-3.8-flash',
            displayName: 'Gemini 3.8 Flash',
            supportedGenerationMethods: ['generateContent'],
          },
          {
            name: 'models/gemini-3-flash-preview',
            displayName: 'Gemini 3 Flash',
            supportedGenerationMethods: ['generateContent'],
          },
        ],
      }),
    };

    // 1. Healthy key + ready model
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce(modelsOk)
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ candidates: [{ content: { parts: [{ text: 'ok' }] } }] }),
      }) as any;

    const okRes = await testGeminiConnection('AIzaValid1', 'gemini-3.8-flash');
    expect(okRes.success).toBe(true);
    expect(okRes.keyValid).toBe(true);
    expect(okRes.modelReady).toBe(true);
    expect(okRes.warning).toBe(false);

    // 2. Valid key, but selected model has Free Tier quota limit: 0
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce(modelsOk)
      .mockResolvedValueOnce({
        ok: false,
        status: 429,
        text: async () =>
          JSON.stringify({
            error: {
              message:
                'Quota exceeded for metric: generate_content_free_tier_requests, limit: 0',
            },
          }),
      }) as any;

    const warnRes = await testGeminiConnection('AIzaValid2', 'gemini-3-flash-preview');
    expect(warnRes.success).toBe(true);
    expect(warnRes.keyValid).toBe(true);
    expect(warnRes.modelReady).toBe(false);
    expect(warnRes.warning).toBe(true);
    expect(warnRes.message).toMatch(/Flash|billing/i);

    // 3. Invalid API key
    global.fetch = jest.fn().mockResolvedValueOnce({
      ok: false,
      status: 400,
      text: async () =>
        JSON.stringify({ error: { message: 'API key not valid. Please pass a valid API key.' } }),
    }) as any;

    const badRes = await testGeminiConnection('AIzaBadKey', 'gemini-3.8-flash');
    expect(badRes.success).toBe(false);
    expect(badRes.keyValid).toBe(false);
  });

  it('streams SSE thinking thoughts and text deltas from streamDirectGeminiText', async () => {
    const encoder = new TextEncoder();
    const ssePayload = [
      'data: {"candidates":[{"content":{"parts":[{"text":"Planning hooks...","thought":true}]}}]}',
      '',
      'data: {"candidates":[{"content":{"parts":[{"text":"Here are "}]}}]}',
      '',
      'data: {"candidates":[{"content":{"parts":[{"text":"3 ideas."}]}}]}',
      '',
      'data: [DONE]',
      '',
    ].join('\n');

    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(encoder.encode(ssePayload));
        controller.close();
      },
    });

    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      body: stream,
    });
    global.fetch = fetchMock as any;

    const thoughts: string[] = [];
    const chunks: string[] = [];

    const result = await streamDirectGeminiText(
      [
        { role: 'system', content: 'Be helpful.' },
        { role: 'user', content: 'Give me 3 ideas.' },
      ],
      { apiKey: 'AIzaStreamKey', model: 'gemini-2.5-flash', think: true },
      (chunk) => chunks.push(chunk),
      (delta) => thoughts.push(delta)
    );

    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toContain(':streamGenerateContent?alt=sse');
    expect(init.headers['x-goog-api-key']).toBe('AIzaStreamKey');
    expect(thoughts.join('')).toBe('Planning hooks...');
    expect(chunks.join('')).toBe('Here are 3 ideas.');
    expect(result).toBe('Here are 3 ideas.');
  });

  it('falls back to gemini-3.5-flash-lite when primary model returns 429 in generateDirectGeminiText', async () => {
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 429,
        text: async () =>
          JSON.stringify({
            error: {
              message:
                'Quota exceeded for metric: generate_content_free_tier_requests, limit: 0',
            },
          }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [{ content: { parts: [{ text: '{"overallScore":94}' }] } }],
        }),
      });
    global.fetch = fetchMock as any;

    const text = await generateDirectGeminiText([{ role: 'user', content: 'Score draft' }], {
      apiKey: 'AIzaTestFallback',
      model: 'gemini-2.5-flash-lite',
      responseMimeType: 'application/json',
    });

    expect(text).toBe('{"overallScore":94}');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[0][0])).toContain('/models/gemini-2.5-flash-lite:generateContent');
    expect(String(fetchMock.mock.calls[1][0])).toContain('/models/gemini-3.5-flash-lite:generateContent');
  });

  it('falls back to gemini-3.5-flash-lite when primary model returns 429 in streamDirectGeminiText', async () => {
    const encoder = new TextEncoder();
    const ssePayload = [
      'data: {"candidates":[{"content":{"parts":[{"text":"Fallback stream ok"}]}}]}',
      '',
      'data: [DONE]',
      '',
    ].join('\n');
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(encoder.encode(ssePayload));
        controller.close();
      },
    });

    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 429,
        text: async () => JSON.stringify({ error: { message: 'Free tier limit: 0' } }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        body: stream,
      });
    global.fetch = fetchMock as any;

    const chunks: string[] = [];
    const result = await streamDirectGeminiText(
      [{ role: 'user', content: 'Hello' }],
      { apiKey: 'AIzaStreamFallback', model: 'gemini-2.5-flash-lite' },
      (chunk) => chunks.push(chunk)
    );

    expect(result).toBe('Fallback stream ok');
    expect(chunks.join('')).toBe('Fallback stream ok');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[0][0])).toContain('/models/gemini-2.5-flash-lite:streamGenerateContent');
    expect(String(fetchMock.mock.calls[1][0])).toContain('/models/gemini-3.5-flash-lite:streamGenerateContent');
  });

  it('generates and persists images via both Gemini generateContent inlineData and Imagen predict', async () => {
    const tinyBase64 = Buffer.from([137, 80, 78, 71]).toString('base64');

    // 1. Native Gemini image model
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [
            {
              content: {
                parts: [{ inlineData: { mimeType: 'image/png', data: tinyBase64 } }],
              },
            },
          ],
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          predictions: [
            {
              bytesBase64Encoded: tinyBase64,
              mimeType: 'image/jpeg',
            },
          ],
        }),
      });
    global.fetch = fetchMock as any;

    const url1 = await generateDirectGeminiImage('Editorial slide illustration', {
      apiKey: 'AIzaImgKey',
      model: 'gemini-2.5-flash-image',
      aspectRatio: '4:5',
    });

    expect(url1).toBe('/uploads/gemini-slide-mock.png');
    expect(String(fetchMock.mock.calls[0][0])).toContain(
      'gemini-2.5-flash-image:generateContent'
    );
    expect(mockSaveAssetFile).toHaveBeenNthCalledWith(
      1,
      'uploads',
      expect.stringMatching(/^gemini-slide-.*\.png$/),
      expect.any(Buffer),
      expect.objectContaining({ kind: 'slide', mimeType: 'image/png' })
    );

    // 2. Imagen predict model
    const url2 = await generateDirectGeminiImage('Hero photograph', {
      apiKey: 'AIzaImgKey',
      model: 'imagen-3.0-generate-002',
      aspectRatio: '4:5',
    });

    expect(url2).toBe('/uploads/gemini-slide-mock.png');
    expect(String(fetchMock.mock.calls[1][0])).toContain(
      'imagen-3.0-generate-002:predict'
    );
    const imagenBody = JSON.parse(fetchMock.mock.calls[1][1].body);
    expect(imagenBody.parameters.aspectRatio).toBe('3:4');
    expect(mockSaveAssetFile).toHaveBeenNthCalledWith(
      2,
      'uploads',
      expect.stringMatching(/^gemini-slide-.*\.jpg$/),
      expect.any(Buffer),
      expect.objectContaining({ kind: 'slide', mimeType: 'image/jpeg' })
    );
  });

  it('strictly honors explicit textProvider choice without falling back to Ollama, and formats HTTP 503 cleanly', () => {
    const baseCreds = {
      geminiApiKey: 'AIzaTestKey',
      geminiTextModel: 'gemini-3.8-flash',
      geminiDraftModel: 'gemini-3.8-flash',
      geminiImageModel: 'gemini-nano-banana-2.1',
      ollamaApiKey: 'ollama-key',
      ollamaBaseUrl: 'https://api.ollama.com',
      ollamaModel: 'gemma4:31b',
      higgsfieldKey: null,
      composioApiKey: 'comp-key',
    };

    expect(
      getTextProviderOrder({
        ...baseCreds,
        routing: {
          reelProvider: 'local_motion',
          slideProvider: 'gemini',
          textProvider: 'gemini',
        },
      })
    ).toEqual(['gemini']);

    expect(
      getTextProviderOrder({
        ...baseCreds,
        routing: {
          reelProvider: 'local_motion',
          slideProvider: 'gemini',
          textProvider: 'ollama',
        },
      })
    ).toEqual(['ollama']);

    expect(
      getTextProviderOrder({
        ...baseCreds,
        routing: {
          reelProvider: 'local_motion',
          slideProvider: 'gemini',
          textProvider: 'auto',
        },
      })
    ).toEqual(['gemini', 'ollama', 'composio_gemini']);

    const msg503 = formatGeminiError(
      503,
      JSON.stringify({
        error: { code: 503, message: 'This model is currently experiencing high demand.' },
      }),
      'gemini-3.8-flash'
    );
    expect(msg503).toContain('HTTP 503');
    expect(msg503).toContain('gemini-3.8-flash');
    expect(msg503).toContain('gemini-3.6-flash');
  });

  it('includes gemini-2.5-flash-lite while continuing to exclude gemini-2.5-flash', async () => {
    clearGeminiModelsCache();
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        models: [
          {
            name: 'models/gemini-2.5-flash-lite',
            displayName: 'Gemini 2.5 Flash-Lite',
            description: 'Budget-friendly multimodal 2.5 model',
            inputTokenLimit: 1048576,
            supportedGenerationMethods: ['generateContent'],
          },
          {
            name: 'models/gemini-2.5-flash',
            displayName: 'Gemini 2.5 Flash',
            description: 'Excluded 2.5 model',
            supportedGenerationMethods: ['generateContent'],
          },
        ],
      }),
    }) as any;

    const catalog = await listGeminiModels('AIzaTestKey25Lite12345', { forceRefresh: true });
    expect(catalog.textModels.map((m) => m.value)).toEqual(['gemini-2.5-flash-lite']);
  });

  it('generates TTS audio via generateDirectGeminiSpeech and falls back across candidate models on failure', async () => {
    const pcmBytes = Buffer.from([1, 2, 3, 4]).toString('base64');
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 404 })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [
            {
              content: {
                parts: [
                  {
                    inlineData: {
                      mimeType: 'audio/L16;rate=24000',
                      data: pcmBytes,
                    },
                  },
                ],
              },
            },
          ],
        }),
      });
    global.fetch = fetchMock as any;

    const result = await generateDirectGeminiSpeech('Hello world narration', {
      apiKey: 'AIzaSpeechKey',
      voiceName: 'Kore',
    });

    expect(result).not.toBeNull();
    expect(result?.mimeType).toBe('audio/L16;rate=24000');
    expect(result?.buffer).toEqual(Buffer.from([1, 2, 3, 4]));
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const secondBody = JSON.parse(fetchMock.mock.calls[1][1].body);
    expect(secondBody.generationConfig.responseModalities).toEqual(['AUDIO']);
    expect(secondBody.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName).toBe(
      'Kore'
    );

    // Returns null gracefully when all candidate models fail
    global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 503 }) as any;
    const failed = await generateDirectGeminiSpeech('Fallback test', {
      apiKey: 'AIzaSpeechKey',
    });
    expect(failed).toBeNull();
  });

  it('calls POST /v1beta/interactions with gemini-omni-1.2-flash and decodes inline base64 video', async () => {
    const mp4Bytes = Buffer.from('fake-mp4-video-bytes');
    const fetchMock = jest.fn().mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        id: 'inter_123',
        status: 'completed',
        outputs: [
          {
            type: 'video',
            mime_type: 'video/mp4',
            data: mp4Bytes.toString('base64'),
          },
        ],
      }),
    });
    global.fetch = fetchMock as any;

    const result = await generateDirectGeminiVideo('Blue aurora waves', {
      apiKey: 'AIzaOmniKey123',
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe(
      'https://generativelanguage.googleapis.com/v1beta/interactions'
    );
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.model).toBe(DEFAULT_GEMINI_VIDEO_MODEL);
    expect(body.response_modalities).toEqual(['video']);
    expect(result.model).toBe('gemini-omni-1.2-flash');
    expect(result.interactionId).toBe('inter_123');
    expect(result.mimeType).toBe('video/mp4');
    expect(result.buffer).toEqual(mp4Bytes);
  });

  it('polls GET /v1beta/interactions/:id while in_progress and downloads URI video output', async () => {
    const downloadedBytes = Buffer.from('polled-mp4-bytes');
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          id: 'inter_poll_1',
          status: 'in_progress',
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          id: 'inter_poll_1',
          status: 'completed',
          output_video: {
            mime_type: 'video/mp4',
            uri: 'https://generativelanguage.googleapis.com/v1beta/files/abc123',
          },
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: { get: () => 'video/mp4' },
        arrayBuffer: async () => downloadedBytes,
      });
    global.fetch = fetchMock as any;

    const result = await generateDirectGeminiVideo('City timelapse', {
      apiKey: 'AIzaPollKey123',
      pollIntervalMs: 1,
      maxWaitMs: 5000,
    });

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock.mock.calls[1][0]).toBe(
      'https://generativelanguage.googleapis.com/v1beta/interactions/inter_poll_1'
    );
    expect(fetchMock.mock.calls[2][0]).toBe(
      'https://generativelanguage.googleapis.com/v1beta/files/abc123?alt=media'
    );
    expect(result.buffer).toEqual(downloadedBytes);
  });

  it('throws formatted Free Tier quota error on HTTP 429 from Gemini Omni', async () => {
    global.fetch = jest.fn().mockResolvedValueOnce({
      ok: false,
      status: 429,
      text: async () =>
        JSON.stringify({
          error: {
            message:
              'Rate limit exceeded for model gemini-omni-1.2-flash (limit: 0 requests per day on Free Tier).',
          },
        }),
    }) as any;

    await expect(
      generateDirectGeminiVideo('Aurora test', { apiKey: 'AIzaFreeTierKey' })
    ).rejects.toThrow(/Free Tier \(quota limit: 0\)/);
  });

  it('rethrows Gemini Omni error in generateReelWithDirectGemini when allowCodeFallback is false', async () => {
    global.fetch = jest.fn().mockResolvedValueOnce({
      ok: false,
      status: 429,
      text: async () =>
        JSON.stringify({
          error: {
            message:
              'Rate limit exceeded for model gemini-omni-1.2-flash (limit: 0 requests per day on Free Tier).',
          },
        }),
    }) as any;

    await expect(
      generateReelWithDirectGemini(
        'post-omni-test',
        'Gemini Omni Test',
        ['Point 1'],
        undefined,
        undefined,
        'user-1',
        { geminiApiKey: 'AIzaFreeTierKey', allowCodeFallback: false }
      )
    ).rejects.toThrow(/Free Tier \(quota limit: 0\)/);
  });
});
