'use client';

import React from 'react';
import { cn } from '@/lib/utils';

export interface StatusTagProps {
  label: string;
  variant?: 'on' | 'off' | 'warn';
  className?: string;
}

export function StatusTag({ label, variant = 'off', className }: StatusTagProps) {
  return (
    <span
      className={cn(
        'inline-block font-mono text-[11px] font-medium px-[7px] py-[1px] border-2 whitespace-nowrap bg-card',
        variant === 'on' && 'text-[var(--ok)] border-[var(--ok)]',
        variant === 'warn' && 'text-[var(--bad)] border-[var(--bad)]',
        variant === 'off' && 'text-[var(--dim)] border-border',
        className
      )}
    >
      {label}
    </span>
  );
}
