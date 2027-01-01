import readline from 'readline';

const MCP_URL = process.env.REGARDLESS_MCP_URL || 'http://localhost:3000/api/mcp';
const MCP_TOKEN = process.env.REGARDLESS_MCP_TOKEN || '';

if (!MCP_TOKEN) {
  process.stderr.write(
    '[regardless-mcp] Missing REGARDLESS_MCP_TOKEN environment variable. Generate one in Settings > Advanced.\n'
  );
}

const rl = readline.createInterface({
  input: process.stdin,
  crlfDelay: Infinity,
});

async function forwardJsonRpcLine(line: string): Promise<void> {
  const trimmed = line.trim();
  if (!trimmed) return;

  let parsedId: string | number | null = null;
  try {
    const parsed = JSON.parse(trimmed) as { id?: string | number | null };
    parsedId = parsed?.id ?? null;
  } catch {
    process.stdout.write(
      `${JSON.stringify({
        jsonrpc: '2.0',
        id: null,
        error: { code: -32700, message: 'Parse error: invalid JSON on stdin' },
      })}\n`
    );
    return;
  }

  try {
    const res = await fetch(MCP_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(MCP_TOKEN ? { Authorization: `Bearer ${MCP_TOKEN}` } : {}),
      },
      body: trimmed,
    });

    if (res.status === 204) {
      return;
    }

    const text = await res.text();
    if (text.trim()) {
      process.stdout.write(`${text.trim()}\n`);
    }
  } catch (err) {
    process.stdout.write(
      `${JSON.stringify({
        jsonrpc: '2.0',
        id: parsedId,
        error: {
          code: -32000,
          message: err instanceof Error ? err.message : 'Failed to reach Regardless MCP endpoint',
        },
      })}\n`
    );
  }
}

rl.on('line', (line) => {
  void forwardJsonRpcLine(line);
});
