import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { listPinterestBoards } from '@/lib/composio';
import { getResolvedAiCredentials } from '@/lib/ai-config';
import { critiquePostDraft } from '@/lib/agents/critic';
import { publishSinglePost } from '@/lib/jobs/scheduler';
import { buildSlideOgImageUrl } from '@/lib/og/slide-generator';
import { parseCreativeDirection } from '@/lib/creative-direction';
import {
  appendAffiliateDisclosure,
  parseAffiliateSheetCsv,
  PINTEREST_ALT_TEXT_MAX_CHARS,
  PINTEREST_TITLE_MAX_CHARS,
  validateAffiliateDestinationUrl,
} from '@/lib/pinterest-affiliate';
import type { AuthUser } from '@/lib/auth';
import type { Platform, PostContent, PostStatus, PinterestBoard } from '@/types';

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
    name: 'list_pinterest_boards',
    description:
      'List all Pinterest boards from the user’s connected Pinterest account so affiliate Pins can target the right niche board.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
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
          version: '1.0.0',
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
    if (toolName === 'list_pinterest_boards') {
      const boards = await listPinterestBoards(user.id);
      return {
        jsonrpc: '2.0',
        id,
        result: textResult({ count: boards.length, boards }),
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
        },
      });

      const summaries = posts.map((p) => {
        const c = (p.content || {}) as Partial<PostContent>;
        return {
          id: p.id,
          title: p.title,
          platform: p.platform,
          status: p.status,
          format: c.format,
          destinationUrl: c.destinationUrl || null,
          boardName: c.boardName || null,
          factScore: c.critique?.overallScore ?? null,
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
