'use client';

import React, { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface KeyFieldProps {
  id: string;
  label: string;
  value: string;
  onChange: (val: string) => void;
  placeholder?: string;
  className?: string;
}

export function KeyField({
  id,
  label,
  value,
  onChange,
  placeholder,
  className,
}: KeyFieldProps) {
  const [show, setShow] = useState(false);

  return (
    <div className={cn('w-full', className)}>
      <label htmlFor={id} className="block font-sans font-bold text-[13px] text-foreground mb-1.5">
        {label}
      </label>
      <div className="relative mb-1.5">
        <input
          id={id}
          type={show ? 'text' : 'password'}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          autoComplete="off"
          className="w-full h-11 font-mono text-[15px] leading-normal border-2 border-border bg-background text-foreground px-3 py-2.5 pr-11 focus:outline-none focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2"
        />
        <button
          type="button"
          onClick={() => setShow(!show)}
          aria-label={show ? 'Hide key' : 'Show key'}
          className="absolute right-[2px] inset-y-[2px] w-10 grid place-items-center cursor-pointer text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2"
        >
          {show ? (
            <EyeOff className="h-[18px] w-[18px]" aria-hidden="true" />
          ) : (
            <Eye className="h-[18px] w-[18px]" aria-hidden="true" />
          )}
        </button>
      </div>
    </div>
  );
}
