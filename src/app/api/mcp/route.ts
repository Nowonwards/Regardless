import { NextRequest, NextResponse } from 'next/server';
import { authenticateMcpRequest } from '@/lib/mcp-auth';
import {
  handleMcpJsonRpc,
  MCP_PROTOCOL_VERSION,
  MCP_TOOLS,
  type McpJsonRpcRequest,
} from '@/lib/mcp/server';

export const dynamic = 'force-dynamic';

/**
 * GET /api/mcp
 * Public discovery summary for the Regardless MCP endpoint.
 */
export async function GET() {
  return NextResponse.json({
    name: 'regardless-mcp',
    version: '1.0.0',
    protocolVersion: MCP_PROTOCOL_VERSION,
    auth: 'Authorization: Bearer <REGARDLESS_MCP_TOKEN>',
    tools: MCP_TOOLS.map((t) => ({ name: t.name, description: t.description })),
  });
}

/**
 * POST /api/mcp
 * Authenticated MCP JSON-RPC 2.0 endpoint.
 */
export async function POST(request: NextRequest) {
  const user = await authenticateMcpRequest(request);
  if (!user?.id) {
    return NextResponse.json(
      {
        jsonrpc: '2.0',
        id: null,
        error: {
          code: -32001,
          message:
            'Unauthorized. Provide Authorization: Bearer <REGARDLESS_MCP_TOKEN> generated in Settings > Advanced.',
        },
      },
      { status: 401 }
    );
  }

  let body: McpJsonRpcRequest | McpJsonRpcRequest[];
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      {
        jsonrpc: '2.0',
        id: null,
        error: { code: -32700, message: 'Parse error: invalid JSON' },
      },
      { status: 400 }
    );
  }

  if (Array.isArray(body)) {
    const responses = [];
    for (const item of body) {
      const res = await handleMcpJsonRpc(item, user);
      if (res) responses.push(res);
    }
    return NextResponse.json(responses);
  }

  const response = await handleMcpJsonRpc(body, user);
  if (!response) {
    return new NextResponse(null, { status: 204 });
  }
  return NextResponse.json(response);
}
