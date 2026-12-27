'use client';

import React from 'react';
import { Check } from 'lucide-react';
import { StatusTag } from './StatusTag';
import { cn } from '@/lib/utils';

export interface RoutingOptionProps {
  id: string;
  name: string;
  tag: string;
  desc: string;
  isReady: boolean;
  isSelected: boolean;
  isLocked: boolean;
  onSelect: () => void;
  onLockedClick: () => void;
}

export function RoutingOption({
  id,
  name,
  tag,
  desc,
  isReady,
  isSelected,
  isLocked,
  onSelect,
  onLockedClick,
}: RoutingOptionProps) {
  const handleClick = () => {
    if (isLocked) {
      onLockedClick();
    } else {
      onSelect();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      handleClick();
    }
  };

  return (
    <button
      type="button"
      role="radio"
      aria-checked={isSelected}
      onClick={handleClick}
      onKeyDown={handleKeyDown}
      className={cn(
        'relative box-border border-2 border-border p-3.5 flex flex-col gap-2 min-w-0 cursor-pointer text-left transition-all duration-75',
        isSelected
          ? 'border-primary shadow-[5px_5px_0_0_var(--pri)] -translate-x-[2px] -translate-y-[2px] bg-card'
          : isLocked
          ? 'bg-background hover:shadow-[4px_4px_0_0_var(--border)]'
          : 'bg-card hover:shadow-[4px_4px_0_0_var(--border)]',
        'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2'
      )}
    >
      {/* 20px square radio indicator top-right */}
      <span
        className={cn(
          'absolute top-3 right-3 w-5 h-5 border-2 border-border grid place-items-center',
          isSelected ? 'bg-primary text-primary-foreground' : 'bg-background'
        )}
        aria-hidden="true"
      >
        {isSelected && <Check className="h-3.5 w-3.5 stroke-[3]" />}
      </span>

      {/* Title */}
      <b
        className={cn(
          'text-[15px] font-bold pr-8 leading-snug font-sans text-foreground',
          isLocked && !isSelected && 'opacity-70'
        )}
      >
        {name}
      </b>

      {/* Tags row */}
      <div className="flex gap-1.5 flex-wrap items-center">
        <span className="inline-block font-mono text-[11px] font-medium px-[7px] py-[1px] border-2 border-border bg-card whitespace-nowrap text-foreground">
          {tag}
        </span>
        {isReady ? (
          <StatusTag label="Ready" variant="on" />
        ) : (
          <StatusTag label="Needs key" variant="warn" />
        )}
      </div>

      {/* Description */}
      <span
        className={cn(
          'text-[13px] text-[var(--dim)] leading-relaxed font-sans',
          isLocked && !isSelected && 'opacity-70'
        )}
      >
        {desc}
      </span>
    </button>
  );
}
