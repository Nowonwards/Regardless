import dotenv from 'dotenv';
import { createHiggsfieldClient, HiggsfieldClient } from '@higgsfield/client/v2';
import {
  CreativeDirection,
  SlideAspectRatio,
  buildCreativeDirectionPromptFragment,
  buildRemoteReelPrompt,
} from '@/lib/creative-direction';
import { saveAssetFile } from '@/lib/storage/local-storage';

// Ensure .env.local is loaded securely without logging credentials
dotenv.config({ path: '.env.local' });

const HIGGSFIELD_API_BASE = 'https://api.higgsfield.ai';
const HIGGSFIELD_PROBE_REQUEST_ID = '00000000-0000-0000-0000-000000000000';

export interface HiggsfieldVideoRequest {
  prompt: string;
  duration?: number;
  aspectRatio?: '9:16' | '16:9' | '1:1';
  resolution?: '720p' | '1080p';
  model?: string;
  credentials?: string;
  allowEnvFallback?: boolean;
}

export interface HiggsfieldVideoResult {
  success: boolean;
  videoUrl?: string;
  requestId?: string;
  error?: string;
}

export interface HiggsfieldImageRequest {
  prompt: string;
  aspectRatio?: SlideAspectRatio;
  quality?: '720p' | '1080p';
  model?: string;
  credentials?: string;
  allowEnvFallback?: boolean;
}

export interface HiggsfieldImageResult {
  success: boolean;
  imageUrl?: string;
  requestId?: string;
  error?: string;
}

/**
 * Validates that Higgsfield credentials follow the required "KEY_ID:KEY_SECRET" format
 * with non-empty segments on both sides.
 */
export function parseHiggsfieldCredentials(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  const parts = trimmed.split(':');
  if (parts.length !== 2) return null;
  const keyId = parts[0].trim();
  const keySecret = parts[1].trim();
  if (!keyId || !keySecret) return null;
  return `${keyId}:${keySecret}`;
}

/**
 * Creates an isolated per-request Higgsfield SDK client so concurrent users
 * never overwrite each other's credentials via module-global state.
 */
function createIsolatedClient(
  customCredentials?: string,
  allowEnvFallback = false
): { client: HiggsfieldClient | null; error?: string } {
  const candidate = customCredentials?.trim()
    ? customCredentials
    : allowEnvFallback
    ? process.env.HF_CREDENTIALS
    : undefined;

  if (!candidate || !candidate.trim()) {
    return {
      client: null,
      error: 'Higgsfield credentials are not configured.',
    };
  }

  const parsed = parseHiggsfieldCredentials(candidate);
  if (!parsed) {
    return {
      client: null,
      error: 'Higgsfield credentials must be in "KEY_ID:KEY_SECRET" format.',
    };
  }

  try {
    return {
      client: createHiggsfieldClient({ credentials: parsed }),
    };
  } catch (err: any) {
    return {
      client: null,
      error: err?.message || 'Invalid Higgsfield credentials.',
    };
  }
}

/**
 * Performs a lightweight authenticated probe against the Higgsfield API to verify
 * credentials are valid before marking the provider connected.
 */
export async function verifyHiggsfieldCredentials(
  credentials: string
): Promise<{ valid: boolean; message: string }> {
  const parsed = parseHiggsfieldCredentials(credentials);
  if (!parsed) {
    return {
      valid: false,
      message: 'Higgsfield credentials must be in "KEY_ID:KEY_SECRET" format.',
    };
  }

  try {
    const res = await fetch(
      `${HIGGSFIELD_API_BASE}/requests/${HIGGSFIELD_PROBE_REQUEST_ID}/status`,
      {
        method: 'GET',
        headers: {
          Authorization: `Key ${parsed}`,
          'Content-Type': 'application/json',
        },
        signal: AbortSignal.timeout(8000),
      }
    );

    if (res.status === 401) {
      return {
        valid: false,
        message: 'Invalid Higgsfield API credentials (HTTP 401).',
      };
    }

    if (res.status === 403) {
      return {
        valid: false,
        message: 'Higgsfield account lacks credits or permission (HTTP 403).',
      };
    }

    if (res.status === 200 || res.status === 400 || res.status === 404 || res.status === 422) {
      return {
        valid: true,
        message: 'Higgsfield credentials verified.',
      };
    }

    return {
      valid: false,
      message: `Higgsfield API verification returned HTTP ${res.status}.`,
    };
  } catch (err: any) {
    return {
      valid: false,
      message: `Could not verify Higgsfield credentials: ${err?.message || 'Network error'}`,
    };
  }
}

/**
 * Generates a cinematic video clip via Higgsfield AI API using an isolated client instance.
 */
export async function generateHiggsfieldVideo(
  options: HiggsfieldVideoRequest
): Promise<HiggsfieldVideoResult> {
  const { client, error } = createIsolatedClient(
    options.credentials,
    Boolean(options.allowEnvFallback)
  );
  if (!client) {
    return {
      success: false,
      error: error || 'Higgsfield credentials are not configured.',
    };
  }

  const model = options.model || 'bytedance/seedance-2.5/text-to-video';
  const duration = options.duration || 5;
  const resolution = options.resolution || '720p';
  const aspectRatio = options.aspectRatio || '9:16';

  try {
    const result = await client.subscribe(model, {
      input: {
        prompt: options.prompt,
        duration,
        resolution,
        aspect_ratio: aspectRatio,
      },
      withPolling: true,
    });

    if (result.status === 'completed') {
      const url =
        result.video?.url ||
        (result as any).videos?.[0]?.url ||
        (result as any).output?.video_url;

      if (url) {
        return {
          success: true,
          videoUrl: url,
          requestId: result.request_id,
        };
      }
      return {
        success: false,
        requestId: result.request_id,
        error: 'Generation completed but video URL was not present in response',
      };
    }

    if (result.status === 'nsfw') {
      return {
        success: false,
        requestId: result.request_id,
        error: 'Generation flagged by safety moderation filters (NSFW)',
      };
    }

    return {
      success: false,
      requestId: result.request_id,
      error: `Generation ended with status: ${result.status}`,
    };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Failed to generate video with Higgsfield AI',
    };
  }
}

/**
 * Generates an image via Higgsfield Soul Text-to-Image for post slides using an isolated client.
 */
export async function generateHiggsfieldImage(
  options: HiggsfieldImageRequest
): Promise<HiggsfieldImageResult> {
  const { client, error } = createIsolatedClient(
    options.credentials,
    Boolean(options.allowEnvFallback)
  );
  if (!client) {
    return {
      success: false,
      error: error || 'Higgsfield credentials are not configured.',
    };
  }

  const dimMap: Record<string, string> = {
    '4:5': '1080x1350',
    '2:3': '1000x1500',
    '1:1': '1080x1080',
    '9:16': '1080x1920',
    '16:9': '1920x1080',
  };
  const widthAndHeight = dimMap[options.aspectRatio || '4:5'] || '1080x1350';

  try {
    const endpoint = (options.model || '/v1/text2image/soul') as any;
    const result = await client.subscribe(endpoint, {
      input: {
        prompt: options.prompt,
        width_and_height: widthAndHeight,
        quality: options.quality || '1080p',
        batch_size: 1,
      },
      withPolling: true,
    });

    if (result.status === 'completed') {
      const url =
        result.images?.[0]?.url ||
        (result as any).output?.image_url ||
        (result as any).image?.url;

      if (url) {
        return {
          success: true,
          imageUrl: url,
          requestId: result.request_id,
        };
      }
      return {
        success: false,
        requestId: result.request_id,
        error: 'Generation completed but image URL was missing',
      };
    }

    if (result.status === 'nsfw') {
      return {
        success: false,
        requestId: result.request_id,
        error: 'Prompt or image flagged by safety filters (NSFW)',
      };
    }

    return {
      success: false,
      requestId: result.request_id,
      error: `Higgsfield status: ${result.status}`,
    };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Failed to generate image with Higgsfield AI',
    };
  }
}

/**
 * High-level helper to generate a Hybrid Reel using Higgsfield AI as animated 9:16 B-roll
 * composited underneath brand-matched animated graphics, kinetic captions, voiceover, and SFX.
 * Falls back cleanly to standalone animated local motion Reel generator if unavailable or errors.
 */
export async function generateReelWithHiggsfield(
  postId: string,
  title: string,
  keyPoints: string[] = [],
  customCredentials?: string,
  reelData?: any,
  creativeDirection?: Partial<CreativeDirection>,
  userId?: string,
  options?: { geminiApiKey?: string }
): Promise<{
  videoUrl: string;
  localFilePath: string;
  posterUrl?: string;
  durationSeconds: number;
  scenes?: any[];
}> {
  const videoPrompt = buildRemoteReelPrompt(title, keyPoints, reelData, creativeDirection);
  const { generateLocalReelVideo } = await import('./reel-generator');
  let brollTempPath: string | undefined;

  try {
    const hfResult = await generateHiggsfieldVideo({
      prompt: videoPrompt,
      duration: 5,
      aspectRatio: '9:16',
      resolution: '720p',
      credentials: customCredentials,
      allowEnvFallback: !userId,
    });

    if (hfResult.success && hfResult.videoUrl) {
      const res = await fetch(hfResult.videoUrl, { signal: AbortSignal.timeout(60000) });
      if (res.ok) {
        const fs = await import('fs');
        const os = await import('os');
        const path = await import('path');
        const buffer = Buffer.from(await res.arrayBuffer());
        brollTempPath = path.join(os.tmpdir(), `regardless-hf-broll-${postId}-${Date.now()}.mp4`);
        fs.writeFileSync(brollTempPath, buffer);
      }
    }
  } catch (err) {
    console.warn('[Higgsfield Reel] B-roll fetch failed, falling back to pure animated motion reel:', err);
  }

  try {
    return await generateLocalReelVideo(
      postId,
      reelData,
      title,
      keyPoints,
      creativeDirection,
      userId,
      { geminiApiKey: options?.geminiApiKey, brollVideoPath: brollTempPath }
    );
  } finally {
    if (brollTempPath) {
      try {
        const fs = await import('fs');
        if (fs.existsSync(brollTempPath)) fs.unlinkSync(brollTempPath);
      } catch {}
    }
  }
}

/**
 * Generates slide image with Higgsfield AI for a carousel slide.
 */
export async function generateHiggsfieldSlideImage(
  data: {
    factLine: string;
    takeLine: string;
    slideNumber: number;
    totalSlides: number;
    imagePrompt?: string;
    creativeDirection?: Partial<CreativeDirection>;
  },
  credentials?: string,
  aspectRatio: SlideAspectRatio = '4:5',
  allowEnvFallback = false
): Promise<string | null> {
  const directionFragment = buildCreativeDirectionPromptFragment(data.creativeDirection);
  const baseVisual = data.imagePrompt?.trim()
    ? `${data.imagePrompt.trim()} (Slide headline: "${data.factLine}")`
    : `Social media slide visual for "${data.factLine}" — ${data.takeLine}`;
  const prompt = `${baseVisual}. ${directionFragment} 8k resolution, cohesive composition.`;

  const result = await generateHiggsfieldImage({
    prompt,
    aspectRatio,
    credentials,
    allowEnvFallback,
  });

  return result.success && result.imageUrl ? result.imageUrl : null;
}
