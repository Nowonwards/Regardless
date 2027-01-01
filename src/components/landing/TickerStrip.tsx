import React from 'react';

interface CapabilityLedgerItem {
  title: string;
  detail: string;
  accentClass: string;
}

const CAPABILITY_ITEMS: CapabilityLedgerItem[] = [
  {
    title: 'Live tech news',
    detail: 'Real-time web discovery via Tavily',
    accentClass: 'bg-primary',
  },
  {
    title: 'Multi-slide drafts',
    detail: 'Satori 1080x1350 PNGs and 30fps reels',
    accentClass: 'bg-highlight',
  },
  {
    title: 'Schedule or publish now',
    detail: 'Direct OAuth via Composio',
    accentClass: 'bg-accent',
  },
  {
    title: 'Full post history',
    detail: 'Cross-platform impressions and saves',
    accentClass: 'bg-foreground',
  },
];

/**
 * Four-column architectural capability ledger sitting directly beneath the hero.
 */
export function TickerStrip() {
  return (
    <section
      aria-label="Core capabilities"
      className="w-full border-b-2 border-border bg-card"
    >
      <div className="mx-auto grid max-w-[1280px] grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
        {CAPABILITY_ITEMS.map((item, idx) => (
          <div
            key={item.title}
            className={`flex flex-col gap-1.5 border-border px-6 py-6 md:px-8 ${
              idx < CAPABILITY_ITEMS.length - 1 ? 'border-b-2 lg:border-b-0 lg:border-r-2' : ''
            } ${idx === 1 ? 'sm:border-r-0 lg:border-r-2' : ''} ${
              idx === 0 || idx === 2 ? 'sm:border-r-2' : ''
            } ${idx === 2 ? 'sm:border-b-0' : ''}`}
          >
            <div className="flex items-center gap-2.5">
              <span
                className={`h-2.5 w-2.5 shrink-0 border border-border ${item.accentClass}`}
                aria-hidden="true"
              />
              <span className="font-mono text-xs font-bold uppercase tracking-[0.04em] text-foreground">
                {item.title}
              </span>
            </div>
            <p className="font-sans text-sm leading-snug text-muted-foreground">
              {item.detail}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}
