jest.mock('@/lib/prisma', () => ({
  prisma: {
    $queryRaw: jest.fn().mockResolvedValue([]),
    $executeRaw: jest.fn().mockResolvedValue(1),
    user: {
      findUnique: jest.fn().mockResolvedValue(null),
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({ id: 'mock-user-id' }),
    },
    userAiSetting: {
      findUnique: jest.fn().mockResolvedValue(null),
      update: jest.fn().mockResolvedValue({}),
      upsert: jest.fn().mockResolvedValue({}),
    },
  },
}));

import { maskApiKey, getResolvedAiCredentials } from '@/lib/ai-config';

describe('AI Configuration & Task Routing', () => {
  describe('maskApiKey', () => {
    it('returns null for null, undefined, or empty string', () => {
      // Arrange & Act & Assert
      expect(maskApiKey(null)).toBeNull();
      expect(maskApiKey(undefined)).toBeNull();
      expect(maskApiKey('')).toBeNull();
    });

    it('returns dots for short keys (<= 8 chars)', () => {
      // Arrange
      const shortKey = 'secret';

      // Act
      const masked = maskApiKey(shortKey);

      // Assert
      expect(masked).toBe('••••••••');
    });

    it('masks the middle of long API keys preserving first and last 4 characters', () => {
      // Arrange
      const longKey = 'ollama_cloud_secret_key_1234';

      // Act
      const masked = maskApiKey(longKey);

      // Assert
      expect(masked).toBe('olla••••••••1234');
    });
  });

  describe('getResolvedAiCredentials fallback', () => {
    it('resolves fallback credentials when no userId is passed', async () => {
      // Arrange & Act
      const resolved = await getResolvedAiCredentials();

      // Assert
      expect(resolved).toBeDefined();
      expect(resolved.ollamaBaseUrl).toBeDefined();
      expect(resolved.routing).toBeDefined();
      expect(['higgsfield', 'composio_gemini', 'local_motion']).toContain(
        resolved.routing.reelProvider
      );
      expect(['gemini', 'composio_gemini', 'higgsfield', 'og_typography']).toContain(
        resolved.routing.slideProvider
      );
      expect(['gemini', 'ollama', 'composio_gemini', 'auto']).toContain(
        resolved.routing.textProvider
      );
    });

    it('isolates credentials per user and returns null keys when DB setting is empty', async () => {
      // Arrange & Act
      const resolved = await getResolvedAiCredentials('user-without-keys-123');

      // Assert: Must not fall back to server admin env keys for logged-in user
      expect(resolved.geminiApiKey).toBeNull();
      expect(resolved.ollamaApiKey).toBeNull();
      expect(resolved.higgsfieldKey).toBeNull();
      expect(resolved.composioApiKey).toBeNull();
    });
  });

  describe('disconnectAiProvider', () => {
    it('disconnects an AI provider and returns updated disconnected state', async () => {
      // Arrange
      const { disconnectAiProvider } = await import('@/lib/ai-config');

      // Act
      const updatedOllama = await disconnectAiProvider('test-user-disconnect', 'ollama');
      const updatedGemini = await disconnectAiProvider('test-user-disconnect', 'gemini');

      // Assert
      expect(updatedOllama.ollama.connected).toBe(false);
      expect(updatedOllama.ollama.hasKey).toBe(false);
      expect(updatedOllama.ollama.apiKeyMasked).toBeNull();
      expect(updatedGemini.gemini.connected).toBe(false);
      expect(updatedGemini.gemini.hasKey).toBe(false);
      expect(updatedGemini.gemini.apiKeyMasked).toBeNull();
    });
  });

  describe('stale Prisma runtime schema fallback', () => {
    it('falls back to parameterized raw SQL in saveUserAiConfig and getResolvedAiCredentials when _runtimeDataModel lacks geminiTextModel', async () => {
      const { prisma } = await import('@/lib/prisma');
      const { saveUserAiConfig } = await import('@/lib/ai-config');

      (prisma as any)._runtimeDataModel = {
        models: {
          UserAiSetting: {
            fields: [{ name: 'id' }, { name: 'userId' }, { name: 'ollamaApiKey' }],
          },
        },
      };
      (prisma.$queryRaw as jest.Mock).mockResolvedValueOnce([]).mockResolvedValueOnce([
        {
          userId: 'stale-user-1',
          geminiApiKey: 'AIzaStaleFallbackKey1234',
          geminiTextModel: 'gemini-2.5-flash',
          geminiDraftModel: 'gemini-2.5-pro',
          geminiImageModel: 'imagen-3.0-generate-002',
          ollamaApiKey: null,
          ollamaBaseUrl: 'https://api.ollama.com',
          ollamaModel: 'gemma4:31b',
          higgsfieldKey: null,
          composioApiKey: null,
          reelProvider: 'local_motion',
          slideProvider: 'gemini',
          textProvider: 'gemini',
        },
      ]);

      try {
        const result = await saveUserAiConfig('stale-user-1', {
          geminiImageModel: 'imagen-3.0-generate-002',
          geminiDraftModel: 'gemini-2.5-pro',
        });

        expect(prisma.$executeRaw).toHaveBeenCalledTimes(1);
        expect(prisma.userAiSetting.upsert).not.toHaveBeenCalled();
        // Deprecated legacy model IDs in DB auto-normalize to active screenshot defaults
        expect(result.gemini.imageModel).toBe('gemini-nano-banana-2.1');
        expect(result.gemini.draftModel).toBe('gemini-3.5-flash-lite');
      } finally {
        delete (prisma as any)._runtimeDataModel;
      }
    });

    it('preserves active Gemini models such as gemini-3.6-flash and gemini-3.1-flash-image', async () => {
      const { prisma } = await import('@/lib/prisma');
      const { getResolvedAiCredentials } = await import('@/lib/ai-config');

      (prisma.userAiSetting.findUnique as jest.Mock).mockResolvedValueOnce({
        userId: 'active-user-1',
        geminiApiKey: 'AIzaActiveKey1234',
        geminiTextModel: 'gemini-3.6-flash',
        geminiDraftModel: 'gemini-3.8-flash',
        geminiImageModel: 'gemini-3.1-flash-image',
        ollamaApiKey: null,
        ollamaBaseUrl: 'https://api.ollama.com',
        ollamaModel: 'gemma4:31b',
        higgsfieldKey: null,
        composioApiKey: null,
        reelProvider: 'local_motion',
        slideProvider: 'gemini',
        textProvider: 'gemini',
      });

      const resolved = await getResolvedAiCredentials('active-user-1');
      expect(resolved.geminiTextModel).toBe('gemini-3.6-flash');
      expect(resolved.geminiDraftModel).toBe('gemini-3.8-flash');
      expect(resolved.geminiImageModel).toBe('gemini-3.1-flash-image');
    });

    it('preserves gemini-2.5-flash-lite while normalizing deprecated 2.5 models to default', async () => {
      const { normalizeGeminiTextModel } = await import('@/lib/ai-config');

      expect(normalizeGeminiTextModel('gemini-2.5-flash-lite')).toBe('gemini-2.5-flash-lite');
      expect(normalizeGeminiTextModel('gemini-2.5-flash')).toBe('gemini-3.5-flash-lite');
      expect(normalizeGeminiTextModel('gemini-2.5-pro')).toBe('gemini-3.5-flash-lite');
    });
  });
});
