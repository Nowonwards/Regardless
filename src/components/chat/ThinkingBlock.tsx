'use client';

import React, { useState, useEffect, useRef } from 'react';
import { ChevronDown, ChevronUp, Check, X } from 'lucide-react';
import { PipelineStep } from './use-chat-stream';
import { cn } from '@/lib/utils';

export interface ThinkingBlockProps {
  isStreaming: boolean;
  isDone: boolean;
  steps: PipelineStep[];
  thinking: string;
  thinkingMs?: number;
  startTime?: number | null;
  error?: string | null;
}

export function ThinkingBlock({
  isStreaming,
  isDone,
  steps,
  thinking,
  thinkingMs = 0,
  startTime,
  error,
}: ThinkingBlockProps) {
  // Expanded state: default expanded while streaming, collapsed when done
  const [isExpanded, setIsExpanded] = useState<boolean>(true);
  const userInteractedRef = useRef<boolean>(false);
  const contentId = useRef(`thinking-content-${Math.random().toString(36).slice(2, 9)}`);

  // Reasoning scroll container
  const reasoningScrollRef = useRef<HTMLDivElement>(null);
  const userScrolledUpRef = useRef<boolean>(false);

  // Live timer for streaming
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);
  const timerStartRef = useRef<number>(startTime || Date.now());

  useEffect(() => {
    if (startTime && (!timerStartRef.current || timerStartRef.current > startTime)) {
      timerStartRef.current = startTime;
    }
  }, [startTime]);

  useEffect(() => {
    if (!isStreaming) return;
    const interval = setInterval(() => {
      const now = Date.now();
      const elapsed = Math.max(0, Math.floor((now - timerStartRef.current) / 1000));
      setElapsedSeconds(elapsed);
    }, 1000);
    return () => clearInterval(interval);
  }, [isStreaming]);

  // When done, auto-collapse only if user did not manually toggle during streaming
  useEffect(() => {
    if (isDone && !userInteractedRef.current) {
      setIsExpanded(false);
    }
  }, [isDone]);

  // Auto-scroll reasoning container to bottom while streaming unless user scrolled up
  useEffect(() => {
    if (!isStreaming || userScrolledUpRef.current) return;
    const container = reasoningScrollRef.current;
    if (container) {
      container.scrollTop = container.scrollHeight;
    }
  }, [thinking, isStreaming]);

  // If there are no steps, no thinking, and not streaming, do not render
  const hasContent = steps.length > 0 || thinking.length > 0 || isStreaming;
  if (!hasContent) {
    return null;
  }

  const handleReasoningScroll = () => {
    const el = reasoningScrollRef.current;
    if (!el) return;
    // If distance from bottom > 30px, user has scrolled up
    const isUp = el.scrollHeight - el.scrollTop - el.clientHeight > 30;
    userScrolledUpRef.current = isUp;
  };

  const handleToggle = () => {
    userInteractedRef.current = true;
    setIsExpanded((prev) => !prev);
  };

  const formatTimer = (totalSeconds: number): string => {
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  const finalDurationSec = thinkingMs > 0 ? Math.round(thinkingMs / 1000) : elapsedSeconds;
  const headerCompletedLabel = thinking.length > 0
    ? `Thought for ${finalDurationSec}s`
    : `Completed in ${finalDurationSec}s`;

  // Accessible live announcements
  const lastStep = steps[steps.length - 1];
  const a11yAnnouncement = isDone
    ? `Done in ${finalDurationSec} seconds`
    : lastStep
    ? `${lastStep.label}${lastStep.detail ? `: ${lastStep.detail}` : ''}`
    : 'Thinking started';

  return (
    <div
      className="border-2 border-[var(--bd)] bg-card border-l-4 border-l-[var(--acc)] rounded-none shadow-none mb-3 overflow-hidden"
      role="region"
      aria-label="Model thinking and execution steps"
    >
      {/* Visually hidden screen reader announcements */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {a11yAnnouncement}
      </div>

      {/* Header Button */}
      <button
        type="button"
        onClick={handleToggle}
        aria-expanded={isExpanded}
        aria-controls={contentId.current}
        className="w-full flex items-center justify-between p-3 bg-card hover:bg-muted/40 transition-colors cursor-pointer text-left focus-visible:outline-2 focus-visible:outline-[var(--acc)] focus-visible:outline-offset-1 select-none"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          {/* 8px square indicator */}
          {isStreaming ? (
            <span
              className="w-2 h-2 bg-[#FF6B00] animate-pulse rounded-none shrink-0 motion-reduce:animate-none"
              aria-hidden="true"
            />
          ) : (
            <span className="w-2 h-2 bg-foreground rounded-none shrink-0" aria-hidden="true" />
          )}

          <span className="font-mono text-xs uppercase tracking-[0.08em] font-bold text-foreground">
            {isStreaming ? 'Thinking' : headerCompletedLabel}
          </span>

          {isStreaming && (
            <span className="font-mono text-xs text-muted-foreground ml-1">
              {formatTimer(elapsedSeconds)}
            </span>
          )}

          {isStreaming && steps.length === 0 && !thinking && (
            <span className="font-mono text-xs text-muted-foreground italic ml-1">
              Starting...
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {isExpanded ? (
            <ChevronUp className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
          )}
        </div>
      </button>

      {/* Expanded Content */}
      {isExpanded && (
        <div
          id={contentId.current}
          className="border-t-2 border-[var(--bd)] p-3 space-y-3 bg-card"
        >
          {/* Steps List */}
          {steps.length > 0 && (
            <div className="space-y-2">
              {steps.map((step) => {
                return (
                  <div key={step.id} className="flex items-start gap-2.5 text-xs">
                    {/* 14px status marks */}
                    {step.status === 'running' && (
                      <span
                        className="w-3.5 h-3.5 border border-[#FF6B00] flex items-center justify-center shrink-0 mt-0.5 rounded-none"
                        aria-label="Running"
                      >
                        <span className="w-1.5 h-1.5 bg-[#FF6B00] rounded-none" />
                      </span>
                    )}
                    {step.status === 'done' && (
                      <span
                        className="w-3.5 h-3.5 bg-foreground text-background flex items-center justify-center shrink-0 mt-0.5 rounded-none"
                        aria-label="Completed"
                      >
                        <Check className="w-2.5 h-2.5 stroke-[3]" />
                      </span>
                    )}
                    {step.status === 'error' && (
                      <span
                        className="w-3.5 h-3.5 border border-[var(--bad)] text-[var(--bad)] flex items-center justify-center shrink-0 mt-0.5 rounded-none"
                        aria-label="Failed"
                      >
                        <X className="w-2.5 h-2.5 stroke-[3]" />
                      </span>
                    )}

                    <div className="flex-1 min-w-0">
                      <span className="font-sans text-sm text-foreground leading-snug">
                        {step.label}
                      </span>
                      {step.detail && (
                        <span className="font-mono text-xs text-muted-foreground ml-2 truncate inline-block max-w-full align-bottom">
                          {step.detail}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Reasoning Text */}
          {thinking.length > 0 && (
            <div className="pt-2 border-t border-[var(--bd)]/50">
              <div
                ref={reasoningScrollRef}
                onScroll={handleReasoningScroll}
                aria-live="off"
                className="max-h-[180px] overflow-y-auto whitespace-pre-wrap font-mono text-[12.5px] leading-[1.55] text-[var(--dim)] pr-2 recent-chats-scroll select-text"
              >
                {thinking}
              </div>
            </div>
          )}

          {/* Error Message */}
          {error && (
            <div className="pt-2 text-xs font-mono text-[var(--bad)] border-t border-[var(--bad)]/30">
              {error}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
