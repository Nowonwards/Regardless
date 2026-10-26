import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import os from 'os';
import sharp from 'sharp';
import { Composio } from '@composio/core';
import { prisma } from './prisma';
import { parseSlideOgImageUrl, renderSlideImageBuffer } from './og/slide-generator';

/**
 * Composio Platform client — used ONLY for social media OAuth and platform integrations (.env key).
 * Reads COMPOSIO_API_KEY from the environment.
 * Lazily initialized to prevent Next.js build-time crashes when env vars are absent.
 */
let _platformComposioClient: Composio | null = null;

export function getPlatformComposioClient(): Composio {
  if (!_platformComposioClient) {
    _platformComposioClient = new Composio({
      apiKey: process.env.COMPOSIO_API_KEY || 'dummy_api_key_for_build',
      baseURL: 'https://backend.composio.dev',
    });
  }
  return _platformComposioClient;
}

export function getComposioClient(customApiKey?: string): Composio {
  if (customApiKey && customApiKey.trim().length > 0) {
    return new Composio({
      apiKey: customApiKey.trim(),
      baseURL: 'https://backend.composio.dev',
    });
  }
  return getPlatformComposioClient();
}

/**
 * Resolves a Composio client specifically for AI post generation (Gemini text, images, Veo video).
 * MUST ONLY use the user's configured AI Composio key (from customApiKey or UserAiSetting in DB).
 * NEVER falls back to process.env.COMPOSIO_API_KEY, which is strictly reserved for platform OAuth/publishing.
 */
export async function getAiComposioClient(
  userId?: string,
  customApiKey?: string
): Promise<Composio | null> {
  const apiKey = (customApiKey?.trim()) || (userId ? await getUserAiComposioKey(userId) : null);
  if (!apiKey) {
    return null;
  }
  return new Composio({
    apiKey,
    baseURL: 'https://backend.composio.dev',
  });
}

async function getUserAiComposioKey(userId: string): Promise<string | null> {
  try {
    const setting = await prisma.userAiSetting.findUnique({
      where: { userId },
      select: { composioApiKey: true },
    });
    return setting?.composioApiKey?.trim() || null;
  } catch (err) {
    console.warn('[Composio AI] Could not query userAiSetting:', err);
    return null;
  }
}

export const composioClient = new Proxy({} as Composio, {
  get(_target, prop) {
    const client = getPlatformComposioClient();
    const val = (client as unknown as Record<string | symbol, unknown>)[prop];
    if (typeof val === 'function') {
      return val.bind(client);
    }
    return val;
  },
});

/**
 * Formats a Composio API error into a friendly, actionable string.
 * Specifically handles 401 Invalid API key from Composio to give clear directions.
 */
export function formatComposioError(error: unknown): string {
  if (!error) return 'An unexpected error occurred with Composio';

  let rawMsg = '';
  if (error instanceof Error) {
    rawMsg = error.message;
  } else if (typeof error === 'object' && error !== null) {
    const anyErr = error as any;
    rawMsg = anyErr.message || anyErr.error?.message || JSON.stringify(error);
  } else {
    rawMsg = String(error);
  }

  if (
    rawMsg.includes('Invalid API key') ||
    rawMsg.includes('APIKey_InvalidAPIKey') ||
    rawMsg.includes('"code":801') ||
    rawMsg.includes('code: 801') ||
    rawMsg.includes('code": 801') ||
    (error as any)?.status === 401 ||
    (error as any)?.code === 801
  ) {
    console.error('[Composio Platform] Invalid COMPOSIO_API_KEY in .env. Please update with an active key from dashboard.composio.dev (Platform settings).');
    return 'Social platform connection service is temporarily unavailable. Please try again later.';
  }

  return rawMsg;
}

/**
 * Toolkit slug mapping per platform.
 * Discovered from Composio — do not invent these.
 */
export const PLATFORM_TOOLKIT_SLUGS: Record<string, string> = {
  INSTAGRAM: 'instagram',
  LINKEDIN: 'linkedin',
  PINTEREST: 'pinterest',
};

export type SupportedPlatform = 'INSTAGRAM' | 'LINKEDIN' | 'PINTEREST';

// ---------------------------------------------------------------------------
// Connection management
// ---------------------------------------------------------------------------

/**
 * Generates a Composio Connect Link for the user to authenticate with
 * a social media platform.
 *
 * Uses session.authorize() — the recommended way to surface Connect Links
 * in your own UI without building an OAuth flow yourself.
 *
 * @param userId  - Stable user identifier from your DB (e.g., user.id)
 * @param platform - One of INSTAGRAM | LINKEDIN | PINTEREST
 * @param callbackUrl - Your app URL to redirect to after auth completes
 * @returns { authUrl } — send the user to this URL
 */
export async function initiatePlatformConnection(
  userId: string,
  platform: SupportedPlatform,
  callbackUrl: string
): Promise<{ authUrl: string; connectedAccountId: string }> {
  const toolkitSlug = PLATFORM_TOOLKIT_SLUGS[platform];

  try {
    // Create a session scoped to this user
    const session = await composioClient.create(userId, {
      manageConnections: { callbackUrl },
    });

    // Authorize returns a Connect Link for the specified toolkit
    const connectLink = await session.authorize(toolkitSlug);

    if (!connectLink?.redirectUrl) {
      throw new Error(
        `Composio did not return a Connect Link for ${platform}. ` +
        `Check that the "${toolkitSlug}" toolkit has managed auth enabled in your project.`
      );
    }

    return {
      authUrl: connectLink.redirectUrl,
      connectedAccountId: connectLink.id ?? '',
    };
  } catch (err) {
    const formatted = formatComposioError(err);
    throw new Error(formatted);
  }
}

/**
 * Checks the current connection status for a user on a given platform.
 * Uses connectedAccounts.list with toolkit filter — no session required.
 */
export async function getPlatformConnectionStatus(
  userId: string,
  platform: SupportedPlatform
): Promise<{ connected: boolean; connectedAccountId?: string }> {
  try {
    const toolkitSlug = PLATFORM_TOOLKIT_SLUGS[platform];

    const result = await composioClient.connectedAccounts.list({
      userIds: [userId],
      toolkitSlugs: [toolkitSlug],
      statuses: ['ACTIVE'],
      limit: 1,
    });

    if (!result.items || result.items.length === 0) {
      return { connected: false };
    }

    return {
      connected: true,
      connectedAccountId: result.items[0].id,
    };
  } catch (error) {
    console.warn(`[Composio] getPlatformConnectionStatus for ${platform}:`, formatComposioError(error));
    return { connected: false };
  }
}

/**
 * Disconnects all active connections for a user on a given platform.
 */
export async function disconnectPlatform(
  userId: string,
  platform: SupportedPlatform
): Promise<void> {
  const toolkitSlug = PLATFORM_TOOLKIT_SLUGS[platform];

  const result = await composioClient.connectedAccounts.list({
    userIds: [userId],
    toolkitSlugs: [toolkitSlug],
    limit: 10,
  });

  if (!result.items || result.items.length === 0) {
    return;
  }

  for (const account of result.items) {
    await composioClient.connectedAccounts.delete(account.id);
  }
}

// ---------------------------------------------------------------------------
// Publishing via sessions
// ---------------------------------------------------------------------------

/**
 * Prepares and converts a slide image into a standard JPEG buffer.
 * Supports data URLs, dynamic OG URLs, and external HTTP URLs.
 */
async function prepareMediaJpeg(
  mediaUrl: string,
  index: number
): Promise<{ buffer: Buffer; filename: string }> {
  let rawBuffer: Buffer;

  if (mediaUrl.startsWith('data:image/')) {
    const base64Data = mediaUrl.split(',')[1];
    rawBuffer = Buffer.from(base64Data, 'base64');
  } else {
    const slideData = parseSlideOgImageUrl(mediaUrl);
    if (slideData) {
      rawBuffer = await renderSlideImageBuffer(slideData);
    } else {
      const res = await fetch(mediaUrl);
      if (!res.ok) {
        throw new Error(
          `Failed to download slide image ${index + 1} (${res.status} ${res.statusText})`
        );
      }
      const contentType = res.headers.get('content-type') || '';
      rawBuffer = Buffer.from(await res.arrayBuffer());

      const isHtml =
        contentType.includes('text/html') ||
        rawBuffer.slice(0, 50).toString().trim().toLowerCase().startsWith('<!doctype') ||
        rawBuffer.slice(0, 50).toString().trim().toLowerCase().startsWith('<html');

      if (isHtml) {
        throw new Error(
          `Slide image ${index + 1} returned an HTML document instead of an image.`
        );
      }
    }
  }

  const jpegBuffer = await sharp(rawBuffer)
    .jpeg({ quality: 95, chromaSubsampling: '4:4:4' })
    .toBuffer();

  return {
    buffer: jpegBuffer,
    filename: `regardless_slide_${Date.now()}_${index}.jpg`,
  };
}

/**
 * Publishes content to Instagram via Composio.
 */
async function publishInstagramContent(
  session: Awaited<ReturnType<typeof composioClient.create>>,
  content: {
    caption?: string;
    mediaUrls: string[];
    mediaType: 'image' | 'video' | 'carousel';
    hashtags?: string[];
    altText?: string;
  }
): Promise<{ postId: string; url: string }> {
  let fullCaption = content.caption || '';
  if (content.hashtags && content.hashtags.length > 0) {
    const tagString = content.hashtags
      .map((t) => (t.startsWith('#') ? t : `#${t}`))
      .join(' ');
    if (!fullCaption.includes(content.hashtags[0])) {
      fullCaption = `${fullCaption}\n\n${tagString}`.trim();
    }
  }

  const tempFilesToClean: string[] = [];

  try {
    const uploadedFiles: Array<{ name: string; mimetype: string; s3key: string }> = [];

    for (let i = 0; i < content.mediaUrls.length; i++) {
      const { buffer, filename } = await prepareMediaJpeg(content.mediaUrls[i], i);
      const tempPath = path.join(os.tmpdir(), filename);
      fs.writeFileSync(tempPath, buffer);
      tempFilesToClean.push(tempPath);

      const uploaded = await composioClient.files.upload({
        file: tempPath,
        toolSlug: 'INSTAGRAM_CREATE_CAROUSEL_CONTAINER',
        toolkitSlug: 'instagram',
      });
      (uploaded as { mimetype?: string }).mimetype = 'image/jpeg';
      uploadedFiles.push(uploaded as { name: string; mimetype: string; s3key: string });
    }

    if (uploadedFiles.length === 0) {
      throw new Error('No valid slide images found to publish to Instagram');
    }

    let containerId: string | number | undefined;

    if (uploadedFiles.length > 1 || content.mediaType === 'carousel') {
      const containerRes = await session.execute('INSTAGRAM_CREATE_CAROUSEL_CONTAINER', {
        ig_user_id: 'me',
        caption: fullCaption,
        child_image_files: uploadedFiles,
      });

      if (containerRes.error) {
        throw new Error(containerRes.error || 'Failed to create Instagram carousel container');
      }

      const data = containerRes.data as Record<string, unknown> | undefined;
      containerId = (data?.id || data?.creation_id || (containerRes as any).creation_id) as
        | string
        | number;
    } else {
      const containerRes = await session.execute('INSTAGRAM_POST_IG_USER_MEDIA', {
        ig_user_id: 'me',
        caption: fullCaption,
        image_file: uploadedFiles[0],
      });

      if (containerRes.error) {
        throw new Error(containerRes.error || 'Failed to create Instagram media container');
      }

      const data = containerRes.data as Record<string, unknown> | undefined;
      containerId = (data?.id || data?.creation_id || (containerRes as any).creation_id) as
        | string
        | number;
    }

    if (!containerId) {
      throw new Error('Instagram container created but no container ID returned');
    }

    const pubRes = await session.execute('INSTAGRAM_POST_IG_USER_MEDIA_PUBLISH', {
      ig_user_id: 'me',
      creation_id: String(containerId),
      max_wait_seconds: 60,
    });

    if (pubRes.error) {
      throw new Error(pubRes.error || 'Failed to publish Instagram media container');
    }

    const pubData = (pubRes.data as Record<string, string>) ?? {};
    const publishedPostId = pubData.id ?? pubData.post_id ?? String(containerId);
    const publishedUrl = pubData.permalink ?? pubData.url ?? pubData.post_url ?? '';

    return {
      postId: publishedPostId,
      url: publishedUrl,
    };
  } finally {
    for (const f of tempFilesToClean) {
      try {
        if (fs.existsSync(f)) fs.unlinkSync(f);
      } catch {}
    }
  }
}

/**
 * Publishes content to LinkedIn via Composio using LINKEDIN_CREATE_LINKED_IN_POST.
 */
async function publishLinkedInContent(
  session: Awaited<ReturnType<typeof composioClient.create>>,
  content: {
    caption?: string;
    mediaUrls: string[];
    mediaType: 'image' | 'video' | 'carousel';
    hashtags?: string[];
    altText?: string;
  }
): Promise<{ postId: string; url: string }> {
  let fullCaption = (content.caption || '').trim();
  if (content.hashtags && content.hashtags.length > 0) {
    const tagString = content.hashtags
      .map((t) => (t.startsWith('#') ? t : `#${t}`))
      .join(' ');
    if (!fullCaption.includes(content.hashtags[0])) {
      fullCaption = `${fullCaption}\n\n${tagString}`.trim();
    }
  }

  if (!fullCaption && content.altText) {
    fullCaption = content.altText.trim();
  }
  if (!fullCaption) {
    fullCaption = 'Published via Regardless';
  }

  if (fullCaption.length > 3000) {
    fullCaption = `${fullCaption.slice(0, 2997)}...`;
  }

  // Retrieve author member URN from connected account profile
  let authorUrn = '';
  try {
    const myInfoRes = await session.execute('LINKEDIN_GET_MY_INFO', {});
    const myInfoData = myInfoRes?.data as { id?: string } | undefined;
    if (myInfoData?.id) {
      authorUrn = `urn:li:person:${myInfoData.id}`;
    }
  } catch (err) {
    console.warn('[Composio] Could not retrieve profile via LINKEDIN_GET_MY_INFO:', err);
  }

  if (!authorUrn) {
    try {
      const whoAmI = await session.execute('LINKEDIN_WHO_AM_I', {});
      const whoData = whoAmI?.data as { id?: string } | undefined;
      if (whoData?.id) {
        authorUrn = `urn:li:person:${whoData.id}`;
      }
    } catch (err) {
      console.warn('[Composio] Could not retrieve profile via LINKEDIN_WHO_AM_I:', err);
    }
  }

  if (!authorUrn) {
    throw new Error(
      'Unable to identify your LinkedIn profile ID. Please reconnect LinkedIn in Settings.'
    );
  }

  const tempFilesToClean: string[] = [];

  try {
    const uploadedFiles: Array<{ name: string; mimetype: string; s3key: string }> = [];

    if (content.mediaUrls && content.mediaUrls.length > 0) {
      for (let i = 0; i < content.mediaUrls.length; i++) {
        try {
          const { buffer, filename } = await prepareMediaJpeg(content.mediaUrls[i], i);
          const tempPath = path.join(os.tmpdir(), filename);
          fs.writeFileSync(tempPath, buffer);
          tempFilesToClean.push(tempPath);

          const uploaded = await composioClient.files.upload({
            file: tempPath,
            toolSlug: 'LINKEDIN_CREATE_LINKED_IN_POST',
            toolkitSlug: 'linkedin',
          });
          (uploaded as { mimetype?: string }).mimetype = 'image/jpeg';
          uploadedFiles.push(uploaded as { name: string; mimetype: string; s3key: string });
        } catch (mediaErr) {
          console.warn(`[Composio] Failed to process slide ${i + 1} for LinkedIn:`, mediaErr);
        }
      }
    }

    const payload: Record<string, unknown> = {
      author: authorUrn,
      commentary: fullCaption,
      visibility: 'PUBLIC',
      lifecycleState: 'PUBLISHED',
    };

    if (uploadedFiles.length > 0) {
      payload.images = uploadedFiles;
    }

    const result = await session.execute('LINKEDIN_CREATE_LINKED_IN_POST', payload);

    if (result.error) {
      console.error('[Composio] LINKEDIN_CREATE_LINKED_IN_POST execution error:', result.error);
      throw new Error(result.error || 'Publishing to LinkedIn failed');
    }

    const data = (result.data as Record<string, unknown>) ?? {};
    const postId = String(data.id || data.post_id || data.postId || data.urn || '');
    let postUrl = String(data.url || data.post_url || data.permalink || '');
    if (!postUrl && postId) {
      postUrl = `https://www.linkedin.com/feed/update/${postId}/`;
    }

    return {
      postId,
      url: postUrl,
    };
  } finally {
    for (const f of tempFilesToClean) {
      try {
        if (fs.existsSync(f)) fs.unlinkSync(f);
      } catch {}
    }
  }
}

/**
 * Publishes content to a connected social media platform.
 * Creates a session for the user and executes the appropriate Composio tool.
 *
 * @param userId - Stable user ID
 * @param platform - Target platform
 * @param content - Post content
 */
export async function publishToPlatform(
  userId: string,
  platform: SupportedPlatform,
  content: {
    caption?: string;
    mediaUrls: string[];
    mediaType: 'image' | 'video' | 'carousel';
    hashtags?: string[];
    altText?: string;
  }
): Promise<{ postId: string; url: string }> {
  try {
    const session = await composioClient.create(userId);

    if (platform === 'INSTAGRAM') {
      return await publishInstagramContent(session, content);
    }

    if (platform === 'LINKEDIN') {
      return await publishLinkedInContent(session, content);
    }

    const toolNameMap: Record<SupportedPlatform, string> = {
      INSTAGRAM: 'INSTAGRAM_CREATE_POST',
      LINKEDIN: 'LINKEDIN_CREATE_LINKED_IN_POST',
      PINTEREST: 'PINTEREST_CREATE_PIN',
    };

    const toolName = toolNameMap[platform];

    let fullCaption = content.caption || '';
    if (content.hashtags && content.hashtags.length > 0) {
      const tagString = content.hashtags
        .map((t) => (t.startsWith('#') ? t : `#${t}`))
        .join(' ');
      if (!fullCaption.includes(content.hashtags[0])) {
        fullCaption = `${fullCaption}\n\n${tagString}`.trim();
      }
    }

    const payload: Record<string, unknown> = {
      caption: fullCaption,
      media_urls: content.mediaUrls,
      media_type: content.mediaType,
      hashtags: content.hashtags,
      alt_text: content.altText,
      text: fullCaption,
      media: content.mediaUrls,
      mediaUrls: content.mediaUrls,
    };

    const result = await session.execute(toolName, payload);

    if (result.error) {
      console.error(`[Composio] ${toolName} execution error:`, result.error);
      throw new Error(result.error || `Publishing to ${platform} failed`);
    }

    const data = (result.data as Record<string, string>) ?? {};
    return {
      postId: data.post_id ?? data.id ?? data.postId ?? data.pin_id ?? '',
      url: data.post_url ?? data.permalink ?? data.url ?? data.pin_url ?? '',
    };
  } catch (err) {
    const formatted = formatComposioError(err);
    throw new Error(formatted);
  }
}

// ---------------------------------------------------------------------------
// Typography slide image generation via Composio Google Gemini
// ---------------------------------------------------------------------------

export interface SlideTypographyData {
  factLine: string;
  takeLine: string;
  slideNumber: number;
  totalSlides: number;
  handle?: string;
}

/**
 * Builds the exact prompt for typography-rendered Instagram carousel slides.
 */
export function formatSlideTypographyPrompt(data: SlideTypographyData): string {
  const handle = data.handle || '@regardless.ai';
  const cleanFact = data.factLine.replace(/[\n\r]+/g, ' ').trim();
  const cleanTake = data.takeLine.replace(/[\n\r]+/g, ' ').trim();

  return `You are generating the actual slide image for the user's Instagram carousel — not a concept photo to be captioned later. The text below MUST be rendered as visible typography inside the image itself. This is a text slide, not an illustration.

DO NOT generate: abstract concept photography, metaphor objects (scales, padlocks, glowing folders, gavels, laptops, office scenes), stock-photo style imagery, or any image where the words are implied rather than shown. If there is no legible text rendered in the image, the output is wrong.

RENDER THIS EXACT TEXT INTO THE IMAGE:
- Headline/fact line: "${cleanFact}"
- Take/insight line: "${cleanTake}"
- Slide counter: "${data.slideNumber}/${data.totalSlides}"
- Handle: "${handle}"

VISUAL STYLE (apply exactly, every slide, no variation)
- Background: flat solid dark color, hex #12141C. No photos, no textures, no gradients, no neon glow.
- Headline text: bold sans-serif, off-white (#F5F4FA), large, sentence case, positioned in the upper-to-middle two-thirds of the frame.
- Take/insight text: regular weight, muted gray (#9C98AE), smaller than the headline, directly below it.
- Accent color #8B7FE8 used only on the single most important word/number in the headline — solid color fill, never glow or outline.
- Short accent-colored divider line between headline and take text.
- Counter badge top-right: pill shape, thin border, small text, format "${data.slideNumber}/${data.totalSlides}".
- Handle bottom-left, small and muted "${handle}".
- Portrait orientation, Instagram carousel aspect ratio (4:5).

TEXT RULES
- Keep the headline to one short sentence — if it's long, it will render illegibly. Do not paraphrase or shorten the provided text; if it's too long for clean rendering, that's a signal to shorten it at the copy stage, not here.
- No decorative or script fonts. Clean, highly legible sans-serif only — has to be readable at thumbnail size on a phone.
- Do not add any text beyond what's specified above (no extra taglines, no watermarks, no made-up captions).`;
}

/**
 * Builds a prompt for Gemini AI image generation for a carousel or post slide
 */
export function buildGeminiImagePrompt(data: {
  headline: string;
  theme?: string;
  topic?: string;
}): string {
  const theme = data.theme || 'sleek modern high-tech developer aesthetic, clean dark mode';
  const topic = data.topic || data.headline;
  return `A visually stunning, high-resolution aesthetic editorial tech visual illustrating: "${topic} - ${data.headline}". Theme: ${theme}. Style: clean cinematic digital artwork, elegant glowing neon accents in cyan and violet, obsidian dark background, crisp minimalism, studio lighting, high contrast, 8k resolution, suitable for a professional tech carousel slide.`;
}

/**
 * Generates an image for post slides using Composio's Google Gemini image tool.
 *
 * @param promptOrData - Visual description string or structured typography data
 * @param userId - Stable user ID
 * @param aspectRatio - Target aspect ratio: '4:5' | '1:1' | '16:9' | '9:16' | '2:3'
 * @param customApiKey - Optional user-provided Composio AI key
 * @returns Public URL of the generated image or null
 */
export async function generateSlideImage(
  promptOrData: string | SlideTypographyData,
  userId: string = 'default-user',
  aspectRatio: '1:1' | '4:5' | '16:9' | '9:16' | '2:3' = '4:5',
  customApiKey?: string
): Promise<string | null> {
  try {
    const aiClient = await getAiComposioClient(userId, customApiKey);
    if (!aiClient) {
      console.log('[Composio Gemini Image] No user Composio API key configured in AI Settings; skipping AI image generation.');
      return null;
    }

    const finalPrompt = typeof promptOrData === 'string'
      ? promptOrData
      : buildGeminiImagePrompt({
          headline: promptOrData.factLine,
          topic: promptOrData.takeLine,
        });

    const session = await aiClient.create(userId);
    const result = await session.execute('GEMINI_GENERATE_IMAGE', {
      prompt: finalPrompt,
      aspect_ratio: aspectRatio === '4:5' ? '4:5' : aspectRatio,
      model: 'gemini-2.5-flash-image',
    });

    if (result.error) {
      console.warn('[Composio Gemini Image] Execution error:', result.error);
      return null;
    }

    const data = result.data as any;
    const s3url = data?.image?.s3url || data?.image_url || data?.url;
    return s3url || null;
  } catch (error) {
    console.error('[Composio Gemini Image] Failed to generate image:', error);
    return null;
  }
}

/**
 * Generates an AI video using Google Veo via Composio's GEMINI_GENERATE_VIDEOS tool.
 *
 * @param prompt - Text prompt describing the cinematic video
 * @param durationSeconds - Video duration: 4, 6, or 8 seconds (Google Veo requirement)
 * @param aspectRatio - Target aspect ratio: '9:16' | '16:9'
 * @param userId - Stable user ID
 * @param customApiKey - Optional user-provided Composio AI key
 * @returns Public URL of the generated video file or null
 */
export async function generateVeoVideo(
  prompt: string,
  durationSeconds: 4 | 6 | 8 = 4,
  aspectRatio: '9:16' | '16:9' = '9:16',
  userId: string = 'default-user',
  customApiKey?: string
): Promise<string | null> {
  try {
    const aiClient = await getAiComposioClient(userId, customApiKey);
    if (!aiClient) {
      console.log('[Composio Veo] No user Composio API key configured in AI Settings; skipping Veo video generation.');
      return null;
    }

    const session = await aiClient.create(userId);
    console.log(`[Composio Veo] Initiating video generation (${durationSeconds}s, ${aspectRatio})...`);
    
    const result = await session.execute('GEMINI_GENERATE_VIDEOS', {
      prompt,
      duration_seconds: durationSeconds,
      aspect_ratio: aspectRatio,
    });

    const opName = (result.data as any)?.operation_name;
    if (result.error || !opName) {
      console.warn('[Composio Veo] Video initiate error:', result.error || result.data);
      return null;
    }

    console.log(`[Composio Veo] Operation: ${opName}. Polling for completion...`);

    // Poll using GEMINI_WAIT_FOR_VIDEO
    const pollResult = await session.execute('GEMINI_WAIT_FOR_VIDEO', {
      operation_name: opName,
      poll_interval_seconds: 5,
      max_wait_seconds: 90,
    });

    const videoUrl = (pollResult.data as any)?.video_file?.s3url;
    if (pollResult.error || !videoUrl) {
      console.warn('[Composio Veo] Poll returned error or missing file:', pollResult.error || pollResult.data);
      return null;
    }

    console.log('[Composio Veo] Video successfully generated:', videoUrl);
    return videoUrl;
  } catch (error) {
    console.error('[Composio Veo] Video generation failed:', error);
    return null;
  }
}

/**
 * Generates text or structured draft content using Composio's GEMINI_GENERATE_CONTENT tool.
 */
export async function generateGeminiText(
  prompt: string,
  systemInstruction?: string,
  userId: string = 'default-user',
  customApiKey?: string
): Promise<string | null> {
  try {
    const aiClient = await getAiComposioClient(userId, customApiKey);
    if (!aiClient) {
      console.log('[Composio Gemini Text] No user Composio API key configured in AI Settings; skipping text generation.');
      return null;
    }

    const session = await aiClient.create(userId);
    const result = await session.execute('GEMINI_GENERATE_CONTENT', {
      prompt,
      model: 'gemini-2.5-flash',
      system_instruction: systemInstruction,
    });

    if (result.error) {
      console.warn('[Composio Gemini Text] Execution error:', result.error);
      return null;
    }

    const data = result.data as any;
    const text =
      data?.text ||
      data?.candidates?.[0]?.content?.parts?.[0]?.text ||
      data?.results?.[0]?.response?.data?.text ||
      (typeof data === 'string' ? data : null);

    return text || null;
  } catch (error) {
    console.error('[Composio Gemini Text] Failed to generate text:', error);
    return null;
  }
}

/**
 * Downloads a video from a remote URL (e.g. S3 from Google Veo) and stores it locally in public/reels/
 */
export async function downloadAndStoreVideoLocally(
  remoteUrl: string,
  fileName: string
): Promise<{ videoUrl: string; localFilePath: string } | null> {
  try {
    const dir = path.join(process.cwd(), 'public', 'reels');
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const localFilePath = path.join(dir, fileName);
    const res = await fetch(remoteUrl);
    if (!res.ok) throw new Error(`HTTP ${res.status} fetching video from ${remoteUrl}`);
    const buffer = Buffer.from(await res.arrayBuffer());
    await fs.promises.writeFile(localFilePath, buffer);
    return {
      videoUrl: `/reels/${fileName}`,
      localFilePath: `public/reels/${fileName}`,
    };
  } catch (err) {
    console.error('[Composio Video] Failed to download and store video locally:', err);
    return null;
  }
}

/**
 * Generates a short video using Composio Google Veo/Gemini, and stores it locally in public/reels/.
 * If remote generation fails or is unsupported, falls back to the local motion Reel compiler.
 */
export async function generateReelWithGemini(
  postId: string,
  title: string,
  keyPoints: string[] = [],
  userId: string = 'default-user',
  reelData?: any,
  customApiKey?: string
): Promise<{
  videoUrl: string;
  localFilePath: string;
  posterUrl: string;
  durationSeconds: number;
  scenes?: any[];
}> {
  const videoFileName = `reel-${postId}.mp4`;
  const posterFileName = `poster-${postId}.png`;
  const videoPrompt = `Vertical 9:16 high-tech cinematic motion visual for social media video: "${title}". Key insights: ${keyPoints.slice(0, 3).join(', ')}. Aesthetic: sharp, high contrast, clean cyberpunk developer studio, sleek animations, premium editorial style.`;

  try {
    const aiClient = await getAiComposioClient(userId, customApiKey);
    if (aiClient) {
      console.log(`[Composio Gemini Video] Generating Veo video for post ${postId}...`);
      const remoteUrl = await generateVeoVideo(videoPrompt, 6, '9:16', userId, customApiKey);
      if (remoteUrl) {
        const localResult = await downloadAndStoreVideoLocally(remoteUrl, videoFileName);
        if (localResult) {
          console.log(`[Composio Gemini Video] Successfully saved local video to ${localResult.localFilePath}`);
          return {
            videoUrl: localResult.videoUrl,
            localFilePath: localResult.localFilePath,
            posterUrl: `/reels/${posterFileName}`,
            durationSeconds: 6,
            scenes: reelData?.scenes || [],
          };
        }
      }
    } else {
      console.log('[Composio Gemini Video] No user Composio API key in AI Settings; using local motion generator.');
    }
  } catch (err) {
    console.warn('[Composio Gemini Video] Remote generation failed, using local generator fallback:', err);
  }

  // Fallback to local reel generator so the user always has a functioning video
  const { generateLocalReelVideo } = await import('./video/reel-generator');
  return generateLocalReelVideo(postId, reelData, title, keyPoints);
}