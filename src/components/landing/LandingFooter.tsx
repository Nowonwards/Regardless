import React from 'react';
import Link from 'next/link';
import { LandingLogo } from './LandingLogo';

interface LandingFooterProps {
  loginHref?: string;
}

const FOOTER_LINKS = [
  { href: '#ideate', label: 'Ideate' },
  { href: '#slides', label: 'Slide Engine' },
  { href: '#features', label: 'Capabilities' },
  { href: '#pipeline', label: 'Pipeline' },
];

/**
 * Signal-vermilion final conversion band sitting directly above the footer.
 */
function ConversionBand({ loginHref }: { loginHref: string }) {
  return (
    <section className="w-full border-b-2 border-border bg-primary py-16 text-[#0B0B0C] md:py-20">
      <div className="mx-auto flex max-w-[1280px] flex-col items-start justify-between gap-8 px-5 md:flex-row md:items-center md:px-8 lg:px-12">
        <div className="max-w-[620px]">
          <h2 className="font-sans text-3xl font-black leading-[0.98] tracking-[-0.03em] text-[#0B0B0C] sm:text-4xl md:text-5xl">
            Stop staring at a blank caption box.
          </h2>
          <p className="mt-4 font-sans text-base leading-relaxed text-[#0B0B0C]/90 md:text-lg">
            Pull angles from live tech news, review your code-rendered deck, and queue a full week
            in minutes.
          </p>
        </div>
        <Link
          href={loginHref}
          className="inline-flex min-h-[52px] w-full shrink-0 items-center justify-center whitespace-nowrap border-2 border-[#0B0B0C] bg-[#0B0B0C] px-8 font-mono text-sm font-bold uppercase tracking-[0.05em] text-[#F4F1EA] shadow-[5px_5px_0_0_#F4F1EA] transition-all hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-[3px_3px_0_0_#F4F1EA] active:translate-x-[5px] active:translate-y-[5px] active:shadow-none md:w-auto"
        >
          Open Studio
        </Link>
      </div>
    </section>
  );
}

/**
 * Signal-vermilion final conversion band paired with a minimal architectural footer.
 */
export function LandingFooter({ loginHref = '/sign-in' }: LandingFooterProps) {
  return (
    <>
      <ConversionBand loginHref={loginHref} />
      <footer className="w-full bg-background py-10">
        <div className="mx-auto flex max-w-[1280px] flex-col items-center justify-between gap-6 px-5 md:flex-row md:px-8 lg:px-12">
          <LandingLogo href="#top" />
          <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 font-mono text-xs font-bold uppercase tracking-[0.04em] text-muted-foreground">
            {FOOTER_LINKS.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="inline-flex min-h-[36px] items-center whitespace-nowrap transition-colors hover:text-foreground"
              >
                {link.label}
              </Link>
            ))}
            <Link
              href="https://github.com/Nowonwards/Regardless"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[36px] items-center whitespace-nowrap transition-colors hover:text-foreground"
            >
              GitHub
            </Link>
            <span className="inline-flex min-h-[36px] items-center text-muted-foreground/80">
              © 2027 Regardless
            </span>
          </div>
        </div>
      </footer>
    </>
  );
}
