import crypto from 'crypto';

export const ENCRYPTED_PREFIX = 'enc:v1:';
const IV_LENGTH_BYTES = 12;
const ALGORITHM = 'aes-256-gcm';

let hasWarnedMissingKey = false;

function getMasterKeyMaterial(): string | null {
  const appKey = process.env.APP_ENCRYPTION_KEY?.trim();
  if (appKey && !appKey.startsWith('your-secret-key')) {
    return appKey;
  }

  const nextAuthSecret = process.env.NEXTAUTH_SECRET?.trim();
  if (nextAuthSecret && !nextAuthSecret.startsWith('your-secret-key')) {
    return nextAuthSecret;
  }

  return null;
}

function deriveKey(material: string): Buffer {
  return crypto.createHash('sha256').update(material).digest();
}

/**
 * Encrypts a sensitive credential or OAuth token using AES-256-GCM envelope format.
 * Preserves already-encrypted values and falls back to plaintext only when no master
 * secret is configured in the runtime environment.
 */
export function encryptSecret(value: string | null | undefined): string | null {
  if (!value) return null;
  if (value.startsWith(ENCRYPTED_PREFIX)) return value;

  const material = getMasterKeyMaterial();
  if (!material) {
    if (process.env.NODE_ENV === 'production' && !hasWarnedMissingKey) {
      hasWarnedMissingKey = true;
      console.warn(
        '[crypto] APP_ENCRYPTION_KEY / NEXTAUTH_SECRET not configured; secrets are not encrypted at rest.'
      );
    }
    return value;
  }

  const key = deriveKey(material);
  const iv = crypto.randomBytes(IV_LENGTH_BYTES);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return `${ENCRYPTED_PREFIX}${iv.toString('base64')}:${authTag.toString('base64')}:${encrypted.toString('base64')}`;
}

/**
 * Decrypts an AES-256-GCM envelope string created by `encryptSecret`.
 * Transparently returns legacy plaintext values so existing DB rows and tests keep working.
 */
export function decryptSecret(value: string | null | undefined): string | null {
  if (!value) return null;
  if (!value.startsWith(ENCRYPTED_PREFIX)) return value;

  const material = getMasterKeyMaterial();
  if (!material) {
    console.warn(
      '[crypto] Encrypted secret encountered but APP_ENCRYPTION_KEY / NEXTAUTH_SECRET is missing.'
    );
    return null;
  }

  const body = value.slice(ENCRYPTED_PREFIX.length);
  const parts = body.split(':');
  if (parts.length !== 3) {
    console.warn('[crypto] Malformed encrypted secret envelope.');
    return null;
  }

  try {
    const key = deriveKey(material);
    const iv = Buffer.from(parts[0], 'base64');
    const authTag = Buffer.from(parts[1], 'base64');
    const ciphertext = Buffer.from(parts[2], 'base64');

    const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return decrypted.toString('utf8');
  } catch {
    console.warn('[crypto] Failed to decrypt secret envelope (key mismatch or tampered ciphertext).');
    return null;
  }
}
