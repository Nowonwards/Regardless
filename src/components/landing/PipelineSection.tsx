'use client';

import React, { useState } from 'react';
import { ArrowRight, CheckCircle2 } from 'lucide-react';

interface PipelineStage {
  id: string;
  order: string;
  label: string;
  actor: string;
  route: string;
  summary: string;
  activeClass: string;
}

const PIPELINE_STAGES: PipelineStage[] = [
  {
    id: 'ideas',
    order: '01',
    label: 'Ideas',
    actor: 'AI Discovery',
    route: '/ideas',
    summary: 'Tavily searches live tech news and returns structured topic angles with source context.',
    activeClass: 'bg-card text-foreground',
  },
  {
    id: 'selected',
    order: '02',
    label: 'Selected',
    actor: 'Human Gate',
    route: '/ideas',
    summary: 'Only the angles you explicitly check advance into the slide and copy drafting queue.',
    activeClass: 'bg-muted text-foreground',
  },
  {
    id: 'drafted',
    order: '03',
    label: 'Drafted',
    actor: 'Satori Engine',
    route: '/drafts',
    summary: 'Captions, hooks, and native-resolution slide decks compile automatically per platform.',
    activeClass: 'bg-card text-foreground',
  },
  {
    id: 'revision',
    order: '04',
    label: 'In revision',
    actor: 'Human + AI',
    route: '/drafts',
    summary: 'Request natural-language copy tweaks, switch Brand DNA, or reorder slides manually.',
    activeClass: 'bg-highlight text-[#0B0B0C]',
  },
  {
    id: 'approved',
    order: '05',
    label: 'Approved',
    actor: 'Human Gate',
    route: '/drafts',
    summary: 'Signed-off drafts unlock scheduling and direct publishing across connected accounts.',
    activeClass: 'bg-accent text-white',
  },
  {
    id: 'scheduled',
    order: '06',
    label: 'Scheduled',
    actor: 'Cron Publisher',
    route: '/calendar',
    summary: 'Queued on the editorial calendar with drag-and-drop rescheduling and retry tracking.',
    activeClass: 'bg-primary text-[#0B0B0C]',
  },
  {
    id: 'posted',
    order: '07',
    label: 'Posted',
    actor: 'Live Sync',
    route: '/history',
    summary: 'Published posts archive permanently with impressions, clicks, and save metrics synced back.',
    activeClass: 'bg-foreground text-background',
  },
];

/**
 * Interactive stage tile in the deterministic 7-step publishing track.
 */
function StageCardButton({
  stage,
  isSelected,
  onSelect,
}: {
  stage: PipelineStage;
  isSelected: boolean;
  onSelect: (id: string) => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={isSelected}
      onClick={() => onSelect(stage.id)}
      className={`flex min-h-[124px] flex-col justify-between border-2 border-border p-4 text-left transition-all ${
        isSelected
          ? `${stage.activeClass} -translate-y-1 shadow-hard-6`
          : 'bg-card text-foreground hover:-translate-y-0.5 hover:shadow-hard'
      }`}
    >
      <div className="flex w-full items-center justify-between border-b border-current/25 pb-2">
        <span className="font-mono text-xs font-bold">{stage.order}</span>
        <CheckCircle2
          className={`h-3.5 w-3.5 ${isSelected ? 'opacity-100' : 'opacity-40'}`}
          strokeWidth={2.25}
          aria-hidden="true"
        />
      </div>
      <span className="py-2 font-sans text-sm font-black leading-tight md:text-base">
        {stage.label}
      </span>
      <span className="font-mono text-[10px] font-bold uppercase tracking-[0.04em] opacity-80">
        {stage.actor}
      </span>
    </button>
  );
}

/**
 * Live readout displaying the active stage owner, summary, and corresponding studio route.
 */
function StageInspectorBar({ stage }: { stage: PipelineStage }) {
  return (
    <div
      aria-live="polite"
      className="mt-6 flex flex-col justify-between gap-4 border-2 border-border bg-card p-5 shadow-hard-6 md:flex-row md:items-center md:p-6"
    >
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="border-2 border-border bg-background px-2.5 py-0.5 font-mono text-[11px] font-bold uppercase tracking-[0.04em] text-foreground">
            {stage.order} {stage.label}
          </span>
          <span className="font-mono text-[11px] font-bold uppercase tracking-[0.04em] text-muted-foreground">
            Owner: {stage.actor}
          </span>
        </div>
        <p className="font-sans text-sm leading-relaxed text-foreground md:text-base">
          {stage.summary}
        </p>
      </div>
      <div className="inline-flex shrink-0 items-center gap-2 border-2 border-border bg-background px-3.5 py-2 font-mono text-xs font-bold uppercase tracking-[0.04em] text-foreground">
        <span>{stage.route}</span>
        <ArrowRight className="h-3.5 w-3.5 text-primary" strokeWidth={2.5} aria-hidden="true" />
      </div>
    </div>
  );
}

/**
 * Interactive 7-stage deterministic pipeline section with a live stage inspector readout.
 */
export function PipelineSection() {
  const [selectedId, setSelectedId] = useState<string>('approved');
  const activeStage =
    PIPELINE_STAGES.find((stage) => stage.id === selectedId) || PIPELINE_STAGES[0];

  return (
    <section
      id="pipeline"
      className="w-full border-b-2 border-border bg-muted/35 py-16 md:py-20 lg:py-24"
    >
      <div className="mx-auto max-w-[1280px] px-5 md:px-8 lg:px-12">
        <div className="mb-10 max-w-[660px] md:mb-12">
          <h2 className="font-sans text-3xl font-black leading-[0.98] tracking-[-0.03em] text-foreground sm:text-4xl md:text-5xl">
            Seven clear stages. Total visibility.
          </h2>
          <p className="mt-4 font-sans text-base leading-relaxed text-muted-foreground md:text-lg">
            Every post moves through a deterministic state machine so nothing publishes unapproved
            and failed dispatches surface immediately.
          </p>
        </div>
        <div
          className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7 lg:gap-4"
          role="group"
          aria-label="Pipeline stages"
        >
          {PIPELINE_STAGES.map((stage) => (
            <StageCardButton
              key={stage.id}
              stage={stage}
              isSelected={stage.id === activeStage.id}
              onSelect={setSelectedId}
            />
          ))}
        </div>
        <StageInspectorBar stage={activeStage} />
      </div>
    </section>
  );
}
