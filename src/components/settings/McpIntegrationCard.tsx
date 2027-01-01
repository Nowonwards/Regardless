'use client';

import { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Copy, Check, KeyRound, Download, Loader2, Terminal } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';

const CSV_TEMPLATE = `product_name,affiliate_url,image_url,board_name,board_id,niche,notes,scheduled_at
"Minimalist Aluminum Laptop Stand",https://example.com/laptop-stand?ref=your-id,https://images.example.com/stand-2x3.jpg,"Desk Setup Finds",,"desk setup, ergonomics, wfh","Raises screen to eye level and clears desk space for a cleaner setup.",
"Mechanical Low-Profile Keyboard",https://example.com/keyboard?ref=your-id,https://images.example.com/keyboard-2x3.jpg,"Tech Gear Picks",,"coding gear, keyboard, productivity","Wireless Bluetooth switching across 3 devices with crisp tactile switches.",
`;

interface McpToolSummary {
  name: string;
  description: string;
}

export function McpIntegrationCard() {
  const { toast } = useToast();
  const [endpointUrl, setEndpointUrl] = useState('');
  const [tools, setTools] = useState<McpToolSummary[]>([]);
  const [generatedToken, setGeneratedToken] = useState<string | null>(null);
  const [configSnippet, setConfigSnippet] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/settings/mcp')
      .then((res) => res.json())
      .then((data) => {
        if (!active) return;
        if (data.endpointUrl) setEndpointUrl(data.endpointUrl);
        if (Array.isArray(data.tools)) setTools(data.tools);
      })
      .catch(() => null);
    return () => {
      active = false;
    };
  }, []);

  const handleCopy = (value: string, field: string) => {
    navigator.clipboard.writeText(value);
    setCopiedField(field);
    setTimeout(() => setCopiedField(null), 1800);
  };

  const handleGenerateToken = async () => {
    setIsGenerating(true);
    try {
      const res = await fetch('/api/settings/mcp', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to generate MCP token');
      }
      setGeneratedToken(data.token);
      setConfigSnippet(data.configSnippet);
      setEndpointUrl(data.endpointUrl);
      toast({
        title: 'MCP token generated',
        description: 'Copy it now into your MCP client configuration.',
      });
    } catch (err) {
      toast({
        title: 'Token error',
        description: err instanceof Error ? err.message : 'Could not generate token',
        variant: 'destructive',
      });
    } finally {
      setIsGenerating(false);
    }
  };

  const handleDownloadCsvTemplate = () => {
    const blob = new Blob([CSV_TEMPLATE], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'pinterest-affiliate-sheet-template.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Terminal className="h-5 w-5" />
              Regardless MCP Server
            </CardTitle>
            <CardDescription>
              Connect AI agents (Antigravity, Claude, automations) to create posts across Instagram, LinkedIn, and Pinterest, inspect all posts, pull view &amp; engagement analytics, and batch-import affiliate sheets.
            </CardDescription>
          </div>
          <Badge variant="outline" className="font-mono text-[10px] uppercase rounded-none">
            {tools.length || 15} tools
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 p-3 border border-border bg-surface/50">
          <div className="min-w-0">
            <p className="text-[10px] font-mono uppercase text-muted-foreground">MCP Endpoint URL</p>
            <p className="font-mono text-xs text-foreground truncate">
              {endpointUrl || '/api/mcp'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleDownloadCsvTemplate}
              className="gap-1.5 text-xs rounded-none"
            >
              <Download className="h-3.5 w-3.5" />
              Affiliate CSV Template
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handleGenerateToken}
              disabled={isGenerating}
              className="gap-1.5 text-xs rounded-none"
            >
              {isGenerating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <KeyRound className="h-3.5 w-3.5" />
              )}
              {generatedToken ? 'Regenerate Token' : 'Generate MCP Token'}
            </Button>
          </div>
        </div>

        {generatedToken && (
          <div className="space-y-3 p-3.5 border-2 border-border bg-card">
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] font-bold uppercase text-muted-foreground">
                  Personal MCP Token (keep private)
                </span>
                <button
                  type="button"
                  onClick={() => handleCopy(generatedToken, 'token')}
                  className="inline-flex items-center gap-1 font-mono text-[11px] font-bold text-primary hover:underline"
                >
                  {copiedField === 'token' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                  {copiedField === 'token' ? 'Copied' : 'Copy token'}
                </button>
              </div>
              <code className="block p-2 bg-surface border border-border font-mono text-[11px] break-all">
                {generatedToken}
              </code>
            </div>

            {configSnippet && (
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] font-bold uppercase text-muted-foreground">
                    MCP Client Config (stdio bridge)
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopy(configSnippet, 'config')}
                    className="inline-flex items-center gap-1 font-mono text-[11px] font-bold text-primary hover:underline"
                  >
                    {copiedField === 'config' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                    {copiedField === 'config' ? 'Copied' : 'Copy JSON'}
                  </button>
                </div>
                <pre className="p-2.5 bg-surface border border-border font-mono text-[11px] overflow-x-auto">
                  {configSnippet}
                </pre>
              </div>
            )}
          </div>
        )}

        {tools.length > 0 && (
          <div className="space-y-2">
            <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              Available MCP Tools
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {tools.map((tool) => (
                <div key={tool.name} className="p-2.5 border border-border bg-surface/40 space-y-0.5">
                  <code className="font-mono text-[11px] font-bold text-foreground">{tool.name}</code>
                  <p className="text-[11px] text-muted-foreground leading-snug line-clamp-2">
                    {tool.description}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
