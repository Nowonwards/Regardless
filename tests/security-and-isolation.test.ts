/** @jest-environment node */
import { NextRequest } from 'next/server';

const mockUserFindUnique = jest.fn();
const mockUserFindFirst = jest.fn();
const mockUserCreate = jest.fn();
const mockUserAiFindUnique = jest.fn();
const mockUserAiUpsert = jest.fn();
const mockUserAiUpdate = jest.fn();

jest.mock('@/lib/prisma', () => ({
  prisma: {
    $queryRaw: jest.fn().mockResolvedValue([]),
    $executeRaw: jest.fn().mockResolvedValue(1),
    user: {
      findUnique: (...args: unknown[]) => mockUserFindUnique(...args),
      findFirst: (...args: unknown[]) => mockUserFindFirst(...args),
      create: (...args: unknown[]) => mockUserCreate(...args),
    },
    userAiSetting: {
      findUnique: (...args: unknown[]) => mockUserAiFindUnique(...args),
      upsert: (...args: unknown[]) => mockUserAiUpsert(...args),
      update: (...args: unknown[]) => mockUserAiUpdate(...args),
    },
  },
}));

jest.mock('@/lib/jobs/scheduler', () => ({
  processScheduledPosts: jest.fn().mockResolvedValue({ processed: 0, succeeded: 0, failed: 0 }),
}));

import { ENCRYPTED_PREFIX, decryptSecret, encryptSecret } from '@/lib/crypto';
import { getResolvedAiCredentials, saveUserAiConfig } from '@/lib/ai-config';
import { parseHiggsfieldCredentials, verifyHiggsfieldCredentials } from '@/lib/video/higgsfield';
import { GET as cronGet } from '@/app/api/cron/publish/route';

describe('Security, Encryption, & Multi-Tenant Isolation', () => {
  const originalEnv = process.env;
  const originalFetch = global.fetch;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env = { ...originalEnv };
    process.env.APP_ENCRYPTION_KEY = 'test-master-encryption-key-for-unit-tests';
    mockUserFindUnique.mockResolvedValue(null);
    mockUserFindFirst.mockResolvedValue({ id: 'other-users-account-id' });
    mockUserCreate.mockImplementation(async ({ data }) => ({ id: data.id }));
    mockUserAiFindUnique.mockResolvedValue(null);
    mockUserAiUpsert.mockResolvedValue({});
  });

  afterEach(() => {
    process.env = originalEnv;
    global.fetch = originalFetch;
  });

  it('encrypts secrets with AES-256-GCM, rejects tampering, and preserves legacy plaintext reads', () => {
    const plain = 'AIzaSuperSecretTestKey_12345';
    const encrypted = encryptSecret(plain);

    expect(encrypted).not.toBeNull();
    expect(encrypted!.startsWith(ENCRYPTED_PREFIX)).toBe(true);
    expect(encrypted).not.toContain(plain);
    expect(decryptSecret(encrypted)).toBe(plain);

    // Double-encrypting is a no-op
    expect(encryptSecret(encrypted)).toBe(encrypted);

    // Legacy plaintext rows remain readable
    expect(decryptSecret('legacy-plaintext-key')).toBe('legacy-plaintext-key');

    // Tampered ciphertext returns null instead of leaking garbage
    const tampered = `${encrypted!.slice(0, -4)}XXXX`;
    expect(decryptSecret(tampered)).toBeNull();
  });

  it('never binds a missing user to another user row in ensureDbUserId', async () => {
    mockUserAiFindUnique.mockResolvedValueOnce({
      userId: 'new-user-999',
      geminiApiKey: encryptSecret('AIzaNewUserOwnKey'),
      geminiTextModel: 'gemini-3.5-flash-lite',
      geminiDraftModel: 'gemini-3.5-flash-lite',
      geminiImageModel: 'gemini-nano-banana-2.1',
      ollamaApiKey: null,
      ollamaBaseUrl: 'https://api.ollama.com',
      ollamaModel: 'gemma4:31b',
      higgsfieldKey: null,
      composioApiKey: null,
      reelProvider: 'local_motion',
      slideProvider: 'gemini',
      textProvider: 'gemini',
    });

    const resolved = await getResolvedAiCredentials('new-user-999');

    // Must create/lookup the exact authenticated userId instead of binding to 'other-users-account-id'
    expect(mockUserCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ id: 'new-user-999' }),
      })
    );
    expect(mockUserAiFindUnique).toHaveBeenCalledWith({
      where: { userId: 'new-user-999' },
    });
    expect(resolved.geminiApiKey).toBe('AIzaNewUserOwnKey');
  });

  it('encrypts provider keys before saving to UserAiSetting', async () => {
    await saveUserAiConfig('enc-user-1', {
      geminiApiKey: 'AIzaPlainSecret999',
      higgsfieldKey: 'hf_id:hf_secret',
    });

    expect(mockUserAiUpsert).toHaveBeenCalledTimes(1);
    const savedData = mockUserAiUpsert.mock.calls[0][0].update;
    expect(savedData.geminiApiKey.startsWith(ENCRYPTED_PREFIX)).toBe(true);
    expect(savedData.higgsfieldKey.startsWith(ENCRYPTED_PREFIX)).toBe(true);
    expect(decryptSecret(savedData.geminiApiKey)).toBe('AIzaPlainSecret999');
    expect(decryptSecret(savedData.higgsfieldKey)).toBe('hf_id:hf_secret');
  });

  it('validates Higgsfield credential format and probes API without mutating global state', async () => {
    expect(parseHiggsfieldCredentials('missing-colon')).toBeNull();
    expect(parseHiggsfieldCredentials(':onlysecret')).toBeNull();
    expect(parseHiggsfieldCredentials('onlyid:')).toBeNull();
    expect(parseHiggsfieldCredentials('id_123:sec_456')).toBe('id_123:sec_456');

    global.fetch = jest
      .fn()
      .mockResolvedValueOnce({ status: 401 })
      .mockResolvedValueOnce({ status: 404 }) as any;

    const bad = await verifyHiggsfieldCredentials('id_123:wrong_secret');
    expect(bad.valid).toBe(false);
    expect(bad.message).toContain('401');

    const ok = await verifyHiggsfieldCredentials('id_123:good_secret');
    expect(ok.valid).toBe(true);
  });

  it('fails closed on /api/cron/publish when CRON_SECRET is missing outside development', async () => {
    delete process.env.CRON_SECRET;
    (process.env as Record<string, string | undefined>).NODE_ENV = 'production';

    const unauthReq = new NextRequest('http://localhost:3000/api/cron/publish');
    const unauthRes = await cronGet(unauthReq);
    expect(unauthRes.status).toBe(401);

    process.env.CRON_SECRET = 'super-cron-token-123';
    const wrongReq = new NextRequest('http://localhost:3000/api/cron/publish', {
      headers: { authorization: 'Bearer wrong-token' },
    });
    const wrongRes = await cronGet(wrongReq);
    expect(wrongRes.status).toBe(401);

    const goodReq = new NextRequest('http://localhost:3000/api/cron/publish', {
      headers: { authorization: 'Bearer super-cron-token-123' },
    });
    const goodRes = await cronGet(goodReq);
    expect(goodRes.status).toBe(200);
  });
});
