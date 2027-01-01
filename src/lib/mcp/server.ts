import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import {
  createPinterestBoard,
  listPinterestBoards,
  getPlatformConnectionStatus,
} from '@/lib/composio';
import {
  getDefaultPinterestBoard,
  setDefaultPinterestBoard,
} from '@/lib/pinterest-boards';
import { getResolvedAiCredentials } from '@/lib/ai-config';
import { critiquePostDraft } from '@/lib/agents/critic';
import { publishSinglePost } from '@/lib/jobs/scheduler';
import { buildSlideOgImageUrl } from '@/lib/og/slide-generator';
import { parseCreativeDirection } from '@/lib/creative-direction';
import {
  extractPublishReference,
  syncSinglePostAnalytics,
  syncUserAnalytics,
} from '@/lib/analytics';
import {
  enforcePlatformFormat,
  getPlatformSpec,
  PLATFORM_SPECS,
} from '@/lib/platform-specs';
import {
  appendAffiliateDisclosure,
  parseAffiliateSheetCsv,
  PINTEREST_ALT_TEXT_MAX_CHARS,
  PINTEREST_TITLE_MAX_CHARS,
  validateAffiliateDestinationUrl,
} from '@/lib/pinterest-affiliate';
import type { AuthUser } from '@/lib/auth';
import type { Platform, PostContent, PostStatus, PinterestBoard, Slide } from '@/types';

export interface McpJsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}

export interface McpJsonRpcResponse {
  jsonrpc: '2.0';
  id: string | number | null;
  result?: unknown;
  error?: {
    code: number;
    message: string;
    data?: unknown;
  };
}

export const MCP_PROTOCOL_VERSION = '2024-11-05';

export const MCP_TOOLS = [
  {
    name: 'list_connected_platforms',
    description:
      'List all supported social media platforms (INSTAGRAM, LINKEDIN, PINTEREST), their live connection status via Composio, and their native formats and character limits.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: 'create_post',
    description:
      'Create a platform-native post draft across Instagram (carousel, single-image, video), LinkedIn (text, single-image, carousel), or Pinterest (2:3 affiliate Pin). Enforces native platform formats, renders OG fallback graphics when images are omitted, and optionally schedules or fact-checks.',
    inputSchema: {
      type: 'object',
      required: ['platform', 'title', 'caption'],
      properties: {
        platform: {
          type: 'string',
          enum: ['INSTAGRAM', 'LINKEDIN', 'PINTEREST'],
          description: 'Target social media platform',
        },
        title: { type: 'string', description: 'Internal title (or SEO Pin title <=100 chars on Pinterest)' },
        caption: { type: 'string', description: 'Post caption, LinkedIn copy, or Pinterest description' },
        format: {
          type: 'string',
          enum: ['carousel', 'single-image', 'text', 'video', 'pin'],
          description: 'Optional format (automatically clamped to formats natively supported by platform)',
        },
        slides: {
          type: 'array',
          description: 'Optional array of slide objects for carousels or visual posts',
          items: {
            type: 'object',
            properties: {
              headline: { type: 'string' },
              body: { type: 'string' },
              image_url: { type: 'string' },
              alt_text: { type: 'string' },
            },
          },
        },
        image_url: { type: 'string', description: 'Optional single image URL when slides[] is omitted' },
        hashtags: {
          type: 'array',
          items: { type: 'string' },
          description: 'Relevant hashtags (clamped to platform recommendation)',
        },
        alt_texts: {
          type: 'array',
          items: { type: 'string' },
          description: 'Accessibility alt texts corresponding to slides',
        },
        destination_url: {
          type: 'string',
          description: 'Pinterest only: direct affiliate/destination URL',
        },
        board_id: { type: 'string', description: 'Pinterest only: target board ID' },
        board_name: { type: 'string', description: 'Pinterest only: target board name' },
        affiliate_disclosure: {
          type: 'boolean',
          default: false,
          description: 'Pinterest only: append FTC #affiliate disclosure',
        },
        scheduled_at: {
          type: 'string',
          description: 'Optional ISO-8601 future timestamp to schedule the post immediately',
        },
        run_fact_check: {
          type: 'boolean',
          default: false,
          description: 'Run the AI fact-check critic on the created draft',
        },
      },
    },
  },
  {
    name: 'list_posts',
    description:
      'Fetch all posts the user has created across Instagram, LinkedIn, and Pinterest (drafts, approved, scheduled, posted, and failed), including live URLs and post analytics (views, likes, comments, saves, shares, clicks).',
    inputSchema: {
      type: 'object',
      properties: {
        platform: { type: 'string', enum: ['INSTAGRAM', 'LINKEDIN', 'PINTEREST'] },
        status: {
          type: 'string',
          enum: ['IDEA', 'SELECTED', 'DRAFTED', 'IN_REVISION', 'APPROVED', 'SCHEDULED', 'POSTED', 'FAILED'],
        },
        search: { type: 'string', description: 'Optional title filter' },
        include_analytics: { type: 'boolean', default: true },
        limit: { type: 'number', default: 25 },
      },
    },
  },
  {
    name: 'get_post_analytics',
    description:
      'Fetch live or cached engagement analytics (views/impressions, reach, likes, comments, shares, saves, clicks, outbound clicks, engagement rate) for a single published post.',
    inputSchema: {
      type: 'object',
      required: ['post_id'],
      properties: {
        post_id: { type: 'string' },
        refresh: {
          type: 'boolean',
          default: true,
          description: 'When true, fetches fresh metrics from Composio; when false, returns cached metrics if fresh.',
        },
      },
    },
  },
  {
    name: 'get_analytics_summary',
    description:
      'Fetch aggregate and per-post analytics across all published posts (Instagram, LinkedIn, Pinterest), including per-platform breakdowns and total views, likes, comments, saves, shares, and clicks.',
    inputSchema: {
      type: 'object',
      properties: {
        platform: { type: 'string', enum: ['INSTAGRAM', 'LINKEDIN', 'PINTEREST'] },
        refresh: {
          type: 'boolean',
          default: false,
          description: 'When true, pulls fresh metrics from Composio (up to 20 most recent posts).',
        },
        limit: { type: 'number', default: 50 },
      },
    },
  },
  {
    name: 'list_pinterest_boards',
    description:
      'List all Pinterest boards from the user’s connected Pinterest account along with the saved default publishing board.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: 'create_pinterest_board',
    description:
      'Create a new Pinterest board on the user’s connected Pinterest account (defaults to PUBLIC privacy) and optionally save it as the default publishing board.',
    inputSchema: {
      type: 'object',
      required: ['name'],
      properties: {
        name: { type: 'string', description: 'Board name (1-50 characters)' },
        description: { type: 'string', description: 'Optional board description' },
        privacy: {
          type: 'string',
          enum: ['PUBLIC', 'SECRET'],
          default: 'PUBLIC',
          description: 'Board visibility (PUBLIC recommended; SECRET requires boards:write_secret scope)',
        },
        set_as_default: {
          type: 'boolean',
          default: true,
          description: 'When true, saves the newly created board as the default Pinterest board.',
        },
      },
    },
  },
  {
    name: 'update_post',
    description:
      'Update fields (board_id, board_name, title, caption, hashtags, destination_url, affiliate_disclosure) on one or more draft posts across Instagram, LinkedIn, or Pinterest. Updates both the post and its latest version so scheduled/live publishing uses the changes.',
    inputSchema: {
      type: 'object',
      properties: {
        post_id: { type: 'string', description: 'Single post ID to update' },
        post_ids: {
          type: 'array',
          items: { type: 'string' },
          description: 'Array of post IDs to update in a single batch',
        },
        title: { type: 'string', description: 'Optional updated post title' },
        caption: { type: 'string', description: 'Optional updated caption/description' },
        hashtags: {
          type: 'array',
          items: { type: 'string' },
          description: 'Optional replacement hashtags',
        },
        destination_url: {
          type: 'string',
          description: 'Optional updated Pinterest affiliate/destination URL',
        },
        board_id: { type: 'string', description: 'Optional Pinterest board ID to assign' },
        board_name: {
          type: 'string',
          description: 'Optional Pinterest board name (matched automatically if board_id omitted)',
        },
        affiliate_disclosure: {
          type: 'boolean',
          description: 'Optional toggle for FTC #affiliate disclosure',
        },
      },
    },
  },
  {
    name: 'create_pinterest_pin',
    description:
      'Create a Pinterest affiliate Pin draft (2:3 vertical graphic, SEO title <=100 chars, keyword-rich description <=800 chars, clickable affiliate link, optional board, optional affiliate disclosure, optional schedule time, and optional fact-check).',
    inputSchema: {
      type: 'object',
      required: ['title', 'description', 'destination_url'],
      properties: {
        title: { type: 'string', description: 'SEO Pin title (max 100 chars)' },
        description: { type: 'string', description: 'Keyword-rich Pin description (max 800 chars)' },
        destination_url: {
          type: 'string',
          description: 'Direct affiliate URL (avoid URL shorteners like bit.ly)',
        },
        image_url: {
          type: 'string',
          description: 'Optional public 2:3 product image URL. If omitted, Regardless renders a styled 2:3 OG graphic card.',
        },
        headline: {
          type: 'string',
          description: 'Optional overlay headline for the Pin visual card',
        },
        body: {
          type: 'string',
          description: 'Optional supporting text for the Pin visual card',
        },
        board_id: { type: 'string', description: 'Target Pinterest board ID' },
        board_name: { type: 'string', description: 'Target Pinterest board name (matched automatically if board_id omitted)' },
        hashtags: {
          type: 'array',
          items: { type: 'string' },
          description: 'Up to 5 SEO hashtags',
        },
        alt_text: { type: 'string', description: 'Accessibility alt text (max 500 chars)' },
        affiliate_disclosure: {
          type: 'boolean',
          default: true,
          description: 'Append FTC affiliate disclosure (#affiliate) if not already present',
        },
        scheduled_at: {
          type: 'string',
          description: 'Optional ISO-8601 future timestamp to schedule the Pin immediately',
        },
        run_fact_check: {
          type: 'boolean',
          default: false,
          description: 'Run the AI fact-check critic on the created draft',
        },
      },
    },
  },
  {
    name: 'batch_create_pins_from_csv',
    description:
      'Ingest a CSV product affiliate sheet (columns: product_name, affiliate_url, image_url, board_name, board_id, niche, notes, scheduled_at) or items[] array, create Pinterest Pin drafts, and optionally drip-schedule them spaced apart to avoid spam throttling.',
    inputSchema: {
      type: 'object',
      properties: {
        csv: { type: 'string', description: 'Raw CSV contents from your affiliate product sheet' },
        items: {
          type: 'array',
          items: {
            type: 'object',
            required: ['product_name', 'affiliate_url'],
            properties: {
              product_name: { type: 'string' },
              affiliate_url: { type: 'string' },
              image_url: { type: 'string' },
              board_name: { type: 'string' },
              board_id: { type: 'string' },
              niche: { type: 'string' },
              notes: { type: 'string' },
              scheduled_at: { type: 'string' },
            },
          },
        },
        affiliate_disclosure: { type: 'boolean', default: true },
        drip_schedule: {
          type: 'boolean',
          default: false,
          description: 'When true, automatically schedules Pins spaced by interval_hours starting at start_at.',
        },
        start_at: {
          type: 'string',
          description: 'Optional ISO-8601 start time for drip scheduling (defaults to +2 hours from now)',
        },
        interval_hours: {
          type: 'number',
          default: 6,
          description: 'Hours between consecutive drip-scheduled Pins (default 6, minimum 1)',
        },
      },
    },
  },
  {
    name: 'list_drafts',
    description: 'List drafts and scheduled posts in Regardless, optionally filtered by platform or status.',
    inputSchema: {
      type: 'object',
      properties: {
        platform: { type: 'string', enum: ['INSTAGRAM', 'LINKEDIN', 'PINTEREST'] },
        status: {
          type: 'string',
          enum: ['DRAFTED', 'IN_REVISION', 'APPROVED', 'SCHEDULED', 'POSTED', 'FAILED'],
        },
        limit: { type: 'number', default: 20 },
      },
    },
  },
  {
    name: 'run_fact_check',
    description: 'Run the Regardless AI fact-check critic on an existing post draft and save the report.',
    inputSchema: {
      type: 'object',
      required: ['post_id'],
      properties: {
        post_id: { type: 'string' },
      },
    },
  },
  {
    name: 'approve_post',
    description:
      'Approve one or more draft posts (setting status to APPROVED) across Instagram, LinkedIn, or Pinterest so they are ready to schedule or publish.',
    inputSchema: {
      type: 'object',
      properties: {
        post_id: {
          type: 'string',
          description: 'Single post ID to approve',
        },
        post_ids: {
          type: 'array',
          items: { type: 'string' },
          description: 'Array of post IDs to approve in a single call',
        },
      },
    },
  },
  {
    name: 'schedule_post',
    description: 'Schedule an existing draft for automatic publishing at a future ISO-8601 timestamp.',
    inputSchema: {
      type: 'object',
      required: ['post_id', 'scheduled_at'],
      properties: {
        post_id: { type: 'string' },
        scheduled_at: { type: 'string', description: 'Future ISO-8601 timestamp' },
      },
    },
  },
  {
    name: 'publish_post',
    description: 'Publish an existing post immediately to its connected social platform via Composio.',
    inputSchema: {
      type: 'object',
      required: ['post_id'],
      properties: {
        post_id: { type: 'string' },
      },
    },
  },
] as const;

function textResult(data: unknown, isError = false) {
  return {
    content: [
      {
        type: 'text',
        text: JSON.stringify(data, null, 2),
      },
    ],
    ...(isError ? { isError: true } : {}),
  };
}

async function resolveBoardSelection(
  userId: string,
  boardId?: string,
  boardName?: string,
  cachedBoards?: PinterestBoard[]
): Promise<{ boardId?: string; boardName?: string }> {
  const cleanId = boardId?.trim();
  const cleanName = boardName?.trim();
  if (cleanId) {
    return { boardId: cleanId, ...(cleanName ? { boardName: cleanName } : {}) };
  }
  if (!cleanName) {
    try {
      const defaults = await getDefaultPinterestBoard(userId);
      if (defaults.defaultBoardId) {
        return {
          boardId: defaults.defaultBoardId,
          ...(defaults.defaultBoardName ? { boardName: defaults.defaultBoardName } : {}),
        };
      }
    } catch {
      // Non-fatal fallback
    }
    return {};
  }

  let boards = cachedBoards;
  if (!boards) {
    try {
      boards = await listPinterestBoards(userId);
    } catch {
      boards = [];
    }
  }
  const match = boards.find(
    (b) => b.name.trim().toLowerCase() === cleanName.toLowerCase()
  );
  if (match) {
    return { boardId: match.id, boardName: match.name };
  }
  return { boardName: cleanName };
}

function buildKeywordsToHashtags(niche?: string, rawTags?: string[]): string[] {
  const source = Array.isArray(rawTags) && rawTags.length > 0
    ? rawTags
    : niche
      ? niche.split(/[,;/]+/).map((t) => t.trim())
      : ['affiliate', 'finds'];

  return source
    .map((t) => t.trim().replace(/\s+/g, ''))
    .filter(Boolean)
    .map((t) => (t.startsWith('#') ? t : `#${t}`))
    .slice(0, 5);
}

async function createPinDraftRecord(params: {
  userId: string;
  title: string;
  description: string;
  destinationUrl: string;
  imageUrl?: string;
  headline?: string;
  body?: string;
  boardId?: string;
  boardName?: string;
  hashtags?: string[];
  altText?: string;
  affiliateDisclosure: boolean;
  scheduledAt?: string;
  runFactCheck?: boolean;
}) {
  const urlCheck = validateAffiliateDestinationUrl(params.destinationUrl);
  if (!urlCheck.valid || !urlCheck.normalizedUrl) {
    throw new Error(urlCheck.error || 'Valid destination_url is required.');
  }

  const safeTitle = params.title.trim().slice(0, PINTEREST_TITLE_MAX_CHARS);
  const safeDescription = appendAffiliateDisclosure(
    params.description,
    params.affiliateDisclosure
  );
  const safeAlt = (params.altText?.trim() || safeTitle).slice(0, PINTEREST_ALT_TEXT_MAX_CHARS);
  const safeTags = buildKeywordsToHashtags(undefined, params.hashtags);
  const slideHeadline = (params.headline?.trim() || safeTitle).slice(0, PINTEREST_TITLE_MAX_CHARS);
  const slideBody = (params.body?.trim() || safeDescription).slice(0, 220);

  const direction = parseCreativeDirection({
    theme: 'editorial',
    visualMode: params.imageUrl ? 'photography' : 'typography',
  });

  const resolvedImageUrl =
    params.imageUrl?.trim() ||
    buildSlideOgImageUrl({
      headline: slideHeadline,
      take: slideBody,
      slideNumber: 1,
      totalSlides: 1,
      handle: direction.handle || '@regardless.ai',
      direction,
      aspectRatio: '2:3',
    });

  let status: PostStatus = 'DRAFTED';
  let scheduledDate: Date | null = null;
  if (params.scheduledAt) {
    const parsed = new Date(params.scheduledAt);
    if (!isNaN(parsed.getTime()) && parsed.getTime() > Date.now()) {
      status = 'SCHEDULED';
      scheduledDate = parsed;
    }
  }

  let content: PostContent = {
    format: 'pin',
    slides: [
      {
        id: 'slide-1',
        type: 'mixed',
        imageUrl: resolvedImageUrl,
        headline: slideHeadline,
        body: slideBody,
        text: slideHeadline,
        altText: safeAlt,
        order: 1,
      },
    ],
    caption: safeDescription,
    hashtags: safeTags,
    altTexts: [safeAlt],
    creativeDirection: direction,
    destinationUrl: urlCheck.normalizedUrl,
    ...(params.boardId ? { boardId: params.boardId } : {}),
    ...(params.boardName ? { boardName: params.boardName } : {}),
    affiliateDisclosure: params.affiliateDisclosure,
  };

  if (params.runFactCheck) {
    try {
      const aiCreds = await getResolvedAiCredentials(params.userId);
      const critique = await critiquePostDraft({
        title: safeTitle,
        content,
        platform: 'PINTEREST',
        userPrompt: `Create a Pinterest affiliate Pin for: ${safeTitle}`,
        existingSources: [],
        aiCreds,
        userId: params.userId,
        enableExtraSearch: false,
      });
      content = { ...content, critique };
    } catch {
      // Non-fatal
    }
  }

  const post = await prisma.post.create({
    data: {
      userId: params.userId,
      platform: 'PINTEREST',
      status,
      title: safeTitle,
      content: content as unknown as Prisma.InputJsonValue,
      scheduledAt: scheduledDate,
      currentVersion: 1,
      versions: {
        create: {
          version: 1,
          content: content as unknown as Prisma.InputJsonValue,
          feedback: 'Created via Regardless MCP',
        },
      },
    },
    select: {
      id: true,
      title: true,
      platform: true,
      status: true,
      scheduledAt: true,
      createdAt: true,
    },
  });

  return {
    post,
    destinationUrl: urlCheck.normalizedUrl,
    boardId: params.boardId || null,
    boardName: params.boardName || null,
    ...(urlCheck.warning ? { warning: urlCheck.warning } : {}),
  };
}

async function createMultiPlatformDraftRecord(params: {
  userId: string;
  platform: Platform;
  title: string;
  caption: string;
  format?: string;
  slides?: Array<{
    headline?: string;
    body?: string;
    image_url?: string;
    alt_text?: string;
  }>;
  imageUrl?: string;
  hashtags?: string[];
  altTexts?: string[];
  destinationUrl?: string;
  boardId?: string;
  boardName?: string;
  affiliateDisclosure?: boolean;
  scheduledAt?: string;
  runFactCheck?: boolean;
}) {
  const spec = getPlatformSpec(params.platform);
  const rawTitle = params.title.trim();
  const rawCaption = params.caption.trim();
  if (!rawTitle) {
    throw new Error('title is required.');
  }
  if (!rawCaption) {
    throw new Error('caption is required.');
  }

  if (params.platform === 'PINTEREST') {
    if (!params.destinationUrl) {
      throw new Error('destination_url is required when creating a Pinterest Pin.');
    }
    const board = await resolveBoardSelection(params.userId, params.boardId, params.boardName);
    const firstSlide = Array.isArray(params.slides) && params.slides.length > 0 ? params.slides[0] : undefined;
    return createPinDraftRecord({
      userId: params.userId,
      title: rawTitle,
      description: rawCaption,
      destinationUrl: params.destinationUrl,
      imageUrl: firstSlide?.image_url || params.imageUrl,
      headline: firstSlide?.headline || rawTitle,
      body: firstSlide?.body || undefined,
      boardId: board.boardId,
      boardName: board.boardName,
      hashtags: params.hashtags,
      altText: firstSlide?.alt_text || params.altTexts?.[0],
      affiliateDisclosure: Boolean(params.affiliateDisclosure),
      scheduledAt: params.scheduledAt,
      runFactCheck: params.runFactCheck,
    });
  }

  const format = enforcePlatformFormat(params.format, params.platform);
  const safeTitle = rawTitle.slice(0, spec.maxTitleChars ?? 160);
  const safeCaption = rawCaption.slice(0, spec.maxCaptionChars);
  const safeTags = (Array.isArray(params.hashtags) ? params.hashtags : [])
    .map((t) => t.trim().replace(/\s+/g, ''))
    .filter(Boolean)
    .map((t) => (t.startsWith('#') ? t : `#${t}`))
    .slice(0, spec.maxHashtags);

  const rawSlides = Array.isArray(params.slides) ? params.slides : [];
  const direction = parseCreativeDirection({
    theme: 'editorial',
    visualMode: params.imageUrl || rawSlides.some((s) => s.image_url) ? 'photography' : 'typography',
  });

  let slides: Slide[] = [];
  if (!(params.platform === 'LINKEDIN' && format === 'text')) {
    const sourceSlides =
      rawSlides.length > 0
        ? rawSlides
        : [
            {
              headline: safeTitle,
              body: safeCaption.slice(0, 220),
              image_url: params.imageUrl,
              alt_text: params.altTexts?.[0] || safeTitle,
            },
          ];

    const total = format === 'single-image' ? 1 : Math.min(10, sourceSlides.length);
    slides = sourceSlides.slice(0, total).map((s, idx) => {
      const headline = (s.headline?.trim() || (idx === 0 ? safeTitle : `${safeTitle} (${idx + 1})`)).slice(0, 120);
      const body = (s.body?.trim() || (idx === 0 ? safeCaption.slice(0, 220) : '')).slice(0, 260);
      const altText = (s.alt_text?.trim() || params.altTexts?.[idx] || headline).slice(0, 500);
      const imageUrl =
        s.image_url?.trim() ||
        buildSlideOgImageUrl({
          headline,
          take: body,
          slideNumber: idx + 1,
          totalSlides: total,
          handle: direction.handle || '@regardless.ai',
          direction,
          aspectRatio: spec.aspectRatio,
        });

      return {
        id: `slide-${idx + 1}`,
        type: 'mixed',
        imageUrl,
        headline,
        body,
        text: headline,
        altText,
        order: idx + 1,
      };
    });
  }

  let status: PostStatus = 'DRAFTED';
  let scheduledDate: Date | null = null;
  if (params.scheduledAt) {
    const parsed = new Date(params.scheduledAt);
    if (!isNaN(parsed.getTime()) && parsed.getTime() > Date.now()) {
      status = 'SCHEDULED';
      scheduledDate = parsed;
    }
  }

  let content: PostContent = {
    format,
    slides,
    caption: safeCaption,
    hashtags: safeTags,
    altTexts: slides.map((s) => s.altText || s.headline || safeTitle),
    creativeDirection: direction,
  };

  if (params.runFactCheck) {
    try {
      const aiCreds = await getResolvedAiCredentials(params.userId);
      const critique = await critiquePostDraft({
        title: safeTitle,
        content,
        platform: params.platform,
        userPrompt: `Create a ${spec.name} ${format} post for: ${safeTitle}`,
        existingSources: [],
        aiCreds,
        userId: params.userId,
        enableExtraSearch: false,
      });
      content = { ...content, critique };
    } catch {
      // Non-fatal
    }
  }

  const post = await prisma.post.create({
    data: {
      userId: params.userId,
      platform: params.platform,
      status,
      title: safeTitle,
      content: content as unknown as Prisma.InputJsonValue,
      scheduledAt: scheduledDate,
      currentVersion: 1,
      versions: {
        create: {
          version: 1,
          content: content as unknown as Prisma.InputJsonValue,
          feedback: 'Created via Regardless MCP',
        },
      },
    },
    select: {
      id: true,
      title: true,
      platform: true,
      status: true,
      scheduledAt: true,
      createdAt: true,
    },
  });

  return {
    post,
    format,
    slideCount: slides.length,
    aspectRatio: spec.aspectRatio,
  };
}

/**
 * Handles a single MCP JSON-RPC 2.0 request for an authenticated Regardless user.
 */
export async function handleMcpJsonRpc(
  req: McpJsonRpcRequest,
  user: AuthUser
): Promise<McpJsonRpcResponse | null> {
  const id = req?.id ?? null;
  const method = req?.method || '';
  const params = (req?.params && typeof req.params === 'object' ? req.params : {}) as Record<
    string,
    any
  >;

  if (method === 'notifications/initialized') {
    return null;
  }

  if (method === 'initialize') {
    return {
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: MCP_PROTOCOL_VERSION,
        capabilities: {
          tools: {},
        },
        serverInfo: {
          name: 'regardless-mcp',
          version: '1.1.0',
        },
      },
    };
  }

  if (method === 'ping') {
    return { jsonrpc: '2.0', id, result: {} };
  }

  if (method === 'tools/list') {
    return {
      jsonrpc: '2.0',
      id,
      result: {
        tools: MCP_TOOLS,
      },
    };
  }

  if (method !== 'tools/call') {
    return {
      jsonrpc: '2.0',
      id,
      error: {
        code: -32601,
        message: `Method not found: ${method}`,
      },
    };
  }

  const toolName = String(params.name || '');
  const args = (params.arguments && typeof params.arguments === 'object'
    ? params.arguments
    : {}) as Record<string, any>;

  try {
    if (toolName === 'list_connected_platforms') {
      const platforms: Platform[] = ['INSTAGRAM', 'LINKEDIN', 'PINTEREST'];
      const results = await Promise.all(
        platforms.map(async (platform) => {
          const spec = PLATFORM_SPECS[platform];
          const status = await getPlatformConnectionStatus(user.id, platform).catch(() => ({
            connected: false,
            connectedAccountId: undefined,
          }));
          return {
            platform,
            name: spec.name,
            connected: status.connected,
            connectedAccountId: status.connectedAccountId || null,
            allowedFormats: spec.allowedFormats,
            defaultFormat: spec.defaultFormat,
            aspectRatio: spec.aspectRatio,
            maxCaptionChars: spec.maxCaptionChars,
            maxHashtags: spec.maxHashtags,
          };
        })
      );

      return {
        jsonrpc: '2.0',
        id,
        result: textResult({ count: results.length, platforms: results }),
      };
    }

    if (toolName === 'create_post') {
      const platformRaw = String(args.platform || '').toUpperCase() as Platform;
      if (!['INSTAGRAM', 'LINKEDIN', 'PINTEREST'].includes(platformRaw)) {
        return {
          jsonrpc: '2.0',
          id,
          result: textResult({ error: 'platform must be INSTAGRAM, LINKEDIN, or PINTEREST.' }, true),
        };
      }

      const created = await createMultiPlatformDraftRecord({
        userId: user.id,
        platform: platformRaw,
        title: String(args.title || ''),
        caption: String(args.caption || ''),
        format: typeof args.format === 'string' ? args.format : undefined,
        slides: Array.isArray(args.slides) ? args.slides : undefined,
        imageUrl: typeof args.image_url === 'string' ? args.image_url : undefined,
        hashtags: Array.isArray(args.hashtags) ? args.hashtags.map(String) : undefined,
        altTexts: Array.isArray(args.alt_texts) ? args.alt_texts.map(String) : undefined,
        destinationUrl: typeof args.destination_url === 'string' ? args.destination_url : undefined,
        boardId: typeof args.board_id === 'string' ? args.board_id : undefined,
        boardName: typeof args.board_name === 'string' ? args.board_name : undefined,
        affiliateDisclosure: Boolean(args.affiliate_disclosure),
        scheduledAt: typeof args.scheduled_at === 'string' ? args.scheduled_at : undefined,
        runFactCheck: Boolean(args.run_fact_check),
      });

      return {
        jsonrpc: '2.0',
        id,
        result: textResult({ success: true, ...created }),
      };
    }

    if (toolName === 'list_posts') {
      const where: Record<string, unknown> = { userId: user.id };
      if (args.platform) where.platform = args.platform as Platform;
      if (args.status) where.status = args.status as PostStatus;
      if (typeof args.search === 'string' && args.search.trim().length > 0) {
        where.title = { contains: args.search.trim(), mode: 'insensitive' };
      }
      const includeAnalytics = args.include_analytics !== false;
      const limit = Math.min(100, Math.max(1, Number(args.limit) || 25));

      const posts = await prisma.post.findMany({
        where,
        orderBy: [{ publishedAt: 'desc' }, { updatedAt: 'desc' }],
        take: limit,
        select: {
          id: true,
          title: true,
          platform: true,
          status: true,
          scheduledAt: true,
          publishedAt: true,
          updatedAt: true,
          content: true,
          publishAttempts: {
            orderBy: { attemptedAt: 'desc' },
            select: { status: true, response: true },
          },
        },
      });

      const summaries = posts.map((p) => {
        const c = (p.content || {}) as Partial<PostContent>;
        const { platformPostId, platformUrl } = extractPublishReference({
          content: c,
          publishAttempts: p.publishAttempts,
        });
        const caption = typeof c.caption === 'string' ? c.caption : '';
        return {
          id: p.id,
          title: p.title,
          platform: p.platform,
          status: p.status,
          format: c.format ?? null,
          captionPreview: caption.slice(0, 160),
          slideCount: Array.isArray(c.slides) ? c.slides.length : 0,
          destinationUrl: c.destinationUrl || null,
          boardName: c.boardName || null,
          factScore: c.critique?.overallScore ?? null,
          platformPostId,
          platformUrl,
          scheduledAt: p.scheduledAt,
          publishedAt: p.publishedAt,
          updatedAt: p.updatedAt,
          ...(includeAnalytics ? { analytics: c.analytics ?? null } : {}),
        };
      });

      return {
        jsonrpc: '2.0',
        id,
        result: textResult({ count: summaries.length, posts: summaries }),
      };
    }

    if (toolName === 'get_post_analytics') {
      const postId = String(args.post_id || '').trim();
      if (!postId) {
        return { jsonrpc: '2.0', id, result: textResult({ error: 'post_id is required' }, true) };
      }
      const result = await syncSinglePostAnalytics(user.id, postId, {
        forceRefresh: args.refresh !== false,
      });
      if (!result) {
        return { jsonrpc: '2.0', id, result: textResult({ error: 'Post not found' }, true) };
      }
      return { jsonrpc: '2.0', id, result: textResult(result) };
    }

    if (toolName === 'get_analytics_summary') {
      const platform =
        typeof args.platform === 'string' &&
        ['INSTAGRAM', 'LINKEDIN', 'PINTEREST'].includes(args.platform.toUpperCase())
          ? (args.platform.toUpperCase() as Platform)
          : undefined;
      const result = await syncUserAnalytics(user.id, {
        platform,
        refresh: Boolean(args.refresh),
        limit: Number(args.limit) || 50,
      });
      return { jsonrpc: '2.0', id, result: textResult(result) };
    }

    if (toolName === 'list_pinterest_boards') {
      const [boards, defaults] = await Promise.all([
        listPinterestBoards(user.id),
        getDefaultPinterestBoard(user.id).catch(() => ({
          connected: true,
          defaultBoardId: null,
          defaultBoardName: null,
        })),
      ]);
      return {
        jsonrpc: '2.0',
        id,
        result: textResult({
          count: boards.length,
          defaultBoardId: defaults.defaultBoardId,
          defaultBoardName: defaults.defaultBoardName,
          boards,
        }),
      };
    }

    if (toolName === 'create_pinterest_board') {
      const name = String(args.name || '').trim();
      if (!name || name.length > 50) {
        return {
          jsonrpc: '2.0',
          id,
          result: textResult(
            { error: 'Board name is required and must be 50 characters or fewer.' },
            true
          ),
        };
      }
      const description =
        typeof args.description === 'string' && args.description.trim()
          ? args.description.trim()
          : undefined;
      const privacy = args.privacy === 'SECRET' ? 'SECRET' : 'PUBLIC';
      const board = await createPinterestBoard(user.id, { name, description, privacy });

      const existingDefaults = await getDefaultPinterestBoard(user.id).catch(() => ({
        connected: true,
        defaultBoardId: null,
        defaultBoardName: null,
      }));
      const shouldSetDefault = args.set_as_default !== false || !existingDefaults.defaultBoardId;
      const defaults = shouldSetDefault
        ? await setDefaultPinterestBoard(user.id, { id: board.id, name: board.name })
        : existingDefaults;

      return {
        jsonrpc: '2.0',
        id,
        result: textResult({
          success: true,
          board,
          defaultBoardId: defaults.defaultBoardId,
          defaultBoardName: defaults.defaultBoardName,
        }),
      };
    }

    if (toolName === 'update_post') {
      const idSet = new Set<string>();
      if (typeof args.post_id === 'string' && args.post_id.trim()) {
        idSet.add(args.post_id.trim());
      }
      if (Array.isArray(args.post_ids)) {
        for (const rawId of args.post_ids) {
          if (typeof rawId === 'string' && rawId.trim()) {
            idSet.add(rawId.trim());
          }
        }
      }

      const ids = Array.from(idSet);
      if (ids.length === 0) {
        return {
          jsonrpc: '2.0',
          id,
          result: textResult({ error: 'Provide post_id or a non-empty post_ids array.' }, true),
        };
      }

      let normalizedDestinationUrl: string | undefined;
      if (typeof args.destination_url === 'string' && args.destination_url.trim()) {
        const urlCheck = validateAffiliateDestinationUrl(args.destination_url);
        if (!urlCheck.valid || !urlCheck.normalizedUrl) {
          return {
            jsonrpc: '2.0',
            id,
            result: textResult({ error: urlCheck.error || 'Invalid destination_url.' }, true),
          };
        }
        normalizedDestinationUrl = urlCheck.normalizedUrl;
      }

      const hasBoardInput =
        (typeof args.board_id === 'string' && args.board_id.trim().length > 0) ||
        (typeof args.board_name === 'string' && args.board_name.trim().length > 0);
      const resolvedBoard = hasBoardInput
        ? await resolveBoardSelection(
            user.id,
            typeof args.board_id === 'string' ? args.board_id : undefined,
            typeof args.board_name === 'string' ? args.board_name : undefined
          )
        : {};

      const foundPosts = await prisma.post.findMany({
        where: { id: { in: ids }, userId: user.id },
        include: { versions: { orderBy: { version: 'desc' }, take: 1 } },
      });
      const foundMap = new Map(foundPosts.map((p) => [p.id, p]));

      const updated: Array<{ id: string; title: string; platform: string; boardId: string | null; boardName: string | null }> = [];
      const skipped: Array<{ id: string; reason: string }> = [];

      for (const reqId of ids) {
        const post = foundMap.get(reqId);
        if (!post) {
          skipped.push({ id: reqId, reason: 'Post not found' });
          continue;
        }
        if (post.status === 'POSTED') {
          skipped.push({ id: reqId, reason: 'Post is already published (POSTED)' });
          continue;
        }

        const currentContent = ((post.versions?.[0]?.content || post.content || {}) as unknown) as PostContent;
        const nextTitle =
          typeof args.title === 'string' && args.title.trim()
            ? args.title.trim().slice(0, post.platform === 'PINTEREST' ? PINTEREST_TITLE_MAX_CHARS : 160)
            : post.title;
        const nextContent: PostContent = {
          ...currentContent,
          ...(typeof args.caption === 'string' ? { caption: args.caption } : {}),
          ...(Array.isArray(args.hashtags)
            ? {
                hashtags: args.hashtags
                  .map((t: unknown) => String(t).trim().replace(/\s+/g, ''))
                  .filter(Boolean)
                  .map((t: string) => (t.startsWith('#') ? t : `#${t}`)),
              }
            : {}),
          ...(normalizedDestinationUrl ? { destinationUrl: normalizedDestinationUrl } : {}),
          ...(resolvedBoard.boardId ? { boardId: resolvedBoard.boardId } : {}),
          ...(resolvedBoard.boardName ? { boardName: resolvedBoard.boardName } : {}),
          ...(typeof args.affiliate_disclosure === 'boolean'
            ? { affiliateDisclosure: args.affiliate_disclosure }
            : {}),
        };

        await prisma.post.update({
          where: { id: post.id },
          data: {
            title: nextTitle,
            content: nextContent as unknown as Prisma.InputJsonValue,
          },
        });

        const latestVersion = post.versions?.[0];
        if (latestVersion?.id) {
          await prisma.postVersion.update({
            where: { id: latestVersion.id },
            data: {
              content: nextContent as unknown as Prisma.InputJsonValue,
            },
          });
        }

        updated.push({
          id: post.id,
          title: nextTitle,
          platform: post.platform,
          boardId: nextContent.boardId || null,
          boardName: nextContent.boardName || null,
        });
      }

      return {
        jsonrpc: '2.0',
        id,
        result: textResult(
          {
            success: updated.length > 0,
            updatedCount: updated.length,
            updated,
            ...(skipped.length > 0 ? { skipped } : {}),
          },
          updated.length === 0
        ),
      };
    }

    if (toolName === 'create_pinterest_pin') {
      const board = await resolveBoardSelection(user.id, args.board_id, args.board_name);
      const created = await createPinDraftRecord({
        userId: user.id,
        title: String(args.title || ''),
        description: String(args.description || ''),
        destinationUrl: String(args.destination_url || ''),
        imageUrl: typeof args.image_url === 'string' ? args.image_url : undefined,
        headline: typeof args.headline === 'string' ? args.headline : undefined,
        body: typeof args.body === 'string' ? args.body : undefined,
        boardId: board.boardId,
        boardName: board.boardName,
        hashtags: Array.isArray(args.hashtags) ? args.hashtags.map(String) : undefined,
        altText: typeof args.alt_text === 'string' ? args.alt_text : undefined,
        affiliateDisclosure: args.affiliate_disclosure !== false,
        scheduledAt: typeof args.scheduled_at === 'string' ? args.scheduled_at : undefined,
        runFactCheck: Boolean(args.run_fact_check),
      });

      return {
        jsonrpc: '2.0',
        id,
        result: textResult({ success: true, ...created }),
      };
    }

    if (toolName === 'batch_create_pins_from_csv') {
      const rows =
        typeof args.csv === 'string' && args.csv.trim().length > 0
          ? parseAffiliateSheetCsv(args.csv)
          : Array.isArray(args.items)
            ? args.items
                .filter((it: any) => it && it.product_name && it.affiliate_url)
                .map((it: any) => ({
                  productName: String(it.product_name),
                  affiliateUrl: String(it.affiliate_url),
                  imageUrl: it.image_url ? String(it.image_url) : undefined,
                  boardName: it.board_name ? String(it.board_name) : undefined,
                  boardId: it.board_id ? String(it.board_id) : undefined,
                  niche: it.niche ? String(it.niche) : undefined,
                  notes: it.notes ? String(it.notes) : undefined,
                  scheduledAt: it.scheduled_at ? String(it.scheduled_at) : undefined,
                }))
            : [];

      if (rows.length === 0) {
        return {
          jsonrpc: '2.0',
          id,
          result: textResult(
            {
              error:
                'No valid product rows found. Provide CSV text or items[] with product_name and affiliate_url.',
            },
            true
          ),
        };
      }

      let cachedBoards: PinterestBoard[] = [];
      try {
        cachedBoards = await listPinterestBoards(user.id);
      } catch {
        cachedBoards = [];
      }

      const dripSchedule = Boolean(args.drip_schedule);
      const intervalHours = Math.max(1, Number(args.interval_hours) || 6);
      const startMs =
        typeof args.start_at === 'string' && !isNaN(Date.parse(args.start_at))
          ? Date.parse(args.start_at)
          : Date.now() + 2 * 60 * 60 * 1000;

      const created: Array<Record<string, unknown>> = [];
      const errors: Array<{ productName: string; error: string }> = [];

      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        try {
          const board = await resolveBoardSelection(
            user.id,
            row.boardId,
            row.boardName,
            cachedBoards
          );
          const scheduledAt =
            row.scheduledAt ||
            (dripSchedule
              ? new Date(startMs + i * intervalHours * 60 * 60 * 1000).toISOString()
              : undefined);
          const description = row.notes
            ? `${row.productName} — ${row.notes}`
            : `Discover ${row.productName}. Save this Pin to check it out anytime.`;

          const res = await createPinDraftRecord({
            userId: user.id,
            title: row.productName,
            description,
            destinationUrl: row.affiliateUrl,
            imageUrl: row.imageUrl,
            headline: row.productName,
            body: row.notes || undefined,
            boardId: board.boardId,
            boardName: board.boardName,
            hashtags: buildKeywordsToHashtags(row.niche),
            affiliateDisclosure: args.affiliate_disclosure !== false,
            scheduledAt,
          });
          created.push({
            productName: row.productName,
            postId: res.post.id,
            status: res.post.status,
            scheduledAt: res.post.scheduledAt,
            destinationUrl: res.destinationUrl,
            boardId: res.boardId,
            ...(res.warning ? { warning: res.warning } : {}),
          });
        } catch (rowErr) {
          errors.push({
            productName: row.productName,
            error: rowErr instanceof Error ? rowErr.message : 'Failed to create Pin draft',
          });
        }
      }

      return {
        jsonrpc: '2.0',
        id,
        result: textResult({
          createdCount: created.length,
          errorCount: errors.length,
          created,
          ...(errors.length > 0 ? { errors } : {}),
        }),
      };
    }

    if (toolName === 'list_drafts') {
      const where: Record<string, unknown> = { userId: user.id };
      if (args.platform) where.platform = args.platform as Platform;
      if (args.status) where.status = args.status as PostStatus;
      const limit = Math.min(100, Math.max(1, Number(args.limit) || 20));

      const posts = await prisma.post.findMany({
        where,
        orderBy: { updatedAt: 'desc' },
        take: limit,
        select: {
          id: true,
          title: true,
          platform: true,
          status: true,
          scheduledAt: true,
          publishedAt: true,
          updatedAt: true,
          content: true,
          publishAttempts: {
            orderBy: { attemptedAt: 'desc' },
            select: { status: true, response: true },
          },
        },
      });

      const summaries = posts.map((p) => {
        const c = (p.content || {}) as Partial<PostContent>;
        const { platformUrl } = extractPublishReference({
          content: c,
          publishAttempts: p.publishAttempts,
        });
        return {
          id: p.id,
          title: p.title,
          platform: p.platform,
          status: p.status,
          format: c.format,
          destinationUrl: c.destinationUrl || null,
          boardName: c.boardName || null,
          factScore: c.critique?.overallScore ?? null,
          platformUrl,
          analytics: c.analytics ?? null,
          scheduledAt: p.scheduledAt,
          publishedAt: p.publishedAt,
          updatedAt: p.updatedAt,
        };
      });

      return {
        jsonrpc: '2.0',
        id,
        result: textResult({ count: summaries.length, drafts: summaries }),
      };
    }

    if (toolName === 'run_fact_check') {
      const postId = String(args.post_id || '').trim();
      const post = await prisma.post.findFirst({ where: { id: postId, userId: user.id } });
      if (!post) {
        return { jsonrpc: '2.0', id, result: textResult({ error: 'Post not found' }, true) };
      }

      const content = (post.content || {}) as unknown as PostContent;
      const aiCreds = await getResolvedAiCredentials(user.id);
      const critique = await critiquePostDraft({
        title: post.title,
        content,
        platform: post.platform as Platform,
        userPrompt: content.sourcePrompt,
        existingSources: content.sources || [],
        aiCreds,
        userId: user.id,
        enableExtraSearch: true,
      });

      await prisma.post.update({
        where: { id: post.id },
        data: {
          content: {
            ...content,
            sources: critique.verifiedSources,
            critique,
          } as unknown as Prisma.InputJsonValue,
        },
      });

      return { jsonrpc: '2.0', id, result: textResult({ postId: post.id, critique }) };
    }

    if (toolName === 'approve_post') {
      const idSet = new Set<string>();
      if (typeof args.post_id === 'string' && args.post_id.trim()) {
        idSet.add(args.post_id.trim());
      }
      if (Array.isArray(args.post_ids)) {
        for (const rawId of args.post_ids) {
          if (typeof rawId === 'string' && rawId.trim()) {
            idSet.add(rawId.trim());
          }
        }
      }

      const ids = Array.from(idSet);
      if (ids.length === 0) {
        return {
          jsonrpc: '2.0',
          id,
          result: textResult({ error: 'Provide post_id or a non-empty post_ids array.' }, true),
        };
      }

      const foundPosts = await prisma.post.findMany({
        where: { id: { in: ids }, userId: user.id },
        select: { id: true, title: true, platform: true, status: true },
      });
      const foundMap = new Map(foundPosts.map((p) => [p.id, p]));

      const skipped: Array<{ id: string; reason: string }> = [];
      const approvable: Array<{ id: string; title: string; platform: string; previousStatus: string }> = [];
      const toUpdateIds: string[] = [];

      for (const reqId of ids) {
        const post = foundMap.get(reqId);
        if (!post) {
          skipped.push({ id: reqId, reason: 'Post not found' });
          continue;
        }
        if (post.status === 'POSTED') {
          skipped.push({ id: reqId, reason: 'Post is already published (POSTED)' });
          continue;
        }
        approvable.push({
          id: post.id,
          title: post.title,
          platform: post.platform,
          previousStatus: post.status,
        });
        if (post.status !== 'APPROVED') {
          toUpdateIds.push(post.id);
        }
      }

      if (toUpdateIds.length > 0) {
        await prisma.post.updateMany({
          where: { id: { in: toUpdateIds }, userId: user.id },
          data: { status: 'APPROVED' as PostStatus },
        });
      }

      const approved = approvable.map((p) => ({ ...p, status: 'APPROVED' }));
      return {
        jsonrpc: '2.0',
        id,
        result: textResult(
          {
            success: approved.length > 0,
            approvedCount: approved.length,
            approved,
            ...(skipped.length > 0 ? { skipped } : {}),
          },
          approved.length === 0
        ),
      };
    }

    if (toolName === 'schedule_post') {
      const postId = String(args.post_id || '').trim();
      const scheduledAt = new Date(String(args.scheduled_at || ''));
      if (isNaN(scheduledAt.getTime()) || scheduledAt.getTime() <= Date.now()) {
        return {
          jsonrpc: '2.0',
          id,
          result: textResult({ error: 'scheduled_at must be a valid future ISO-8601 timestamp.' }, true),
        };
      }

      const post = await prisma.post.findFirst({ where: { id: postId, userId: user.id } });
      if (!post) {
        return { jsonrpc: '2.0', id, result: textResult({ error: 'Post not found' }, true) };
      }

      const updated = await prisma.post.update({
        where: { id: post.id },
        data: { status: 'SCHEDULED', scheduledAt },
        select: { id: true, title: true, platform: true, status: true, scheduledAt: true },
      });

      return { jsonrpc: '2.0', id, result: textResult({ success: true, post: updated }) };
    }

    if (toolName === 'publish_post') {
      const postId = String(args.post_id || '').trim();
      const ok = await publishSinglePost(postId, user.id);
      const updated = await prisma.post.findFirst({
        where: { id: postId, userId: user.id },
        select: { id: true, title: true, platform: true, status: true, errorMessage: true, publishedAt: true },
      });
      return {
        jsonrpc: '2.0',
        id,
        result: textResult({ success: ok, post: updated }, !ok),
      };
    }

    return {
      jsonrpc: '2.0',
      id,
      error: {
        code: -32602,
        message: `Unknown tool: ${toolName}`,
      },
    };
  } catch (err) {
    return {
      jsonrpc: '2.0',
      id,
      result: textResult(
        { error: err instanceof Error ? err.message : 'Tool execution failed' },
        true
      ),
    };
  }
}
