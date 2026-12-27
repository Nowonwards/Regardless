'use client';

import React from 'react';
import { Save, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface SaveBarProps {
  isDirty: boolean;
  saving: boolean;
  onDiscard: () => void;
  onSave: () => void;
}

export function SaveBar({ isDirty, saving, onDiscard, onSave }: SaveBarProps) {
  if (!isDirty) return null;

  return (
    <div
      role="region"
      aria-label="Unsaved changes"
      className={cn(
        'sticky bottom-4 z-20 mt-7 flex items-center gap-3.5 bg-foreground text-background border-2 border-border p-3 sm:px-4 shadow-[6px_6px_0_0_var(--pri)] animate-in fade-in slide-in-from-bottom-2 duration-100'
      )}
    >
      <b className="font-sans font-bold text-sm mr-auto text-background">
        You have unsaved changes
      </b>

      <button
        type="button"
        onClick={onDiscard}
        disabled={saving}
        className="font-sans font-bold text-[13px] px-[11px] py-[5px] border-2 border-background bg-transparent text-background cursor-pointer hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2 transition-none"
      >
        Discard
      </button>

      <button
        type="button"
        onClick={onSave}
        disabled={saving}
        className="font-sans font-bold text-[13px] px-[11px] py-[5px] border-2 border-background bg-primary text-primary-foreground cursor-pointer hover:opacity-95 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2 focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2 transition-none"
      >
        {saving ? (
          <>
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            <span>Saving...</span>
          </>
        ) : (
          <>
            <Save className="h-3.5 w-3.5" />
            <span>Save changes</span>
          </>
        )}
      </button>
    </div>
  );
}
