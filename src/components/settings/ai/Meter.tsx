'use client';

import React from 'react';
import { cn } from '@/lib/utils';

export interface MeterProps {
  connectedCount: number;
  total?: number;
  className?: string;
}

export function Meter({ connectedCount, total = 3, className }: MeterProps) {
  const items = Array.from({ length: total }, (_, i) => i + 1);

  return (
    <div className={cn('flex items-center gap-1', className)} aria-hidden="true">
      {items.map((index) => {
        const isFilled = index <= connectedCount;
        return (
          <span
            key={index}
            className={cn(
              'inline-block w-[22px] h-[12px] border-2 border-border',
              isFilled ? 'bg-[var(--ok)]' : 'bg-card'
            )}
          />
        );
      })}
    </div>
  );
}
