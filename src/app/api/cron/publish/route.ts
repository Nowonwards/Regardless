import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { processScheduledPosts } from '@/lib/jobs/scheduler';

function secretsEqual(provided: string, expected: string): boolean {
  const providedBuf = Buffer.from(provided, 'utf8');
  const expectedBuf = Buffer.from(expected, 'utf8');
  if (providedBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(providedBuf, expectedBuf);
}

function isAuthorized(request: NextRequest): boolean {
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (!cronSecret) {
    // Fail closed outside local development
    return process.env.NODE_ENV === 'development';
  }

  const authHeader = request.headers.get('authorization');
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (secretsEqual(token, cronSecret)) {
      return true;
    }
  }

  const urlSecret =
    request.nextUrl.searchParams.get('secret') || request.nextUrl.searchParams.get('key');
  if (urlSecret && secretsEqual(urlSecret, cronSecret)) {
    return true;
  }

  return false;
}

export async function GET(request: NextRequest) {
  try {
    if (!isAuthorized(request)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const result = await processScheduledPosts();
    return NextResponse.json({ success: true, ...result, timestamp: new Date().toISOString() });
  } catch (error) {
    console.error('Scheduler cron GET error:', error);
    return NextResponse.json({ error: 'Scheduler job failed' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    if (!isAuthorized(request)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const result = await processScheduledPosts();
    return NextResponse.json({ success: true, ...result, timestamp: new Date().toISOString() });
  } catch (error) {
    console.error('Scheduler cron POST error:', error);
    return NextResponse.json({ error: 'Scheduler job failed' }, { status: 500 });
  }
}
