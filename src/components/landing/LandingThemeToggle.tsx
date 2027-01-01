'use client';

import React, { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { useTheme } from '@/components/theme-provider';

/**
 * Brutalist icon button that switches between light and dark themes.
 * Uses a mounted flag so SSR and initial hydration markup always match.
 */
export function LandingThemeToggle() {
  const { isDark, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const handleToggle = () => {
    setTheme(isDark ? 'light' : 'dark');
  };

  return (
    <button
      type="button"
      onClick={handleToggle}
      aria-label="Toggle color theme"
      title={mounted && isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      className="inline-flex h-10 w-10 shrink-0 items-center justify-center border-2 border-border bg-card text-foreground shadow-hard-sm transition-all hover:-translate-x-[1px] hover:-translate-y-[1px] hover:shadow-[3px_3px_0_0_var(--border)] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none"
    >
      {mounted && isDark ? (
        <Sun className="h-4 w-4" strokeWidth={2.25} aria-hidden="true" />
      ) : (
        <Moon className="h-4 w-4" strokeWidth={2.25} aria-hidden="true" />
      )}
    </button>
  );
}
