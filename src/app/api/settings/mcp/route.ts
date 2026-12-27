import { NextRequest, NextResponse } from 'next/server';
import { getAuthUser } from '@/lib/auth';
import { createMcpToken } from '@/lib/mcp-auth';
import { MCP_TOOLS } from '@/lib/mcp/server';
import { getAppUrl } from '@/lib/url';

export const dynamic = 'force-dynamic';

/**
 * GET /api/settings/mcp
 * Returns the MCP endpoint URL, tool catalog, and setup snippet metadata.
 */
export async function GET(request: NextRequest) {
  const user = await getAuthUser();
  if (!user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const endpointUrl = `${getAppUrl(request)}/api/mcp`;
  return NextResponse.json({
    endpointUrl,
    tools: MCP_TOOLS.map((t) => ({ name: t.name, description: t.description })),
  });
}

/**
 * POST /api/settings/mcp
 * Generates a fresh Personal MCP API Token scoped to the signed-in user.
 */
export async function POST(request: NextRequest) {
  try {
    const user = await getAuthUser();
    if (!user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const token = createMcpToken(user.id);
    const endpointUrl = `${getAppUrl(request)}/api/mcp`;

    return NextResponse.json({
      token,
      endpointUrl,
      configSnippet: JSON.stringify(
        {
          mcpServers: {
            regardless: {
              command: 'npx',
              args: ['tsx', 'scripts/mcp-server.ts'],
              env: {
                REGARDLESS_MCP_URL: endpointUrl,
                REGARDLESS_MCP_TOKEN: token,
              },
            },
          },
        },
        null,
        2
      ),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to generate MCP token' },
      { status: 500 }
    );
  }
}
