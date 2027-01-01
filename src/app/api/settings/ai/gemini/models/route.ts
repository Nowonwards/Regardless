import { NextRequest, NextResponse } from 'next/server';
import { getAuthUser } from '@/lib/auth';
import { getResolvedAiCredentials } from '@/lib/ai-config';
import { listGeminiModels } from '@/lib/gemini';

export const dynamic = 'force-dynamic';

/**
 * GET /api/settings/ai/gemini/models
 * Dynamically lists official Gemini models for the user's saved Gemini API key.
 */
export async function GET(request: NextRequest) {
  try {
    const user = await getAuthUser();
    if (!user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const saved = await getResolvedAiCredentials(user.id);
    if (!saved.geminiApiKey) {
      return NextResponse.json(
        {
          success: false,
          error: 'Google Gemini API key is not configured yet.',
        },
        { status: 400 }
      );
    }

    const { searchParams } = new URL(request.url);
    const forceRefresh = searchParams.get('refresh') === '1';

    const catalog = await listGeminiModels(saved.geminiApiKey, { forceRefresh });
    return NextResponse.json({
      success: true,
      ...catalog,
    });
  } catch (error: any) {
    const msg = error?.message || 'Failed to fetch Gemini models';
    const isAuthErr = msg.toLowerCase().includes('invalid') || msg.toLowerCase().includes('401');
    return NextResponse.json(
      { success: false, error: msg },
      { status: isAuthErr ? 401 : 502 }
    );
  }
}

/**
 * POST /api/settings/ai/gemini/models
 * Dynamically fetches official Gemini models using a supplied or saved API key.
 */
export async function POST(request: NextRequest) {
  try {
    const user = await getAuthUser();
    if (!user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const rawKey = typeof body?.apiKey === 'string' ? body.apiKey.trim() : '';
    const forceRefresh = Boolean(body?.refresh);

    const saved = await getResolvedAiCredentials(user.id);
    const activeKey =
      rawKey && !rawKey.includes('••••') ? rawKey : saved.geminiApiKey;

    if (!activeKey) {
      return NextResponse.json(
        {
          success: false,
          error: 'Provide or save a Google Gemini API key first.',
        },
        { status: 400 }
      );
    }

    const catalog = await listGeminiModels(activeKey, { forceRefresh });
    return NextResponse.json({
      success: true,
      ...catalog,
    });
  } catch (error: any) {
    const msg = error?.message || 'Failed to fetch Gemini models';
    const isAuthErr = msg.toLowerCase().includes('invalid') || msg.toLowerCase().includes('401');
    return NextResponse.json(
      { success: false, error: msg },
      { status: isAuthErr ? 401 : 502 }
    );
  }
}
