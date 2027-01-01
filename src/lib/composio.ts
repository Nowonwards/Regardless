import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import os from 'os';
import sharp from 'sharp';
import { Composio } from '@composio/core';
import { prisma } from './prisma';
import { parseSlideOgImageUrl, renderSlideImageBuffer } from './og/slide-generator';
import {
  CreativeDirection,
  SlideTypographyData,
  buildCreativeDirectionPromptFragment,
  buildGeminiImagePrompt,
  buildRemoteReelPrompt,
} from './creative-direction';
import { saveAssetFile } from './storage/local-storage';
import { decryptSecret } from './crypto';
import { appendAffiliateDisclosure } from './pinterest-affiliate';
import type { PinterestBoard, PostAnalytics } from '@/types';

export type { SlideTypographyData };
export { buildGeminiImagePrompt };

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
    return decryptSecret(setting?.composioApiKey)?.trim() || null;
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
 * Loads a video buffer from a local `public/` path or a remote HTTP(S) URL.
 */
async function prepareMediaVideo(
  mediaUrl: string,
  index: number
): Promise<{ buffer: Buffer; filename: string }> {
  // Check if the URL maps to a local file under public/ (e.g. /reels/reel-123.mp4 or http://localhost:3000/reels/...)
  let pathname = mediaUrl;
  try {
    if (mediaUrl.startsWith('http://') || mediaUrl.startsWith('https://')) {
      pathname = new URL(mediaUrl).pathname;
    }
  } catch {
    // Keep original string if URL parsing fails
  }

  const normalizedRel = pathname.replace(/^\/+/, '');
  const localPublicPath = path.join(process.cwd(), 'public', normalizedRel);
  if (normalizedRel.startsWith('reels/') && fs.existsSync(localPublicPath)) {
    const buffer = await fs.promises.readFile(localPublicPath);
    return {
      buffer,
      filename: `regardless_video_${Date.now()}_${index}.mp4`,
    };
  }

  const res = await fetch(mediaUrl);
  if (!res.ok) {
    throw new Error(
      `Failed to download video ${index + 1} (${res.status} ${res.statusText})`
    );
  }
  const buffer = Buffer.from(await res.arrayBuffer());
  return {
    buffer,
    filename: `regardless_video_${Date.now()}_${index}.mp4`,
  };
}

/**
 * Formats caption + hashtags into a single platform caption string.
 */
function formatCaptionWithHashtags(caption?: string, hashtags?: string[]): string {
  let fullCaption = (caption || '').trim();
  if (hashtags && hashtags.length > 0) {
    const tagString = hashtags
      .map((t) => (t.startsWith('#') ? t : `#${t}`))
      .join(' ');
    if (!fullCaption.includes(hashtags[0])) {
      fullCaption = `${fullCaption}\n\n${tagString}`.trim();
    }
  }
  return fullCaption;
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
  const fullCaption = formatCaptionWithHashtags(content.caption, content.hashtags);
  const tempFilesToClean: string[] = [];

  try {
    let containerId: string | number | undefined;

    if (content.mediaType === 'video') {
      if (!content.mediaUrls || content.mediaUrls.length === 0) {
        throw new Error('No video URL found to publish Instagram Reel');
      }

      const { buffer, filename } = await prepareMediaVideo(content.mediaUrls[0], 0);
      const tempPath = path.join(os.tmpdir(), filename);
      fs.writeFileSync(tempPath, buffer);
      tempFilesToClean.push(tempPath);

      const uploaded = await composioClient.files.upload({
        file: tempPath,
        toolSlug: 'INSTAGRAM_POST_IG_USER_MEDIA',
        toolkitSlug: 'instagram',
      });
      (uploaded as { mimetype?: string }).mimetype = 'video/mp4';

      const containerRes = await session.execute('INSTAGRAM_POST_IG_USER_MEDIA', {
        ig_user_id: 'me',
        caption: fullCaption,
        media_type: 'REELS',
        video_file: uploaded,
      });

      if (containerRes.error) {
        throw new Error(containerRes.error || 'Failed to create Instagram Reel container');
      }

      const data = containerRes.data as Record<string, unknown> | undefined;
      containerId = (data?.id || data?.creation_id || (containerRes as any).creation_id) as
        | string
        | number;
    } else {
      const isCarousel = content.mediaUrls.length > 1 || content.mediaType === 'carousel';
      const uploadToolSlug = isCarousel
        ? 'INSTAGRAM_CREATE_CAROUSEL_CONTAINER'
        : 'INSTAGRAM_POST_IG_USER_MEDIA';
      const uploadedFiles: Array<{ name: string; mimetype: string; s3key: string }> = [];

      for (let i = 0; i < content.mediaUrls.length; i++) {
        const { buffer, filename } = await prepareMediaJpeg(content.mediaUrls[i], i);
        const tempPath = path.join(os.tmpdir(), filename);
        fs.writeFileSync(tempPath, buffer);
        tempFilesToClean.push(tempPath);

        const uploaded = await composioClient.files.upload({
          file: tempPath,
          toolSlug: uploadToolSlug,
          toolkitSlug: 'instagram',
        });
        (uploaded as { mimetype?: string }).mimetype = 'image/jpeg';
        uploadedFiles.push(uploaded as { name: string; mimetype: string; s3key: string });
      }

      if (uploadedFiles.length === 0) {
        throw new Error('No valid slide images found to publish to Instagram');
      }

      if (isCarousel) {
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
    let result: Awaited<ReturnType<typeof session.execute>>;

    if (content.mediaType === 'video' && content.mediaUrls && content.mediaUrls.length > 0) {
      const { buffer, filename } = await prepareMediaVideo(content.mediaUrls[0], 0);
      const tempPath = path.join(os.tmpdir(), filename);
      fs.writeFileSync(tempPath, buffer);
      tempFilesToClean.push(tempPath);

      const uploadedVideo = await composioClient.files.upload({
        file: tempPath,
        toolSlug: 'LINKEDIN_CREATE_VIDEO_POST',
        toolkitSlug: 'linkedin',
      });
      (uploadedVideo as { mimetype?: string }).mimetype = 'video/mp4';

      result = await session.execute('LINKEDIN_CREATE_VIDEO_POST', {
        author: authorUrn,
        commentary: fullCaption,
        video: uploadedVideo,
        visibility: 'PUBLIC',
        lifecycleState: 'PUBLISHED',
      });

      if (result.error) {
        console.error('[Composio] LINKEDIN_CREATE_VIDEO_POST execution error:', result.error);
        throw new Error(result.error || 'Publishing video to LinkedIn failed');
      }
    } else {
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

      result = await session.execute('LINKEDIN_CREATE_LINKED_IN_POST', payload);

      if (result.error) {
        console.error('[Composio] LINKEDIN_CREATE_LINKED_IN_POST execution error:', result.error);
        throw new Error(result.error || 'Publishing to LinkedIn failed');
      }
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
 * Fetches the user's connected Pinterest boards via Composio PINTEREST_LIST_BOARDS.
 */
export async function listPinterestBoards(userId: string): Promise<PinterestBoard[]> {
  try {
    const session = await composioClient.create(userId);
    const boardsRes = await session.execute('PINTEREST_LIST_BOARDS', {});
    if (boardsRes.error) {
      throw new Error(String(boardsRes.error));
    }

    const boardsData = boardsRes.data as Record<string, unknown> | undefined;
    const rawList = (boardsData?.items || boardsData?.boards || []) as Array<Record<string, unknown>>;

    return rawList
      .filter((b) => b && (b.id || b.name))
      .map((b) => ({
        id: String(b.id || ''),
        name: String(b.name || 'Untitled Board'),
        ...(typeof b.description === 'string' && b.description ? { description: b.description } : {}),
        ...(typeof b.privacy === 'string' ? { privacy: b.privacy } : {}),
        ...(typeof b.pin_count === 'number' ? { pinCount: b.pin_count } : {}),
      }))
      .filter((b) => b.id.length > 0);
  } catch (err) {
    throw new Error(formatComposioError(err));
  }
}

/**
 * Creates a new Pinterest board on the user's connected Pinterest account via Composio.
 * Defaults to PUBLIC privacy (SECRET requires boards:write_secret scope).
 */
export async function createPinterestBoard(
  userId: string,
  params: {
    name: string;
    description?: string;
    privacy?: 'PUBLIC' | 'SECRET';
  }
): Promise<PinterestBoard> {
  const cleanName = params.name.trim();
  if (!cleanName || cleanName.length > 50) {
    throw new Error('Board name is required and must be 50 characters or fewer.');
  }

  const basePayload: Record<string, unknown> = {
    name: cleanName,
  };
  if (params.description?.trim()) {
    basePayload.description = params.description.trim().slice(0, 500);
  }
  const desiredPrivacy = params.privacy === 'SECRET' ? 'SECRET' : 'PUBLIC';

  try {
    const session = await composioClient.create(userId);
    let res = await session.execute('PINTEREST_CREATE_BOARD', {
      ...basePayload,
      privacy: desiredPrivacy,
    });

    if (res.error && /privacy/i.test(String(res.error))) {
      res = await session.execute('PINTEREST_CREATE_BOARD', basePayload);
    }

    if (res.error) {
      throw new Error(String(res.error));
    }

    const data = (res.data || {}) as Record<string, unknown>;
    const id = String(data.id ?? data.board_id ?? '').trim();
    if (!id) {
      throw new Error('Pinterest board was created but no board ID was returned.');
    }

    return {
      id,
      name: String(data.name || cleanName),
      ...(typeof data.description === 'string' && data.description
        ? { description: data.description }
        : params.description?.trim()
          ? { description: params.description.trim() }
          : {}),
      privacy: typeof data.privacy === 'string' ? data.privacy : desiredPrivacy,
      ...(typeof data.pin_count === 'number' ? { pinCount: data.pin_count } : { pinCount: 0 }),
    };
  } catch (err) {
    throw new Error(formatComposioError(err));
  }
}

/**
 * Publishes a Pin to Pinterest via Composio using PINTEREST_LIST_BOARDS + PINTEREST_CREATE_PIN.
 */
async function publishPinterestContent(
  session: Awaited<ReturnType<typeof composioClient.create>>,
  content: {
    caption?: string;
    mediaUrls: string[];
    mediaType: 'image' | 'video' | 'carousel';
    hashtags?: string[];
    altText?: string;
    link?: string;
    boardId?: string;
    title?: string;
    affiliateDisclosure?: boolean;
  }
): Promise<{ postId: string; url: string }> {
  const rawDescription = formatCaptionWithHashtags(content.caption, content.hashtags);
  const fullDescription = appendAffiliateDisclosure(rawDescription, content.affiliateDisclosure);

  if (!content.mediaUrls || content.mediaUrls.length === 0) {
    throw new Error('No media URL found to publish to Pinterest');
  }

  let boardId = content.boardId?.trim() || '';
  if (!boardId) {
    // Resolve fallback target board_id from the user's Pinterest boards
    const boardsRes = await session.execute('PINTEREST_LIST_BOARDS', {});
    if (boardsRes.error) {
      throw new Error(boardsRes.error || 'Failed to fetch Pinterest boards');
    }

    const boardsData = boardsRes.data as Record<string, unknown> | undefined;
    const boardList = (boardsData?.items || boardsData?.boards || []) as Array<{ id?: string }>;
    boardId = boardList[0]?.id || '';
  }

  if (!boardId) {
    throw new Error(
      'No Pinterest board found on your connected account. Please create a board on Pinterest first.'
    );
  }

  const { buffer } = await prepareMediaJpeg(content.mediaUrls[0], 0);
  const titleLine = (content.title || content.caption || content.altText || 'Published via Regardless')
    .split('\n')[0]
    .trim()
    .slice(0, 100);

  const payload: Record<string, unknown> = {
    board_id: boardId,
    title: titleLine || 'Published via Regardless',
    description: fullDescription.slice(0, 800),
    media_source: {
      source_type: 'image_base64',
      content_type: 'image/jpeg',
      data: buffer.toString('base64'),
    },
  };

  if (content.link && /^https?:\/\//i.test(content.link.trim())) {
    payload.link = content.link.trim();
  }

  if (content.altText) {
    payload.alt_text = content.altText.slice(0, 500);
  }

  const result = await session.execute('PINTEREST_CREATE_PIN', payload);
  if (result.error) {
    console.error('[Composio] PINTEREST_CREATE_PIN execution error:', result.error);
    throw new Error(result.error || 'Publishing to Pinterest failed');
  }

  const data = (result.data as Record<string, string>) ?? {};
  const pinId = data.id ?? data.pin_id ?? '';
  const pinUrl = data.pin_url ?? data.url ?? (pinId ? `https://www.pinterest.com/pin/${pinId}/` : '');

  return {
    postId: pinId,
    url: pinUrl,
  };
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
    link?: string;
    boardId?: string;
    title?: string;
    affiliateDisclosure?: boolean;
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

    if (platform === 'PINTEREST') {
      return await publishPinterestContent(session, content);
    }

    throw new Error(`Unsupported platform: ${platform}`);
  } catch (err) {
    const formatted = formatComposioError(err);
    throw new Error(formatted);
  }
}

// ---------------------------------------------------------------------------
// Cross-platform post analytics via Composio
// ---------------------------------------------------------------------------

function toOptionalNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
    return value;
  }
  if (typeof value === 'string' && value.trim().length > 0) {
    const parsed = Number(value.replace(/,/g, '').trim());
    if (Number.isFinite(parsed) && parsed >= 0) {
      return parsed;
    }
  }
  return null;
}

function computeEngagementRate(
  views: number | null,
  likes: number | null,
  comments: number | null,
  shares: number | null,
  saves: number | null,
  clicks: number | null
): number | null {
  if (views === null || views <= 0) return null;
  const total =
    (likes ?? 0) + (comments ?? 0) + (shares ?? 0) + (saves ?? 0) + (clicks ?? 0);
  return Number(((total / views) * 100).toFixed(2));
}

function parseInstagramInsightsMap(data: unknown): Record<string, number> {
  const metrics: Record<string, number> = {};
  if (!data || typeof data !== 'object') return metrics;

  const record = data as Record<string, unknown>;
  const items = Array.isArray(record.data)
    ? record.data
    : Array.isArray(data)
      ? data
      : null;

  if (items) {
    for (const entry of items) {
      if (!entry || typeof entry !== 'object') continue;
      const e = entry as Record<string, unknown>;
      const name = typeof e.name === 'string' ? e.name.toLowerCase() : '';
      if (!name) continue;
      const valuesArr = Array.isArray(e.values) ? e.values : [];
      const firstVal =
        valuesArr.length > 0 && valuesArr[0] && typeof valuesArr[0] === 'object'
          ? (valuesArr[0] as Record<string, unknown>).value
          : undefined;
      const totalVal =
        e.total_value && typeof e.total_value === 'object'
          ? (e.total_value as Record<string, unknown>).value
          : undefined;
      const num = toOptionalNumber(firstVal ?? totalVal ?? e.value);
      if (num !== null) metrics[name] = num;
    }
    return metrics;
  }

  for (const [key, val] of Object.entries(record)) {
    const num = toOptionalNumber(val);
    if (num !== null) metrics[key.toLowerCase()] = num;
  }
  return metrics;
}

export function parsePinterestMetricsObject(data: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!data || typeof data !== 'object') return out;
  const rec = data as Record<string, unknown>;
  const analyticsObj =
    rec.analytics && typeof rec.analytics === 'object'
      ? (rec.analytics as Record<string, unknown>)
      : null;
  const analyticsAll =
    analyticsObj?.all && typeof analyticsObj.all === 'object'
      ? (analyticsObj.all as Record<string, unknown>)
      : null;
  const allObj = rec.all && typeof rec.all === 'object' ? (rec.all as Record<string, unknown>) : null;
  const pinMetrics =
    rec.pin_metrics && typeof rec.pin_metrics === 'object'
      ? (rec.pin_metrics as Record<string, unknown>)
      : null;

  const candidates = [
    analyticsAll?.summary_metrics,
    analyticsAll?.lifetime_metrics,
    allObj?.summary_metrics,
    allObj?.lifetime_metrics,
    rec.summary_metrics,
    rec.lifetime_metrics,
    rec.metrics,
    pinMetrics?.lifetime_metrics,
    pinMetrics?.['90d'],
    rec,
  ];

  for (const candidate of candidates) {
    if (!candidate || typeof candidate !== 'object') continue;
    for (const [k, v] of Object.entries(candidate as Record<string, unknown>)) {
      const key = k.toUpperCase();
      if (out[key] !== undefined) continue;
      const num = toOptionalNumber(v);
      if (num !== null) out[key] = num;
    }
  }

  if (Object.keys(out).length === 0) {
    const dailyMetrics = Array.isArray(analyticsAll?.daily_metrics)
      ? analyticsAll.daily_metrics
      : Array.isArray(allObj?.daily_metrics)
        ? allObj.daily_metrics
        : [];
    for (const entry of dailyMetrics) {
      if (!entry || typeof entry !== 'object') continue;
      const dayMetrics = (entry as Record<string, unknown>).metrics;
      if (!dayMetrics || typeof dayMetrics !== 'object') continue;
      for (const [k, v] of Object.entries(dayMetrics as Record<string, unknown>)) {
        const key = k.toUpperCase();
        const num = toOptionalNumber(v);
        if (num !== null) {
          out[key] = (out[key] ?? 0) + num;
        }
      }
    }
  }

  return out;
}

function hasPinterestProcessingMetrics(data: unknown): boolean {
  if (!data || typeof data !== 'object') return false;
  const rec = data as Record<string, unknown>;
  const analyticsObj =
    rec.analytics && typeof rec.analytics === 'object'
      ? (rec.analytics as Record<string, unknown>)
      : null;
  const analyticsAll =
    analyticsObj?.all && typeof analyticsObj.all === 'object'
      ? (analyticsObj.all as Record<string, unknown>)
      : null;
  const allObj = rec.all && typeof rec.all === 'object' ? (rec.all as Record<string, unknown>) : null;
  const dailyMetrics = Array.isArray(analyticsAll?.daily_metrics)
    ? analyticsAll.daily_metrics
    : Array.isArray(allObj?.daily_metrics)
      ? allObj.daily_metrics
      : [];

  return dailyMetrics.some(
    (entry) =>
      entry &&
      typeof entry === 'object' &&
      (entry as Record<string, unknown>).data_status === 'PROCESSING'
  );
}

function formatUtcDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function buildEmptyAnalytics(
  platformPostId: string,
  platformUrl: string | null,
  note?: string
): PostAnalytics {
  return {
    views: null,
    impressions: null,
    reach: null,
    likes: null,
    comments: null,
    shares: null,
    saves: null,
    clicks: null,
    outboundClicks: null,
    engagementRate: null,
    platformPostId,
    platformUrl,
    fetchedAt: new Date().toISOString(),
    source: 'unavailable',
    ...(note ? { note } : {}),
  };
}

async function fetchInstagramAnalytics(
  session: Awaited<ReturnType<typeof composioClient.create>>,
  platformPostId: string,
  platformUrl: string | null
): Promise<PostAnalytics> {
  let likes: number | null = null;
  let comments: number | null = null;
  let resolvedUrl = platformUrl;

  try {
    const mediaRes = await session.execute('INSTAGRAM_GET_IG_MEDIA', {
      ig_media_id: platformPostId,
      fields: 'id,like_count,comments_count,permalink,media_type,timestamp',
    });
    if (!mediaRes?.error && mediaRes?.data && typeof mediaRes.data === 'object') {
      const data = mediaRes.data as Record<string, unknown>;
      likes = toOptionalNumber(data.like_count ?? data.likes);
      comments = toOptionalNumber(data.comments_count ?? data.comments);
      if (typeof data.permalink === 'string' && data.permalink) {
        resolvedUrl = data.permalink;
      }
    }
  } catch {
    // Best effort: continue to insights lookup
  }

  let insightMap: Record<string, number> = {};
  const insightAttempts: Array<{ tool: string; args: Record<string, unknown> }> = [
    {
      tool: 'INSTAGRAM_GET_IG_MEDIA_INSIGHTS',
      args: { ig_media_id: platformPostId, metric: 'views,reach,saved,shares,total_interactions' },
    },
    {
      tool: 'INSTAGRAM_GET_IG_MEDIA_INSIGHTS',
      args: { ig_media_id: platformPostId, metric: 'impressions,reach,saved,shares' },
    },
    {
      tool: 'INSTAGRAM_GET_POST_INSIGHTS',
      args: { media_id: platformPostId, metric: 'impressions,reach,saved' },
    },
  ];

  for (const attempt of insightAttempts) {
    try {
      const res = await session.execute(attempt.tool, attempt.args);
      if (!res?.error && res?.data) {
        const parsed = parseInstagramInsightsMap(res.data);
        if (Object.keys(parsed).length > 0) {
          insightMap = { ...parsed, ...insightMap };
          if (parsed.views !== undefined || parsed.impressions !== undefined || parsed.reach !== undefined) {
            break;
          }
        }
      }
    } catch {
      // Try next compatible insights slug/metric set
    }
  }

  const parsedViews = insightMap.views ?? null;
  const impressions = insightMap.impressions ?? null;
  const reach = insightMap.reach ?? null;
  const saves = insightMap.saved ?? insightMap.saves ?? null;
  const shares = insightMap.shares ?? null;
  if (likes === null && insightMap.likes !== undefined) likes = insightMap.likes;
  if (comments === null && insightMap.comments !== undefined) comments = insightMap.comments;

  const views = parsedViews ?? impressions ?? reach;
  const hasAny =
    views !== null || likes !== null || comments !== null || saves !== null || shares !== null;

  const note = !hasAny
    ? 'Instagram Insights require a Business or Creator account with instagram_manage_insights permission.'
    : views === null
      ? 'Basic engagement loaded, but view/reach insights are unavailable for this Instagram account tier.'
      : undefined;

  return {
    views,
    impressions: impressions ?? views,
    reach,
    likes,
    comments,
    shares,
    saves,
    clicks: null,
    outboundClicks: null,
    engagementRate: computeEngagementRate(views, likes, comments, shares, saves, null),
    platformPostId,
    platformUrl: resolvedUrl,
    fetchedAt: new Date().toISOString(),
    source: !hasAny ? 'unavailable' : views !== null ? 'live' : 'partial',
    ...(note ? { note } : {}),
  };
}

async function fetchPinterestAnalytics(
  session: Awaited<ReturnType<typeof composioClient.create>>,
  platformPostId: string,
  platformUrl: string | null,
  publishedAt?: Date | string | null
): Promise<PostAnalytics> {
  const now = new Date();
  const ninetyDaysAgo = new Date(now.getTime() - 89 * 24 * 60 * 60 * 1000);
  const pubDate = publishedAt ? new Date(publishedAt) : null;
  const validPub = pubDate && !isNaN(pubDate.getTime()) ? pubDate : null;
  const startDateObj =
    validPub && validPub.getTime() > ninetyDaysAgo.getTime() && validPub.getTime() <= now.getTime()
      ? validPub
      : ninetyDaysAgo;

  const startDate = formatUtcDate(startDateObj);
  const endDate = formatUtcDate(now);
  let metrics: Record<string, number> = {};
  let isProcessing = false;
  let resolvedUrl = platformUrl || `https://www.pinterest.com/pin/${platformPostId}/`;

  const analyticsAttempts: Array<Record<string, unknown>> = [
    {
      pin_id: platformPostId,
      start_date: startDate,
      end_date: endDate,
      metric_types: [
        'IMPRESSION',
        'PIN_CLICK',
        'OUTBOUND_CLICK',
        'SAVE',
        'TOTAL_COMMENTS',
        'TOTAL_REACTIONS',
      ],
    },
    {
      pin_id: platformPostId,
      start_date: startDate,
      end_date: endDate,
      metric_types: 'IMPRESSION,PIN_CLICK,OUTBOUND_CLICK,SAVE,TOTAL_COMMENTS,TOTAL_REACTIONS',
    },
  ];

  for (const args of analyticsAttempts) {
    try {
      const res = await session.execute('PINTEREST_GET_PIN_ANALYTICS', args);
      if (!res?.error && res?.data) {
        if (hasPinterestProcessingMetrics(res.data)) {
          isProcessing = true;
        }
        metrics = parsePinterestMetricsObject(res.data);
        if (Object.keys(metrics).length > 0) break;
      }
    } catch {
      // Fallback to next arg format or PINTEREST_GET_PIN
    }
  }

  if (Object.keys(metrics).length === 0) {
    try {
      const pinRes = await session.execute('PINTEREST_GET_PIN', {
        pin_id: platformPostId,
        include_metrics: true,
      });
      if (!pinRes?.error && pinRes?.data && typeof pinRes.data === 'object') {
        const pinData = pinRes.data as Record<string, unknown>;
        if (typeof pinData.url === 'string' && pinData.url) {
          resolvedUrl = pinData.url;
        }
        if (hasPinterestProcessingMetrics(pinData)) {
          isProcessing = true;
        }
        metrics = parsePinterestMetricsObject(pinData);
      }
    } catch {
      // Handled below as unavailable
    }
  }

  const impressions = metrics.IMPRESSION ?? metrics.IMPRESSIONS ?? null;
  const clicks = metrics.PIN_CLICK ?? metrics.PIN_CLICKS ?? metrics.CLICK ?? null;
  const outboundClicks = metrics.OUTBOUND_CLICK ?? metrics.OUTBOUND_CLICKS ?? null;
  const saves = metrics.SAVE ?? metrics.SAVES ?? null;
  const likes = metrics.TOTAL_REACTIONS ?? metrics.REACTION ?? metrics.REACTIONS ?? null;
  const comments = metrics.TOTAL_COMMENTS ?? metrics.COMMENT ?? metrics.COMMENTS ?? null;
  const hasAny =
    impressions !== null ||
    clicks !== null ||
    outboundClicks !== null ||
    saves !== null ||
    likes !== null ||
    comments !== null;

  const isTracked = hasAny || isProcessing;
  const note = isProcessing
    ? "Pinterest is still processing today's metrics — counts update as Pinterest aggregates them."
    : !hasAny
      ? 'Pinterest analytics are not available yet for this Pin. Newly published Pins can take up to 24 hours to report metrics.'
      : undefined;

  return {
    views: impressions,
    impressions,
    reach: null,
    likes,
    comments,
    shares: null,
    saves,
    clicks,
    outboundClicks,
    engagementRate: computeEngagementRate(
      impressions,
      likes,
      comments,
      null,
      saves,
      clicks ?? outboundClicks
    ),
    platformPostId,
    platformUrl: resolvedUrl,
    fetchedAt: new Date().toISOString(),
    source: isTracked ? 'live' : 'unavailable',
    ...(note ? { note } : {}),
  };
}

async function fetchLinkedInAnalytics(
  session: Awaited<ReturnType<typeof composioClient.create>>,
  platformPostId: string,
  platformUrl: string | null
): Promise<PostAnalytics> {
  let impressions: number | null = null;
  let likes: number | null = null;
  let comments: number | null = null;
  let shares: number | null = null;
  let clicks: number | null = null;
  const resolvedUrl = platformUrl || `https://www.linkedin.com/feed/update/${platformPostId}/`;

  try {
    const statsRes = await session.execute('LINKEDIN_GET_SHARE_STATS', {
      share: platformPostId,
      ugcPost: platformPostId,
    });
    if (!statsRes?.error && statsRes?.data && typeof statsRes.data === 'object') {
      const data = statsRes.data as Record<string, unknown>;
      const elements = Array.isArray(data.elements) ? data.elements : [];
      const firstEl =
        elements.length > 0 && elements[0] && typeof elements[0] === 'object'
          ? (elements[0] as Record<string, unknown>)
          : null;
      const statsObj =
        (firstEl?.totalShareStatistics && typeof firstEl.totalShareStatistics === 'object'
          ? (firstEl.totalShareStatistics as Record<string, unknown>)
          : null) ??
        (data.totalShareStatistics && typeof data.totalShareStatistics === 'object'
          ? (data.totalShareStatistics as Record<string, unknown>)
          : null) ??
        data;

      impressions = toOptionalNumber(statsObj.impressionCount ?? statsObj.impressions ?? statsObj.views);
      clicks = toOptionalNumber(statsObj.clickCount ?? statsObj.clicks);
      likes = toOptionalNumber(statsObj.likeCount ?? statsObj.likes);
      comments = toOptionalNumber(statsObj.commentCount ?? statsObj.comments);
      shares = toOptionalNumber(statsObj.shareCount ?? statsObj.shares);
    }
  } catch {
    // Fallback to post content lookup
  }

  if (impressions === null && likes === null && comments === null) {
    try {
      const postRes = await session.execute('LINKEDIN_GET_POST_CONTENT', {
        post_id: platformPostId,
      });
      if (!postRes?.error && postRes?.data && typeof postRes.data === 'object') {
        const data = postRes.data as Record<string, unknown>;
        const likesSummary =
          data.likesSummary && typeof data.likesSummary === 'object'
            ? (data.likesSummary as Record<string, unknown>)
            : null;
        const commentsSummary =
          data.commentsSummary && typeof data.commentsSummary === 'object'
            ? (data.commentsSummary as Record<string, unknown>)
            : null;

        likes = toOptionalNumber(likesSummary?.totalLikes ?? data.likeCount ?? data.likes);
        comments = toOptionalNumber(
          commentsSummary?.totalFirstLevelComments ?? data.commentCount ?? data.comments
        );
        impressions = toOptionalNumber(data.impressionCount ?? data.impressions ?? data.views);
      }
    } catch {
      // Personal OAuth scopes commonly restrict post stats
    }
  }

  const hasEngagement = likes !== null || comments !== null || shares !== null || clicks !== null;
  const note =
    impressions === null
      ? 'LinkedIn personal profile OAuth (w_member_social) restricts post view/impression metrics via public API; LinkedIn Company Page or Member Analytics scopes are required for live view counts.'
      : undefined;

  return {
    views: impressions,
    impressions,
    reach: null,
    likes,
    comments,
    shares,
    saves: null,
    clicks,
    outboundClicks: null,
    engagementRate: computeEngagementRate(impressions, likes, comments, shares, null, clicks),
    platformPostId,
    platformUrl: resolvedUrl,
    fetchedAt: new Date().toISOString(),
    source: impressions !== null ? 'live' : hasEngagement ? 'partial' : 'unavailable',
    ...(note ? { note } : {}),
  };
}

/**
 * Fetches live post analytics from a connected social platform via Composio.
 * Never fabricates metrics; returns null values and an explanatory note when
 * an account tier or OAuth scope restricts specific counters.
 */
export async function fetchPlatformPostAnalytics(
  userId: string,
  platform: SupportedPlatform,
  platformPostId: string,
  options?: { publishedAt?: Date | string | null; platformUrl?: string | null }
): Promise<PostAnalytics> {
  const cleanId = platformPostId.trim();
  const platformUrl = options?.platformUrl ?? null;
  if (!cleanId) {
    return buildEmptyAnalytics('', platformUrl, 'No platform post ID available for analytics lookup.');
  }

  try {
    const session = await composioClient.create(userId);
    if (platform === 'INSTAGRAM') {
      return await fetchInstagramAnalytics(session, cleanId, platformUrl);
    }
    if (platform === 'PINTEREST') {
      return await fetchPinterestAnalytics(session, cleanId, platformUrl, options?.publishedAt);
    }
    if (platform === 'LINKEDIN') {
      return await fetchLinkedInAnalytics(session, cleanId, platformUrl);
    }
    return buildEmptyAnalytics(cleanId, platformUrl, `Analytics not supported for platform: ${platform}`);
  } catch (err) {
    return buildEmptyAnalytics(cleanId, platformUrl, formatComposioError(err));
  }
}

// ---------------------------------------------------------------------------
// Slide image generation via Composio Google Gemini
// ---------------------------------------------------------------------------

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

    const rawPrompt = typeof promptOrData === 'string'
      ? promptOrData
      : buildGeminiImagePrompt({
          headline: promptOrData.factLine,
          topic: promptOrData.takeLine,
          imagePrompt: promptOrData.imagePrompt,
          creativeDirection: promptOrData.creativeDirection,
        });
    const finalPrompt = rawPrompt.trim().slice(0, 980);

    const session = await aiClient.create(userId);
    let result = await session.execute('GEMINI_GENERATE_IMAGE', {
      prompt: finalPrompt,
      aspect_ratio: aspectRatio === '4:5' ? '4:5' : aspectRatio,
      model: 'gemini-nano-banana-2.1',
    });

    if (
      result.error &&
      aspectRatio !== '1:1' &&
      /aspect[_\s-]*ratio|1:1/i.test(String(result.error))
    ) {
      result = await session.execute('GEMINI_GENERATE_IMAGE', {
        prompt: finalPrompt,
        aspect_ratio: '1:1',
        model: 'gemini-nano-banana-2.1',
      });
    }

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
 * Generates an AI video using Composio's GEMINI_GENERATE_VIDEOS + GEMINI_WAIT_FOR_VIDEO tools
 * (backed by `gemini-omni-1.2-flash`, 3–15 seconds, 360p–4k).
 *
 * @param prompt - Text prompt describing the cinematic video (clamped to 980 chars for Instant)
 * @param durationSeconds - Video duration in whole seconds (3 to 15)
 * @param aspectRatio - Target aspect ratio: '9:16' | '16:9'
 * @param userId - Stable user ID
 * @param customApiKey - Optional user-provided Composio AI key
 * @param options - Optional resolution ('360p' | '720p' | '1080p' | '4k') and poll cap
 * @returns Public URL of the generated video file or null
 */
export async function generateVeoVideo(
  prompt: string,
  durationSeconds: number = 5,
  aspectRatio: '9:16' | '16:9' = '9:16',
  userId: string = 'default-user',
  customApiKey?: string,
  options?: { resolution?: '360p' | '720p' | '1080p' | '4k'; maxPollAttempts?: number }
): Promise<string | null> {
  try {
    const aiClient = await getAiComposioClient(userId, customApiKey);
    if (!aiClient) {
      console.log('[Composio Gemini Video] No user Composio API key configured in AI Settings; skipping video generation.');
      return null;
    }

    const clampedDuration = Math.max(3, Math.min(15, Math.round(durationSeconds || 5)));
    const safePrompt = String(prompt || '').trim().slice(0, 980);
    if (!safePrompt) {
      console.warn('[Composio Gemini Video] Prompt is empty; skipping video generation.');
      return null;
    }

    const resolution = options?.resolution || '720p';
    const maxPollAttempts = Math.max(1, options?.maxPollAttempts ?? 5);

    const session = await aiClient.create(userId);
    console.log(`[Composio Gemini Video] Initiating video generation (${clampedDuration}s, ${aspectRatio}, ${resolution})...`);

    const result = await session.execute('GEMINI_GENERATE_VIDEOS', {
      prompt: safePrompt,
      duration_seconds: clampedDuration,
      aspect_ratio: aspectRatio,
      resolution,
    });

    const opName = (result.data as any)?.operation_name;
    if (result.error || !opName) {
      console.warn('[Composio Gemini Video] Video initiate error:', result.error || result.data);
      return null;
    }

    console.log(`[Composio Gemini Video] Operation: ${opName}. Polling for completion...`);

    for (let attempt = 1; attempt <= maxPollAttempts; attempt++) {
      const pollResult = await session.execute('GEMINI_WAIT_FOR_VIDEO', {
        operation_name: opName,
      });

      const pollData = (pollResult.data || {}) as any;
      const videoUrl = pollData?.video_file?.s3url || pollData?.video_url || pollData?.url;
      if (videoUrl) {
        console.log('[Composio Gemini Video] Video successfully generated:', videoUrl);
        return videoUrl;
      }

      if (pollData?.pending === true && attempt < maxPollAttempts) {
        console.log(`[Composio Gemini Video] Poll attempt ${attempt}/${maxPollAttempts} still pending; continuing on same operation_name...`);
        continue;
      }

      console.warn(
        '[Composio Gemini Video] Poll returned error or missing file:',
        pollResult.error || pollResult.data
      );
      return null;
    }

    return null;
  } catch (error) {
    console.error('[Composio Gemini Video] Video generation failed:', error);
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
  fileName: string,
  storageOpts?: { userId?: string; postId?: string; label?: string }
): Promise<{ videoUrl: string; localFilePath: string; buffer: Buffer } | null> {
  try {
    const res = await fetch(remoteUrl, { signal: AbortSignal.timeout(60000) });
    if (!res.ok) throw new Error(`HTTP ${res.status} fetching video from ${remoteUrl}`);
    const buffer = Buffer.from(await res.arrayBuffer());
    const stored = await saveAssetFile('reels', fileName, buffer, {
      userId: storageOpts?.userId,
      postId: storageOpts?.postId,
      kind: 'reel',
      label: storageOpts?.label,
      mimeType: 'video/mp4',
    });
    return {
      videoUrl: stored.publicUrl,
      localFilePath: stored.localFilePath,
      buffer,
    };
  } catch (err) {
    console.error('[Composio Video] Failed to download and store video locally:', err);
    return null;
  }
}

/**
 * Generates a Hybrid Reel using Composio Gemini Omni 1.2 Flash as animated 9:16 B-roll
 * composited underneath brand-matched animated graphics, kinetic captions, voiceover, and SFX.
 * If remote generation fails or is unsupported, falls back to standalone animated motion Reel
 * with an explicit `fallbackWarning`.
 */
export async function generateReelWithGemini(
  postId: string,
  title: string,
  keyPoints: string[] = [],
  userId: string = 'default-user',
  reelData?: any,
  customApiKey?: string,
  creativeDirection?: Partial<CreativeDirection>,
  options?: { geminiApiKey?: string }
): Promise<{
  videoUrl: string;
  localFilePath: string;
  posterUrl?: string;
  durationSeconds: number;
  scenes?: any[];
  aiVideoGenerated?: boolean;
  fallbackWarning?: string;
}> {
  const videoPrompt = buildRemoteReelPrompt(title, keyPoints, reelData, creativeDirection);
  const { generateLocalReelVideo } = await import('./video/reel-generator');
  let brollTempPath: string | undefined;
  let failureReason: string | undefined;

  try {
    const aiClient = await getAiComposioClient(userId, customApiKey);
    if (aiClient) {
      console.log(`[Composio Gemini Video] Generating Omni 1.2 Flash B-roll for post ${postId}...`);
      const remoteUrl = await generateVeoVideo(videoPrompt, 5, '9:16', userId, customApiKey, {
        resolution: '720p',
      });
      if (remoteUrl) {
        const res = await fetch(remoteUrl, { signal: AbortSignal.timeout(60000) });
        if (res.ok) {
          const buffer = Buffer.from(await res.arrayBuffer());
          brollTempPath = path.join(os.tmpdir(), `regardless-veo-broll-${postId}-${Date.now()}.mp4`);
          fs.writeFileSync(brollTempPath, buffer);
        } else {
          failureReason = `Failed to download Composio video output (HTTP ${res.status}).`;
        }
      } else {
        failureReason = 'Composio GEMINI_GENERATE_VIDEOS returned no video URL.';
      }
    } else {
      console.log('[Composio Gemini Video] No user Composio API key in AI Settings; using animated motion generator.');
      failureReason = 'No Composio API key configured in AI Settings.';
    }
  } catch (err) {
    failureReason = err instanceof Error ? err.message : String(err);
    console.warn('[Composio Gemini Video] Remote B-roll generation failed, using animated motion fallback:', err);
  }

  try {
    const rendered = await generateLocalReelVideo(
      postId,
      reelData,
      title,
      keyPoints,
      creativeDirection,
      userId,
      { geminiApiKey: options?.geminiApiKey, brollVideoPath: brollTempPath }
    );
    return {
      ...rendered,
      aiVideoGenerated: Boolean(brollTempPath),
      ...(!brollTempPath && failureReason
        ? {
            fallbackWarning: `Composio Gemini video unavailable: ${failureReason} Rendered using Local Motion Canvas fallback.`,
          }
        : {}),
    };
  } finally {
    if (brollTempPath) {
      try {
        if (fs.existsSync(brollTempPath)) fs.unlinkSync(brollTempPath);
      } catch {}
    }
  }
}