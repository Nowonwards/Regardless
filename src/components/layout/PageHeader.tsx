'use client';

import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface PageHeaderProps {
  /** Primary page title rendered as the document h1. */
  title: string;
  /** Optional short subtitle describing the screen's purpose. */
  description?: string;
  /** Optional inline badge or status indicator placed beside the title. */
  badge?: ReactNode;
  /** Optional right-aligned controls such as primary buttons or view tabs. */
  actions?: ReactNode;
  /** Optional extra classes for the outer header container. */
  className?: string;
}

/**
 * Shared dashboard page header with fixed product typography, inline status slot,
 * right-aligned actions, and a bottom border aligned to the global theme tokens.
 */
export function PageHeader({
  title,
  description,
  badge,
  actions,
  className,
}: PageHeaderProps) {
  return (
    <header
      className={cn(
        'flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between pb-4 border-b-2 border-border shrink-0',
        className
      )}
    >
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="font-sans text-2xl sm:text-[28px] font-extrabold tracking-[-0.025em] leading-tight text-foreground">
            {title}
          </h1>
          {badge}
        </div>
        {description && (
          <p className="mt-1 text-sm text-muted-foreground leading-snug max-w-[70ch]">
            {description}
          </p>
        )}
      </div>

      {actions && (
        <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>
      )}
    </header>
  );
}
