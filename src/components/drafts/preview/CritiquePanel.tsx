'use client';

import {
  ShieldCheck,
  AlertTriangle,
  ShieldAlert,
  ExternalLink,
  RefreshCw,
  Wand2,
  Loader2,
  CheckCircle2,
  HelpCircle,
  XCircle,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import type { ClaimStatus, CritiqueVerdict, PostCritique } from '@/types';

interface CritiquePanelProps {
  critique?: PostCritique | null;
  isChecking: boolean;
  isFixing: boolean;
  onRecheck: () => void;
  onAutoFix: () => void;
}

const VERDICT_META: Record<
  CritiqueVerdict,
  { label: string; className: string; icon: React.ReactNode }
> = {
  PASS: {
    label: 'Verified',
    className:
      'border-emerald-600/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
    icon: <ShieldCheck className="h-4 w-4 shrink-0" />,
  },
  NEEDS_REVISION: {
    label: 'Needs Review',
    className:
      'border-amber-600/40 bg-amber-500/10 text-amber-700 dark:text-amber-400',
    icon: <AlertTriangle className="h-4 w-4 shrink-0" />,
  },
  HIGH_RISK: {
    label: 'High Risk',
    className: 'border-destructive/50 bg-destructive/10 text-destructive',
    icon: <ShieldAlert className="h-4 w-4 shrink-0" />,
  },
};

const CLAIM_META: Record<
  ClaimStatus,
  { label: string; className: string; icon: React.ReactNode }
> = {
  VERIFIED: {
    label: 'Verified',
    className:
      'border-emerald-600/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
    icon: <CheckCircle2 className="h-3 w-3 shrink-0" />,
  },
  UNSUPPORTED: {
    label: 'Unsupported',
    className:
      'border-amber-600/40 bg-amber-500/10 text-amber-700 dark:text-amber-400',
    icon: <HelpCircle className="h-3 w-3 shrink-0" />,
  },
  CONTRADICTED: {
    label: 'Contradicted',
    className: 'border-destructive/50 bg-destructive/10 text-destructive',
    icon: <XCircle className="h-3 w-3 shrink-0" />,
  },
};

function ScoreMeter({ label, score }: { label: string; score: number }) {
  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const barColor =
    clamped >= 80
      ? 'bg-emerald-500'
      : clamped >= 65
        ? 'bg-amber-500'
        : 'bg-destructive';

  return (
    <div className="p-2.5 border border-border bg-card space-y-1.5">
      <div className="flex items-center justify-between text-[11px] font-mono">
        <span className="text-muted-foreground uppercase tracking-wider">{label}</span>
        <span className="font-bold text-foreground tabular-nums">{clamped}</span>
      </div>
      <div className="h-1.5 w-full bg-muted overflow-hidden">
        <div className={cn('h-full transition-all', barColor)} style={{ width: `${clamped}%` }} />
      </div>
    </div>
  );
}

export function CritiquePanel({
  critique,
  isChecking,
  isFixing,
  onRecheck,
  onAutoFix,
}: CritiquePanelProps) {
  const isBusy = isChecking || isFixing;

  if (!critique) {
    return (
      <div className="p-6 border-2 border-dashed border-border bg-surface/40 text-center space-y-3">
        <div className="mx-auto w-10 h-10 border-2 border-border bg-card flex items-center justify-center">
          <ShieldCheck className="h-5 w-5 text-muted-foreground" />
        </div>
        <div className="space-y-1">
          <h3 className="text-sm font-bold text-foreground">No fact-check run yet</h3>
          <p className="text-xs text-muted-foreground max-w-md mx-auto">
            Verify claims, statistics, prompt relevance, and platform fit against your saved Tavily sources and live web checks.
          </p>
        </div>
        <Button
          size="sm"
          onClick={onRecheck}
          disabled={isBusy}
          className="gap-1.5 rounded-none"
        >
          {isChecking ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Checking facts...
            </>
          ) : (
            <>
              <RefreshCw className="h-3.5 w-3.5" />
              Run Fact Check
            </>
          )}
        </Button>
      </div>
    );
  }

  const verdict = VERDICT_META[critique.verdict] || VERDICT_META.NEEDS_REVISION;
  const hasFlagged =
    critique.verdict !== 'PASS' ||
    critique.issues.some((i) => i.severity === 'high' || i.severity === 'medium') ||
    critique.claims.some((c) => c.status !== 'VERIFIED');

  return (
    <div className="space-y-4">
      {/* Header summary */}
      <div className="p-4 border-2 border-border bg-card space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center flex-wrap gap-2">
            <Badge
              variant="outline"
              className={cn(
                'rounded-none font-mono text-xs font-bold uppercase gap-1.5 px-2.5 py-1',
                verdict.className
              )}
            >
              {verdict.icon}
              <span>{verdict.label}</span>
            </Badge>
            <span className="font-mono text-lg font-black tabular-nums text-foreground">
              {critique.overallScore}
              <span className="text-xs text-muted-foreground font-normal">/100</span>
            </span>
            {critique.autoRevised && (
              <Badge
                variant="outline"
                className="rounded-none font-mono text-[10px] uppercase border-primary/40 bg-primary/10 text-primary"
              >
                Auto-revised once
              </Badge>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={onRecheck}
              disabled={isBusy}
              className="gap-1.5 text-xs rounded-none h-8"
            >
              {isChecking ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              Re-check Facts
            </Button>
            {hasFlagged && (
              <Button
                size="sm"
                onClick={onAutoFix}
                disabled={isBusy}
                className="gap-1.5 text-xs rounded-none h-8 bg-primary text-primary-foreground"
              >
                {isFixing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Wand2 className="h-3.5 w-3.5" />
                )}
                Auto-Fix Flagged Issues
              </Button>
            )}
          </div>
        </div>

        <p className="text-xs text-foreground/90 leading-relaxed">{critique.summary}</p>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <ScoreMeter label="Accuracy" score={critique.factualAccuracy} />
          <ScoreMeter label="Relevance" score={critique.promptRelevance} />
          <ScoreMeter label="Grounding" score={critique.sourceGrounding} />
          <ScoreMeter label="Platform Fit" score={critique.platformFit} />
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono text-muted-foreground">
          <span>Checked {new Date(critique.checkedAt).toLocaleString()}</span>
          {critique.extraVerificationQueries && critique.extraVerificationQueries.length > 0 && (
            <span>
              Extra checks: {critique.extraVerificationQueries.map((q) => `"${q}"`).join(', ')}
            </span>
          )}
        </div>
      </div>

      {/* Claims audit */}
      <div className="space-y-2">
        <h4 className="font-mono text-xs font-bold uppercase tracking-wider text-muted-foreground">
          Claim-by-Claim Verification ({critique.claims.length})
        </h4>
        {critique.claims.length === 0 ? (
          <p className="text-xs text-muted-foreground border border-border bg-surface/40 p-3">
            No specific factual claims were extracted for this draft.
          </p>
        ) : (
          <div className="space-y-2">
            {critique.claims.map((c, idx) => {
              const meta = CLAIM_META[c.status] || CLAIM_META.UNSUPPORTED;
              return (
                <div key={idx} className="p-3 border border-border bg-card space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Badge
                        variant="outline"
                        className={cn(
                          'rounded-none font-mono text-[10px] font-bold uppercase gap-1',
                          meta.className
                        )}
                      >
                        {meta.icon}
                        <span>{meta.label}</span>
                      </Badge>
                      <span className="font-mono text-[10px] text-muted-foreground uppercase">
                        {c.location}
                      </span>
                    </div>
                    {c.sourceUrl && (
                      <a
                        href={c.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-mono text-primary hover:underline"
                      >
                        Source
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                  <p className="text-xs font-medium text-foreground">{c.claim}</p>
                  {c.note && <p className="text-[11px] text-muted-foreground">{c.note}</p>}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Flagged issues */}
      {critique.issues.length > 0 && (
        <div className="space-y-2">
          <h4 className="font-mono text-xs font-bold uppercase tracking-wider text-muted-foreground">
            Flagged Issues &amp; Suggested Fixes ({critique.issues.length})
          </h4>
          <div className="space-y-2">
            {critique.issues.map((issue, idx) => (
              <div key={idx} className="p-3 border border-border bg-card space-y-1">
                <div className="flex items-center gap-2 text-[10px] font-mono uppercase">
                  <Badge
                    variant="outline"
                    className={cn(
                      'rounded-none',
                      issue.severity === 'high'
                        ? 'border-destructive text-destructive'
                        : issue.severity === 'medium'
                          ? 'border-amber-600/50 text-amber-700 dark:text-amber-400'
                          : 'border-border text-muted-foreground'
                    )}
                  >
                    {issue.severity}
                  </Badge>
                  <span className="text-muted-foreground">{issue.category.replace('_', ' ')}</span>
                  <span className="text-muted-foreground">· {issue.location}</span>
                </div>
                <p className="text-xs font-medium text-foreground">{issue.message}</p>
                {issue.suggestion && (
                  <p className="text-[11px] text-muted-foreground">
                    <span className="font-mono font-bold text-foreground">Fix:</span> {issue.suggestion}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Grounding sources */}
      <div className="space-y-2">
        <h4 className="font-mono text-xs font-bold uppercase tracking-wider text-muted-foreground">
          Verified Sources ({critique.verifiedSources.length})
        </h4>
        {critique.verifiedSources.length === 0 ? (
          <p className="text-xs text-muted-foreground border border-border bg-surface/40 p-3">
            No external web sources are attached to this post. Run &quot;Re-check Facts&quot; with Tavily configured to corroborate claims.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {critique.verifiedSources.map((src, idx) => {
              let hostname = '';
              try {
                hostname = new URL(src.url).hostname.replace('www.', '');
              } catch {
                hostname = 'Source';
              }
              return (
                <a
                  key={idx}
                  href={src.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-2.5 border border-border bg-card hover:border-primary flex items-start justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-foreground truncate">{src.title || hostname}</p>
                    <p className="font-mono text-[10px] text-muted-foreground truncate">
                      {hostname}
                      {src.publishedDate ? ` · ${src.publishedDate}` : ''}
                    </p>
                  </div>
                  <ExternalLink className="h-3.5 w-3.5 shrink-0 text-muted-foreground mt-0.5" />
                </a>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
