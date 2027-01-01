'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowRight, Check } from 'lucide-react';

export type BeatKey = 'ai-tooling' | 'cloud-infra' | 'product-design';

export interface IdeationIdea {
  id: string;
  order: string;
  title: string;
  angle: string;
  platforms: string[];
  defaultChecked: boolean;
}

export interface IdeationBeat {
  id: BeatKey;
  label: string;
  prompt: string;
  reply: string;
  ideas: IdeationIdea[];
}

export const IDEATION_BEATS: IdeationBeat[] = [
  {
    id: 'ai-tooling',
    label: 'AI Tooling',
    prompt: 'Give me 3 angles on AI tooling for Instagram and LinkedIn.',
    reply: 'Pulled 3 fresh angles from this week. Check the ones you want drafted.',
    ideas: [
      {
        id: 'ai-1',
        order: '01',
        title: 'Why small models are winning on-device',
        angle: 'Edge inference latency dropped 60% in recent 3B quantization benchmarks.',
        platforms: ['Instagram', 'LinkedIn'],
        defaultChecked: true,
      },
      {
        id: 'ai-2',
        order: '02',
        title: 'The hidden compute cost of agents in production',
        angle: 'Multi-turn tool loops quietly push enterprise token budgets past forecast.',
        platforms: ['LinkedIn'],
        defaultChecked: true,
      },
      {
        id: 'ai-3',
        order: '03',
        title: 'Why developer tool interfaces are returning to text',
        angle: 'Canvas fatigue is driving engineering teams back to keyboard-first workflows.',
        platforms: ['Instagram', 'Pinterest'],
        defaultChecked: false,
      },
    ],
  },
  {
    id: 'cloud-infra',
    label: 'Cloud & Infra',
    prompt: 'Find 3 sharp infrastructure stories worth breaking down this week.',
    reply: 'Here are 3 infra angles trending across release notes and benchmarks.',
    ideas: [
      {
        id: 'infra-1',
        order: '01',
        title: 'Why teams are moving read-heavy APIs back to SQLite',
        angle: 'Embedded replicas trim cross-AZ round trips on hot paths under 10ms.',
        platforms: ['LinkedIn', 'Instagram'],
        defaultChecked: true,
      },
      {
        id: 'infra-2',
        order: '02',
        title: 'Zero-downtime queue migrations without double writes',
        angle: 'Dual-consumer cutovers beat big-bang swaps for critical billing pipelines.',
        platforms: ['LinkedIn'],
        defaultChecked: false,
      },
      {
        id: 'infra-3',
        order: '03',
        title: 'Observability bills grow faster than compute bills',
        angle: 'High-cardinality labels now dominate SaaS monitoring renewals.',
        platforms: ['Instagram', 'Pinterest'],
        defaultChecked: true,
      },
    ],
  },
  {
    id: 'product-design',
    label: 'Product Design',
    prompt: 'Suggest 3 product design carousels for founders and builders.',
    reply: 'Found 3 design-engineering debates driving strong saves this week.',
    ideas: [
      {
        id: 'design-1',
        order: '01',
        title: 'Dense dashboards beat airy cards for daily operators',
        angle: 'Power users optimize for scan speed and keyboard reach over whitespace.',
        platforms: ['Instagram', 'Pinterest'],
        defaultChecked: true,
      },
      {
        id: 'design-2',
        order: '02',
        title: 'Empty states are your highest-leverage onboarding screen',
        angle: 'Replacing blank tables with one clear action cuts first-session dropoff.',
        platforms: ['LinkedIn'],
        defaultChecked: false,
      },
      {
        id: 'design-3',
        order: '03',
        title: 'Why explicit state labels outperform subtle color dots',
        angle: 'Readable status copy improves accessibility and speeds triage under pressure.',
        platforms: ['Instagram', 'LinkedIn'],
        defaultChecked: true,
      },
    ],
  },
];

interface IdeaRowProps {
  idea: IdeationIdea;
  checked: boolean;
  onToggle: (id: string) => void;
}

/**
 * Selectable angle card rendered inside the ideation chat transcript.
 */
function IdeaRow({ idea, checked, onToggle }: IdeaRowProps) {
  return (
    <button
      type="button"
      onClick={() => onToggle(idea.id)}
      aria-pressed={checked}
      className={`flex w-full items-start gap-3 border-2 border-border p-3 text-left transition-all sm:p-3.5 ${
        checked
          ? 'bg-card shadow-hard-sm'
          : 'bg-background/80 opacity-85 hover:bg-card hover:opacity-100'
      }`}
    >
      <span
        className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center border-2 border-border ${
          checked ? 'bg-primary text-primary-foreground' : 'bg-background'
        }`}
        aria-hidden="true"
      >
        {checked && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
      </span>
      <div className="min-w-0 flex-1">
        <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono text-[10px] font-bold uppercase tracking-[0.05em] text-muted-foreground">
            Angle {idea.order}
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {idea.platforms.map((platform) => (
              <span
                key={platform}
                className="border border-border bg-muted px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-foreground"
              >
                {platform}
              </span>
            ))}
          </div>
        </div>
        <p className="font-sans text-xs font-black leading-snug text-foreground sm:text-sm">
          {idea.title}
        </p>
        <p className="mt-1 font-sans text-xs leading-snug text-muted-foreground">
          {idea.angle}
        </p>
      </div>
    </button>
  );
}

/**
 * Displays the simulated user prompt, assistant reply, and interactive idea cards.
 */
function ChatTranscript({
  beat,
  selectedIds,
  onToggleIdea,
}: {
  beat: IdeationBeat;
  selectedIds: string[];
  onToggleIdea: (id: string) => void;
}) {
  return (
    <div className="space-y-3.5 bg-background p-4 sm:p-5">
      <div className="flex justify-end">
        <p className="max-w-[88%] border-2 border-border bg-foreground px-3.5 py-2.5 font-sans text-xs leading-relaxed text-background shadow-hard-sm sm:text-sm">
          {beat.prompt}
        </p>
      </div>
      <div className="flex justify-start">
        <p className="max-w-[92%] border-2 border-border bg-card px-3.5 py-2.5 font-sans text-xs leading-relaxed text-foreground shadow-hard-sm sm:text-sm">
          {beat.reply}
        </p>
      </div>
      <div className="space-y-2.5 pt-1" role="group" aria-label="Suggested post angles">
        {beat.ideas.map((idea) => (
          <IdeaRow
            key={idea.id}
            idea={idea}
            checked={selectedIds.includes(idea.id)}
            onToggle={onToggleIdea}
          />
        ))}
      </div>
    </div>
  );
}

/**
 * Action footer reporting selected angle count or an empty-selection prompt.
 */
function SelectionFooter({
  selectedCount,
  loginHref,
}: {
  selectedCount: number;
  loginHref: string;
}) {
  return (
    <div className="flex flex-col items-start justify-between gap-3 border-t-2 border-border bg-card px-4 py-3 sm:flex-row sm:items-center sm:px-5">
      {selectedCount > 0 ? (
        <>
          <span className="font-mono text-xs font-bold uppercase tracking-[0.04em] text-foreground">
            {selectedCount} {selectedCount === 1 ? 'angle' : 'angles'} selected
          </span>
          <Link
            href={loginHref}
            className="inline-flex items-center gap-2 whitespace-nowrap border-2 border-border bg-primary px-4 py-1.5 font-mono text-xs font-bold uppercase tracking-[0.04em] text-primary-foreground shadow-hard-sm transition-all hover:translate-x-[1px] hover:translate-y-[1px] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none"
          >
            <span>Draft selected</span>
            <ArrowRight className="h-3.5 w-3.5" strokeWidth={2.5} aria-hidden="true" />
          </Link>
        </>
      ) : (
        <span className="font-mono text-xs font-bold text-muted-foreground">
          Select at least one angle above to generate drafts.
        </span>
      )}
    </div>
  );
}

interface ChatMockProps {
  beat?: IdeationBeat;
  selectedIds: string[];
  onToggleIdea: (id: string) => void;
  loginHref?: string;
}

/**
 * Interactive ideation chat preview supporting live angle toggling and empty selection state.
 */
export function ChatMock({
  beat = IDEATION_BEATS[0],
  selectedIds,
  onToggleIdea,
  loginHref = '/sign-in',
}: ChatMockProps) {
  const selectedCount = beat.ideas.filter((idea) => selectedIds.includes(idea.id)).length;

  return (
    <div className="w-full border-2 border-border bg-card shadow-hard-8">
      <div className="flex h-11 items-center justify-between border-b-2 border-border bg-foreground px-4 text-background">
        <span className="font-mono text-[11px] font-bold uppercase tracking-[0.06em]">
          Ideation Studio
        </span>
        <span className="font-mono text-[10px] font-bold uppercase tracking-[0.05em] opacity-80">
          {beat.label}
        </span>
      </div>
      <ChatTranscript beat={beat} selectedIds={selectedIds} onToggleIdea={onToggleIdea} />
      <SelectionFooter selectedCount={selectedCount} loginHref={loginHref} />
    </div>
  );
}
