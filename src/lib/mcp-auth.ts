import crypto from 'crypto';
import { prisma } from '@/lib/prisma';
import { getAuthUser, type AuthUser } from '@/lib/auth';

const TOKEN_PREFIX = 'rg_mcp_';

function getSigningSecret(): string {
  const secret =
    process.env.MCP_TOKEN_SECRET?.trim() ||
    process.env.NEXTAUTH_SECRET?.trim() ||
    process.env.CLERK_SECRET_KEY?.trim() ||
    process.env.DATABASE_URL?.trim();

  if (!secret) {
    throw new Error('No server secret configured for MCP token signing.');
  }
  return `regardless-mcp-v1:${secret}`;
}

function signPayload(payloadB64: string): string {
  return crypto
    .createHmac('sha256', getSigningSecret())
    .update(payloadB64)
    .digest('base64url');
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Generates a stateless HMAC-SHA256 Personal MCP API token scoped to a user ID.
 */
export function createMcpToken(userId: string): string {
  const cleanUserId = String(userId || '').trim();
  if (!cleanUserId) {
    throw new Error('userId is required to create an MCP token.');
  }

  const payload = JSON.stringify({
    uid: cleanUserId,
    iat: Date.now(),
    nonce: crypto.randomBytes(8).toString('hex'),
  });
  const payloadB64 = Buffer.from(payload, 'utf8').toString('base64url');
  const sig = signPayload(payloadB64);
  return `${TOKEN_PREFIX}${payloadB64}.${sig}`;
}

/**
 * Verifies an MCP Bearer token signature and confirms the referenced user exists in Postgres.
 */
export async function verifyMcpToken(token: string): Promise<AuthUser | null> {
  if (!token || !token.startsWith(TOKEN_PREFIX)) return null;
  const body = token.slice(TOKEN_PREFIX.length);
  const dotIdx = body.lastIndexOf('.');
  if (dotIdx <= 0) return null;

  const payloadB64 = body.slice(0, dotIdx);
  const providedSig = body.slice(dotIdx + 1);
  if (!payloadB64 || !providedSig) return null;

  let expectedSig: string;
  try {
    expectedSig = signPayload(payloadB64);
  } catch {
    return null;
  }

  if (!safeEqual(providedSig, expectedSig)) {
    return null;
  }

  try {
    const decoded = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      uid?: string;
    };
    if (!decoded?.uid || typeof decoded.uid !== 'string') return null;

    const user = await prisma.user.findUnique({
      where: { id: decoded.uid },
      select: { id: true, email: true, name: true, image: true },
    });
    if (!user) return null;

    return {
      id: user.id,
      email: user.email,
      name: user.name,
      image: user.image,
    };
  } catch {
    return null;
  }
}

/**
 * Authenticates an incoming MCP HTTP request via `Authorization: Bearer rg_mcp_...`
 * or falls back to the signed-in browser session cookie.
 */
export async function authenticateMcpRequest(request: Request): Promise<AuthUser | null> {
  const authHeader = request.headers.get('authorization') || '';
  if (authHeader.toLowerCase().startsWith('bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) {
      return verifyMcpToken(token);
    }
  }

  const headerToken = request.headers.get('x-regardless-mcp-token')?.trim();
  if (headerToken) {
    return verifyMcpToken(headerToken);
  }

  return getAuthUser();
}
