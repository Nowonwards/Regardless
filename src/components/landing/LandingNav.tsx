'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Menu, X } from 'lucide-react';
import { LandingLogo } from './LandingLogo';
import { LandingThemeToggle } from './LandingThemeToggle';

interface LandingNavProps {
  loginHref?: string;
}

const NAV_LINKS = [
  { href: '#ideate', label: 'Ideate' },
  { href: '#slides', label: 'Slide Engine' },
  { href: '#features', label: 'Capabilities' },
  { href: '#pipeline', label: 'Pipeline' },
];

/**
 * Collapsible mobile navigation links panel shown below the sticky header.
 */
function MobileNavDrawer({ onClose }: { onClose: () => void }) {
  return (
    <div
      id="landing-mobile-nav"
      className="border-t-2 border-border bg-card px-5 py-4 md:hidden"
    >
      <div className="flex flex-col gap-1">
        {NAV_LINKS.map((link) => (
          <Link
            key={link.href}
            href={link.href}
            onClick={onClose}
            className="flex min-h-[44px] items-center border-b border-border/20 font-mono text-xs font-bold uppercase tracking-[0.05em] text-foreground transition-colors last:border-b-0 hover:text-primary"
          >
            {link.label}
          </Link>
        ))}
      </div>
    </div>
  );
}

/**
 * Sticky single-line navigation header with theme toggle and collapsible mobile drawer.
 */
export function LandingNav({ loginHref = '/sign-in' }: LandingNavProps) {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <header className="sticky top-0 z-50 w-full border-b-2 border-border bg-background/95 backdrop-blur-sm">
      <nav
        aria-label="Primary navigation"
        className="mx-auto flex h-[68px] max-w-[1280px] items-center justify-between gap-4 px-5 md:px-8 lg:px-12"
      >
        <LandingLogo href="#top" />
        <div className="hidden items-center gap-7 md:flex lg:gap-9">
          {NAV_LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="inline-flex min-h-[40px] items-center whitespace-nowrap font-mono text-xs font-bold uppercase tracking-[0.05em] text-foreground transition-colors hover:text-primary"
            >
              {link.label}
            </Link>
          ))}
        </div>
        <div className="flex items-center gap-2.5 sm:gap-3">
          <LandingThemeToggle />
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-expanded={menuOpen}
            aria-controls="landing-mobile-nav"
            aria-label="Toggle navigation menu"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center border-2 border-border bg-card text-foreground shadow-hard-sm transition-all active:translate-x-[2px] active:translate-y-[2px] active:shadow-none md:hidden"
          >
            {menuOpen ? (
              <X className="h-4 w-4" strokeWidth={2.25} aria-hidden="true" />
            ) : (
              <Menu className="h-4 w-4" strokeWidth={2.25} aria-hidden="true" />
            )}
          </button>
          <Link
            href={loginHref}
            className="inline-flex h-10 items-center justify-center whitespace-nowrap border-2 border-border bg-primary px-4 font-mono text-xs font-bold uppercase tracking-[0.05em] text-primary-foreground shadow-hard transition-all hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-[3px_3px_0_0_var(--border)] active:translate-x-[4px] active:translate-y-[4px] active:shadow-none sm:px-5"
          >
            Open Studio
          </Link>
        </div>
      </nav>
      {menuOpen && <MobileNavDrawer onClose={() => setMenuOpen(false)} />}
    </header>
  );
}
