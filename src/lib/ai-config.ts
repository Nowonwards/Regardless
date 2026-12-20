import crypto from 'crypto';
import { prisma } from '@/lib/prisma';
import { decryptSecret, encryptSecret } from '@/lib/crypto';
import {
  DEFAULT_GEMINI_TEXT_MODEL,
  DEFAULT_GEMINI_DRAFT_MODEL,
  DEFAULT_GEMINI_IMAGE_MODEL,
} from '@/lib/gemini';

interface UserAiSettingRow {
  userId: string;
  geminiApiKey: string | null;
  geminiTextModel: string | null;
  geminiDraftModel: string | null;
  geminiImageModel: string | null;
  ollamaApiKey: string | null;
  ollamaBaseUrl: string | null;
  ollamaModel: string | null;
  higgsfieldKey: string | null;
  composioApiKey: string | null;
  reelProvider: string;
  slideProvider: string;
  textProvider: string;
}

/**
 * Checks whether the in-memory PrismaClient singleton predates the Gemini schema fields.
 * Prevents runtime crashes when a long-lived dev server was booted before `prisma generate`.
 */
function isPrismaGeminiSchemaStale(): boolean {
  const fields = (prisma as any)?._runtimeDataModel?.models?.UserAiSetting?.fields;
  if (!Array.isArray(fields)) {
    return false;
  }
  return !fields.some((f: any) => f?.name === 'geminiTextModel');
}

async function findUserAiSettingRecord(userId: string): Promise<UserAiSettingRow | null> {
  if (isPrismaGeminiSchemaStale()) {
    const rows = await prisma.$queryRaw<UserAiSettingRow[]>`
      SELECT
        "userId",
        "geminiApiKey",
        "geminiTextModel",
        "geminiDraftModel",
        "geminiImageModel",
        "ollamaApiKey",
        "ollamaBaseUrl",
        "ollamaModel",
        "higgsfieldKey",
        "composioApiKey",
        "reelProvider",
        "slideProvider",
        "textProvider"
      FROM "UserAiSetting"
      WHERE "userId" = ${userId}
      LIMIT 1
    `;
    return rows[0] || null;
  }

  return prisma.userAiSetting.findUnique({
    where: { userId },
  }) as Promise<UserAiSettingRow | null>;
}

async function upsertUserAiSettingRecord(
  userId: string,
  data: Omit<UserAiSettingRow, 'userId'>
): Promise<void> {
  if (isPrismaGeminiSchemaStale()) {
    const rowId = crypto.randomUUID();
    await prisma.$executeRaw`
      INSERT INTO "UserAiSetting" (
        "id",
        "userId",
        "geminiApiKey",
        "geminiTextModel",
        "geminiDraftModel",
        "geminiImageModel",
        "ollamaApiKey",
        "ollamaBaseUrl",
        "ollamaModel",
        "higgsfieldKey",
        "composioApiKey",
        "reelProvider",
        "slideProvider",
        "textProvider",
        "createdAt",
        "updatedAt"
      ) VALUES (
        ${rowId},
        ${userId},
        ${data.geminiApiKey},
        ${data.geminiTextModel},
        ${data.geminiDraftModel},
        ${data.geminiImageModel},
        ${data.ollamaApiKey},
        ${data.ollamaBaseUrl},
        ${data.ollamaModel},
        ${data.higgsfieldKey},
        ${data.composioApiKey},
        ${data.reelProvider},
        ${data.slideProvider},
        ${data.textProvider},
        NOW(),
        NOW()
      )
      ON CONFLICT ("userId") DO UPDATE SET
        "geminiApiKey" = EXCLUDED."geminiApiKey",
        "geminiTextModel" = EXCLUDED."geminiTextModel",
        "geminiDraftModel" = EXCLUDED."geminiDraftModel",
        "geminiImageModel" = EXCLUDED."geminiImageModel",
        "ollamaApiKey" = EXCLUDED."ollamaApiKey",
        "ollamaBaseUrl" = EXCLUDED."ollamaBaseUrl",
        "ollamaModel" = EXCLUDED."ollamaModel",
        "higgsfieldKey" = EXCLUDED."higgsfieldKey",
        "composioApiKey" = EXCLUDED."composioApiKey",
        "reelProvider" = EXCLUDED."reelProvider",
        "slideProvider" = EXCLUDED."slideProvider",
        "textProvider" = EXCLUDED."textProvider",
        "updatedAt" = NOW()
    `;
    return;
  }

  await prisma.userAiSetting.upsert({
    where: { userId },
    create: {
      userId,
      ...data,
    },
    update: data,
  });
}

async function clearProviderKeyRecord(
  userId: string,
  provider: AiProviderId
): Promise<void> {
  if (isPrismaGeminiSchemaStale()) {
    if (provider === 'gemini') {
      await prisma.$executeRaw`UPDATE "UserAiSetting" SET "geminiApiKey" = NULL, "updatedAt" = NOW() WHERE "userId" = ${userId}`;
    } else if (provider === 'ollama') {
      await prisma.$executeRaw`UPDATE "UserAiSetting" SET "ollamaApiKey" = NULL, "updatedAt" = NOW() WHERE "userId" = ${userId}`;
    } else if (provider === 'higgsfield') {
      await prisma.$executeRaw`UPDATE "UserAiSetting" SET "higgsfieldKey" = NULL, "updatedAt" = NOW() WHERE "userId" = ${userId}`;
    } else if (provider === 'composio') {
      await prisma.$executeRaw`UPDATE "UserAiSetting" SET "composioApiKey" = NULL, "updatedAt" = NOW() WHERE "userId" = ${userId}`;
    }
    return;
  }

  const updateData: {
    geminiApiKey?: string | null;
    ollamaApiKey?: string | null;
    higgsfieldKey?: string | null;
    composioApiKey?: string | null;
  } = {};

  if (provider === 'gemini') updateData.geminiApiKey = null;
  if (provider === 'ollama') updateData.ollamaApiKey = null;
  if (provider === 'higgsfield') updateData.higgsfieldKey = null;
  if (provider === 'composio') updateData.composioApiKey = null;

  await prisma.userAiSetting.update({
    where: { userId },
    data: updateData,
  });
}

export type ReelProvider = 'gemini' | 'higgsfield' | 'composio_gemini' | 'local_motion';
export type SlideProvider = 'gemini' | 'composio_gemini' | 'higgsfield' | 'og_typography';
export type TextProvider = 'gemini' | 'ollama' | 'composio_gemini' | 'auto';
export type AiProviderId = 'gemini' | 'ollama' | 'higgsfield' | 'composio';

export interface AiRoutingConfig {
  reelProvider: ReelProvider;
  slideProvider: SlideProvider;
  textProvider: TextProvider;
}

export interface ProviderConnectionState {
  connected: boolean;
  hasKey: boolean;
  apiKeyMasked: string | null;
  baseUrl?: string;
  model?: string;
  textModel?: string;
  draftModel?: string;
  imageModel?: string;
  details?: string;
}

export interface UserAiConfigResponse {
  gemini: ProviderConnectionState;
  ollama: ProviderConnectionState;
  higgsfield: ProviderConnectionState;
  composio: ProviderConnectionState;
  routing: AiRoutingConfig;
}

export interface ResolvedAiCredentials {
  geminiApiKey: string | null;
  geminiTextModel: string;
  geminiDraftModel: string;
  geminiImageModel: string;
  ollamaApiKey: string | null;
  ollamaBaseUrl: string;
  ollamaModel: string;
  higgsfieldKey: string | null;
  composioApiKey: string | null;
  routing: AiRoutingConfig;
}

/**
 * Masks an API key for safe display in the frontend UI.
 */
export function maskApiKey(key: string | null | undefined): string | null {
  if (!key || key.length === 0) return null;
  if (key.length <= 8) return '••••••••';
  const prefix = key.slice(0, 4);
  const suffix = key.slice(-4);
  return `${prefix}••••••••${suffix}`;
}

function normalizeCloudBaseUrl(url?: string | null): string {
  if (!url || url.includes('127.0.0.1') || url.includes('localhost')) {
    return 'https://api.ollama.com';
  }
  return url;
}

function normalizeCloudModel(model?: string | null): string {
  if (!model || model === 'gemma4:31b-cloud') {
    return 'gemma4:31b';
  }
  return model;
}

const DEPRECATED_GEMINI_TEXT_MODELS = new Set([
  'gemini-2.5-flash',
  'gemini-2.5-pro',
  'gemini-2.0-flash',
  'gemini-2.0-flash-lite',
]);

/**
 * Replaces empty or deprecated legacy Gemini text model IDs with the current active default.
 */
export function normalizeGeminiTextModel(model?: string | null): string {
  const trimmed = model?.trim();
  if (!trimmed) return DEFAULT_GEMINI_TEXT_MODEL;
  const lower = trimmed.toLowerCase();
  if (
    DEPRECATED_GEMINI_TEXT_MODELS.has(lower) ||
    lower.startsWith('gemini-1.5-') ||
    lower.startsWith('gemini-1.0-')
  ) {
    return DEFAULT_GEMINI_TEXT_MODEL;
  }
  return trimmed;
}

/**
 * Replaces empty or shut-down Imagen model IDs with the current Nano Banana image default.
 */
export function normalizeGeminiImageModel(model?: string | null): string {
  const trimmed = model?.trim();
  if (!trimmed) return DEFAULT_GEMINI_IMAGE_MODEL;
  if (trimmed.toLowerCase().startsWith('imagen-')) {
    return DEFAULT_GEMINI_IMAGE_MODEL;
  }
  return trimmed;
}

/**
 * Ensures that the given userId exists in the database User table,
 * resolving to a valid User ID to guarantee foreign key integrity.
 */
async function ensureDbUserId(userId?: string): Promise<string | undefined> {
  if (!userId) return undefined;

  try {
    const existing = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true },
    });
    if (existing) return existing.id;

    if (userId.includes('@')) {
      const byEmail = await prisma.user.findFirst({
        where: { email: userId.toLowerCase().trim() },
        select: { id: true },
      });
      if (byEmail) return byEmail.id;
    }

    try {
      const created = await prisma.user.create({
        data: {
          id: userId,
          email: userId.includes('@') ? userId.toLowerCase().trim() : `${userId}@regardless.local`,
          name: 'User',
        },
        select: { id: true },
      });
      return created.id;
    } catch {
      const retried = await prisma.user.findUnique({
        where: { id: userId },
        select: { id: true },
      });
      return retried?.id || userId;
    }
  } catch (err) {
    console.error('[ensureDbUserId] Error validating user:', err);
    return userId;
  }
}

/**
 * Retrieves the raw decrypted/plain AI configuration and credentials.
 */
export async function getResolvedAiCredentials(
  userId?: string
): Promise<ResolvedAiCredentials> {
  const envGeminiKey = process.env.GEMINI_API_KEY || null;
  const envOllamaKey = process.env.OLLAMA_API_KEY || null;
  const envOllamaBase = normalizeCloudBaseUrl(process.env.OLLAMA_BASE_URL);
  const envOllamaModel = normalizeCloudModel(process.env.OLLAMA_MODEL);
  const envHfCreds = process.env.HF_CREDENTIALS || null;
  // NOTE: process.env.COMPOSIO_API_KEY is reserved strictly for social platform integrations (OAuth/publishing).
  // AI generation requires a user-provided Composio API key from UserAiSetting.

  if (!userId) {
    return {
      geminiApiKey: envGeminiKey,
      geminiTextModel: DEFAULT_GEMINI_TEXT_MODEL,
      geminiDraftModel: DEFAULT_GEMINI_DRAFT_MODEL,
      geminiImageModel: DEFAULT_GEMINI_IMAGE_MODEL,
      ollamaApiKey: envOllamaKey,
      ollamaBaseUrl: envOllamaBase,
      ollamaModel: envOllamaModel,
      higgsfieldKey: envHfCreds,
      composioApiKey: null,
      routing: {
        reelProvider: envHfCreds ? 'higgsfield' : 'local_motion',
        slideProvider: envGeminiKey ? 'gemini' : envHfCreds ? 'higgsfield' : 'og_typography',
        textProvider: envGeminiKey ? 'gemini' : 'ollama',
      },
    };
  }

  const resolvedUserId = (await ensureDbUserId(userId)) || userId;

  try {
    const dbSetting = await findUserAiSettingRecord(resolvedUserId);

    // For authenticated users, credentials must be isolated to their own account.
    // We do NOT fall back to server admin .env keys for user connection status.
    const geminiApiKey = decryptSecret(dbSetting?.geminiApiKey)?.trim() || null;
    const geminiTextModel = normalizeGeminiTextModel(dbSetting?.geminiTextModel);
    const geminiDraftModel = normalizeGeminiTextModel(dbSetting?.geminiDraftModel);
    const geminiImageModel = normalizeGeminiImageModel(dbSetting?.geminiImageModel);

    const ollamaApiKey = decryptSecret(dbSetting?.ollamaApiKey)?.trim() || null;
    const ollamaBaseUrl = normalizeCloudBaseUrl(dbSetting?.ollamaBaseUrl);
    const ollamaModel = normalizeCloudModel(dbSetting?.ollamaModel);
    const higgsfieldKey = decryptSecret(dbSetting?.higgsfieldKey)?.trim() || null;
    const composioApiKey = decryptSecret(dbSetting?.composioApiKey)?.trim() || null;

    // Determine viable reel provider based on connected keys
    let reelProvider: ReelProvider = 'local_motion';
    if (dbSetting?.reelProvider === 'gemini' && geminiApiKey) {
      reelProvider = 'gemini';
    } else if (dbSetting?.reelProvider === 'higgsfield' && higgsfieldKey) {
      reelProvider = 'higgsfield';
    } else if (dbSetting?.reelProvider === 'composio_gemini' && composioApiKey) {
      reelProvider = 'composio_gemini';
    } else if (dbSetting?.reelProvider === 'local_motion') {
      reelProvider = 'local_motion';
    } else if (higgsfieldKey) {
      reelProvider = 'higgsfield';
    } else if (composioApiKey) {
      reelProvider = 'composio_gemini';
    } else if (geminiApiKey) {
      reelProvider = 'gemini';
    } else {
      reelProvider = 'local_motion';
    }

    // Determine viable slide image provider based on connected keys
    let slideProvider: SlideProvider = 'og_typography';
    if (dbSetting?.slideProvider === 'gemini' && geminiApiKey) {
      slideProvider = 'gemini';
    } else if (dbSetting?.slideProvider === 'composio_gemini' && composioApiKey) {
      slideProvider = 'composio_gemini';
    } else if (dbSetting?.slideProvider === 'higgsfield' && higgsfieldKey) {
      slideProvider = 'higgsfield';
    } else if (dbSetting?.slideProvider === 'og_typography') {
      slideProvider = 'og_typography';
    } else if (geminiApiKey) {
      slideProvider = 'gemini';
    } else if (composioApiKey) {
      slideProvider = 'composio_gemini';
    } else if (higgsfieldKey) {
      slideProvider = 'higgsfield';
    } else {
      slideProvider = 'og_typography';
    }

    // Determine viable text provider based on connected keys
    let textProvider: TextProvider = 'ollama';
    if (dbSetting?.textProvider === 'gemini' && geminiApiKey) {
      textProvider = 'gemini';
    } else if (dbSetting?.textProvider === 'composio_gemini' && composioApiKey) {
      textProvider = 'composio_gemini';
    } else if (dbSetting?.textProvider === 'ollama' && ollamaApiKey) {
      textProvider = 'ollama';
    } else if (dbSetting?.textProvider === 'auto') {
      textProvider = 'auto';
    } else if (geminiApiKey) {
      textProvider = 'gemini';
    } else if (ollamaApiKey) {
      textProvider = 'ollama';
    } else if (composioApiKey) {
      textProvider = 'composio_gemini';
    } else {
      textProvider = 'ollama';
    }

    return {
      geminiApiKey,
      geminiTextModel,
      geminiDraftModel,
      geminiImageModel,
      ollamaApiKey,
      ollamaBaseUrl,
      ollamaModel,
      higgsfieldKey,
      composioApiKey,
      routing: {
        reelProvider,
        slideProvider,
        textProvider,
      },
    };
  } catch (error) {
    console.error('[getResolvedAiCredentials] Error reading settings from DB:', error);
    return {
      geminiApiKey: null,
      geminiTextModel: DEFAULT_GEMINI_TEXT_MODEL,
      geminiDraftModel: DEFAULT_GEMINI_DRAFT_MODEL,
      geminiImageModel: DEFAULT_GEMINI_IMAGE_MODEL,
      ollamaApiKey: null,
      ollamaBaseUrl: normalizeCloudBaseUrl(null),
      ollamaModel: normalizeCloudModel(null),
      higgsfieldKey: null,
      composioApiKey: null,
      routing: {
        reelProvider: 'local_motion',
        slideProvider: 'og_typography',
        textProvider: 'ollama',
      },
    };
  }
}

/**
 * Formats user AI configuration for client responses with masked keys.
 */
export async function getUserAiConfig(userId: string): Promise<UserAiConfigResponse> {
  const resolvedUserId = (await ensureDbUserId(userId)) || userId;
  const resolved = await getResolvedAiCredentials(resolvedUserId);

  return {
    gemini: {
      connected: Boolean(resolved.geminiApiKey),
      hasKey: Boolean(resolved.geminiApiKey),
      apiKeyMasked: maskApiKey(resolved.geminiApiKey),
      model: resolved.geminiTextModel,
      textModel: resolved.geminiTextModel,
      draftModel: resolved.geminiDraftModel,
      imageModel: resolved.geminiImageModel,
    },
    ollama: {
      connected: Boolean(resolved.ollamaApiKey),
      hasKey: Boolean(resolved.ollamaApiKey),
      apiKeyMasked: maskApiKey(resolved.ollamaApiKey),
      baseUrl: resolved.ollamaBaseUrl,
      model: resolved.ollamaModel,
    },
    higgsfield: {
      connected: Boolean(resolved.higgsfieldKey),
      hasKey: Boolean(resolved.higgsfieldKey),
      apiKeyMasked: maskApiKey(resolved.higgsfieldKey),
      model: 'bytedance/seedance-2.5/text-to-video',
    },
    composio: {
      connected: Boolean(resolved.composioApiKey),
      hasKey: Boolean(resolved.composioApiKey),
      apiKeyMasked: maskApiKey(resolved.composioApiKey),
      model: 'gemini-2.5-flash',
    },
    routing: resolved.routing,
  };
}

/**
 * Disconnects an AI provider for a user, clearing the stored API key in the database.
 */
export async function disconnectAiProvider(
  userId: string,
  provider: AiProviderId
): Promise<UserAiConfigResponse> {
  const resolvedUserId = (await ensureDbUserId(userId)) || userId;
  const existing = await findUserAiSettingRecord(resolvedUserId);

  if (existing) {
    await clearProviderKeyRecord(resolvedUserId, provider);
  }

  return getUserAiConfig(resolvedUserId);
}

/**
 * Saves user AI configuration and routing choices to the database.
 */
export async function saveUserAiConfig(
  userId: string,
  payload: {
    geminiApiKey?: string | null;
    geminiTextModel?: string;
    geminiDraftModel?: string;
    geminiImageModel?: string;
    ollamaApiKey?: string | null;
    ollamaBaseUrl?: string;
    ollamaModel?: string;
    higgsfieldKey?: string | null;
    composioApiKey?: string | null;
    reelProvider?: ReelProvider;
    slideProvider?: SlideProvider;
    textProvider?: TextProvider;
    disconnect?: AiProviderId;
  }
): Promise<UserAiConfigResponse> {
  const resolvedUserId = (await ensureDbUserId(userId)) || userId;

  if (payload.disconnect) {
    return disconnectAiProvider(resolvedUserId, payload.disconnect);
  }

  const existing = await findUserAiSettingRecord(resolvedUserId);

  const shouldUpdateKey = (
    newKey: string | null | undefined,
    currentKey: string | null | undefined
  ): string | null => {
    const normalizedCurrent = currentKey ?? null;
    if (newKey === undefined) return normalizedCurrent;
    if (newKey === null) return null;
    if (typeof newKey === 'string') {
      if (newKey.includes('••••')) return normalizedCurrent;
      const trimmed = newKey.trim();
      if (trimmed.length === 0) return normalizedCurrent;
      return trimmed;
    }
    return normalizedCurrent;
  };

  const geminiApiKey = shouldUpdateKey(
    payload.geminiApiKey,
    decryptSecret(existing?.geminiApiKey)
  );
  const ollamaApiKey = shouldUpdateKey(
    payload.ollamaApiKey,
    decryptSecret(existing?.ollamaApiKey)
  );
  const higgsfieldKey = shouldUpdateKey(
    payload.higgsfieldKey,
    decryptSecret(existing?.higgsfieldKey)
  );
  const composioApiKey = shouldUpdateKey(
    payload.composioApiKey,
    decryptSecret(existing?.composioApiKey)
  );

  const geminiTextModel = normalizeGeminiTextModel(
    payload.geminiTextModel !== undefined
      ? payload.geminiTextModel
      : existing?.geminiTextModel
  );

  const geminiDraftModel = normalizeGeminiTextModel(
    payload.geminiDraftModel !== undefined
      ? payload.geminiDraftModel
      : existing?.geminiDraftModel
  );

  const geminiImageModel = normalizeGeminiImageModel(
    payload.geminiImageModel !== undefined
      ? payload.geminiImageModel
      : existing?.geminiImageModel
  );

  const ollamaBaseUrl =
    payload.ollamaBaseUrl !== undefined
      ? payload.ollamaBaseUrl.trim() || 'https://api.ollama.com'
      : existing?.ollamaBaseUrl?.trim() || 'https://api.ollama.com';

  const ollamaModel =
    payload.ollamaModel !== undefined
      ? payload.ollamaModel.trim() || 'gemma4:31b'
      : existing?.ollamaModel?.trim() || 'gemma4:31b';

  const reelProvider =
    payload.reelProvider || (existing?.reelProvider as ReelProvider) || 'higgsfield';
  const slideProvider =
    payload.slideProvider ||
    (existing?.slideProvider as SlideProvider) ||
    (geminiApiKey ? 'gemini' : 'composio_gemini');
  const textProvider =
    payload.textProvider ||
    (existing?.textProvider as TextProvider) ||
    (geminiApiKey ? 'gemini' : 'ollama');

  await upsertUserAiSettingRecord(resolvedUserId, {
    geminiApiKey: encryptSecret(geminiApiKey),
    geminiTextModel,
    geminiDraftModel,
    geminiImageModel,
    ollamaApiKey: encryptSecret(ollamaApiKey),
    ollamaBaseUrl,
    ollamaModel,
    higgsfieldKey: encryptSecret(higgsfieldKey),
    composioApiKey: encryptSecret(composioApiKey),
    reelProvider,
    slideProvider,
    textProvider,
  });

  return getUserAiConfig(resolvedUserId);
}
