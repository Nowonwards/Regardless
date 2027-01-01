import React from 'react';
import Link from 'next/link';
import { HeroVisual } from './HeroVisual';

interface HeroSectionProps {
  loginHref?: string;
}

/**
 * Primary and secondary hero CTA buttons keeping labels single-line across viewports.
 */
function HeroActions({ loginHref }: { loginHref: string }) {
  return (
    <div className="mt-8 flex w-full flex-col items-stretch gap-3.5 sm:w-auto sm:flex-row sm:items-center">
      <Link
        href={loginHref}
        className="inline-flex min-h-[48px] items-center justify-center whitespace-nowrap border-2 border-border bg-primary px-7 font-mono text-sm font-bold uppercase tracking-[0.05em] text-primary-foreground shadow-hard-6 transition-all hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-[4px_4px_0_0_var(--border)] active:translate-x-[6px] active:translate-y-[6px] active:shadow-none"
      >
        Open Studio
      </Link>
      <Link
        href="#ideate"
        className="inline-flex min-h-[48px] items-center justify-center whitespace-nowrap border-2 border-border bg-card px-7 font-mono text-sm font-bold uppercase tracking-[0.05em] text-foreground transition-colors hover:bg-muted active:bg-muted/80"
      >
        Explore workflow
      </Link>
    </div>
  );
}

/**
 * Asymmetric 12-column hero section sized to fit comfortably above the fold on desktop.
 */
export function HeroSection({ loginHref = '/sign-in' }: HeroSectionProps) {
  return (
    <section
      id="top"
      className="flex w-full items-center border-b-2 border-border bg-background pb-14 pt-10 md:pb-16 md:pt-14 lg:min-h-[calc(100dvh-68px)] lg:pb-20 lg:pt-16"
    >
      <div className="mx-auto w-full max-w-[1280px] px-5 md:px-8 lg:px-12">
        <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12 lg:gap-10">
          <div className="flex flex-col items-start lg:col-span-6">
            <span className="mb-6 inline-flex items-center border-2 border-border bg-card px-3 py-1 font-mono text-[11px] font-bold uppercase tracking-[0.06em] text-foreground shadow-hard-sm">
              Instagram / LinkedIn / Pinterest
            </span>
            <h1 className="font-sans text-4xl font-black leading-[0.98] tracking-[-0.035em] text-foreground sm:text-5xl lg:text-[56px] xl:text-[62px]">
              <span className="block">
                <span>Ideas in.</span>{' '}
                <span>Posts out.</span>
              </span>
              <span className="mt-2 inline-block border-2 border-border bg-highlight px-3 py-0.5 text-highlight-foreground shadow-hard">
                Regardless.
              </span>
            </h1>
            <p className="mt-6 max-w-[500px] font-sans text-base leading-relaxed text-muted-foreground sm:text-lg md:text-[19px]">
              Turn live tech news into code-rendered carousels, review every slide in one queue,
              and publish across your social accounts.
            </p>
            <HeroActions loginHref={loginHref} />
          </div>
          <div className="w-full lg:col-span-6">
            <HeroVisual />
          </div>
        </div>
      </div>
    </section>
  );
}
