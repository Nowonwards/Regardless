'use client';

import React, { useState } from 'react';
import { ChatMock, IDEATION_BEATS, type BeatKey } from './ChatMock';

const CONTROL_POINTS = [
  {
    colorClass: 'bg-primary',
    title: 'Pick your platforms.',
    body: 'Instagram, Pinterest, LinkedIn, or all three.',
  },
  {
    colorClass: 'bg-highlight',
    title: 'Choose a focus.',
    body: 'Pick a live beat or enter your own keyword.',
  },
  {
    colorClass: 'bg-accent',
    title: 'Queue selected angles.',
    body: 'Draft anywhere from 3 to 6 structured concepts per run.',
  },
];

function getInitialSelectedIds(beatId: BeatKey): string[] {
  const beat = IDEATION_BEATS.find((entry) => entry.id === beatId) || IDEATION_BEATS[0];
  return beat.ideas.filter((idea) => idea.defaultChecked).map((idea) => idea.id);
}

/**
 * Interactive beat selector toggling the live news topic shown in the chat mock.
 */
function BeatFilterBar({
  activeBeatId,
  onSelectBeat,
}: {
  activeBeatId: BeatKey;
  onSelectBeat: (id: BeatKey) => void;
}) {
  return (
    <div
      className="mt-7 flex flex-wrap gap-2"
      role="group"
      aria-label="Filter ideation topic beat"
    >
      {IDEATION_BEATS.map((beat) => {
        const isActive = beat.id === activeBeatId;
        return (
          <button
            key={beat.id}
            type="button"
            aria-pressed={isActive}
            onClick={() => onSelectBeat(beat.id)}
            className={`whitespace-nowrap border-2 border-border px-3.5 py-2 font-mono text-xs font-bold uppercase tracking-[0.04em] transition-all ${
              isActive
                ? 'bg-foreground text-background shadow-hard-sm'
                : 'bg-card text-foreground hover:bg-muted'
            }`}
          >
            {beat.label}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Compact three-item workflow summary displayed beneath the beat filter buttons.
 */
function ControlPointList() {
  return (
    <div className="mt-8 w-full space-y-4">
      {CONTROL_POINTS.map((point) => (
        <div key={point.title} className="flex items-start gap-3.5">
          <span
            className={`mt-1 h-3.5 w-3.5 shrink-0 border-2 border-border ${point.colorClass}`}
            aria-hidden="true"
          />
          <p className="font-sans text-sm leading-snug text-muted-foreground md:text-base">
            <strong className="font-black text-foreground">{point.title}</strong>{' '}
            {point.body}
          </p>
        </div>
      ))}
    </div>
  );
}

/**
 * Interactive ideation workbench pairing topic beat switching with a selectable chat preview.
 */
export function IdeateSection() {
  const [activeBeatId, setActiveBeatId] = useState<BeatKey>('ai-tooling');
  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    getInitialSelectedIds('ai-tooling')
  );

  const activeBeat =
    IDEATION_BEATS.find((entry) => entry.id === activeBeatId) || IDEATION_BEATS[0];

  const handleSelectBeat = (beatId: BeatKey) => {
    setActiveBeatId(beatId);
    setSelectedIds(getInitialSelectedIds(beatId));
  };

  const handleToggleIdea = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  return (
    <section
      id="ideate"
      className="w-full border-b-2 border-border bg-muted/35 py-16 md:py-20 lg:py-24"
    >
      <div className="mx-auto max-w-[1280px] px-5 md:px-8 lg:px-12">
        <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12 lg:gap-10">
          <div className="flex flex-col items-start lg:col-span-5">
            <h2 className="font-sans text-3xl font-black leading-[0.98] tracking-[-0.03em] text-foreground sm:text-4xl md:text-5xl">
              Start with a chat, not a blank page.
            </h2>
            <p className="mt-5 max-w-[460px] font-sans text-base leading-relaxed text-muted-foreground md:text-lg">
              Search live tech news by beat or keyword, compare structured angles, and send only
              your picks to the drafting engine.
            </p>
            <BeatFilterBar activeBeatId={activeBeatId} onSelectBeat={handleSelectBeat} />
            <ControlPointList />
          </div>
          <div className="w-full lg:col-span-7">
            <ChatMock
              beat={activeBeat}
              selectedIds={selectedIds}
              onToggleIdea={handleToggleIdea}
            />
          </div>
        </div>
      </div>
    </section>
  );
}
