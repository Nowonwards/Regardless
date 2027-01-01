'use client';

import { useState, useMemo } from 'react';
import Link from 'next/link';
import { format } from 'date-fns';
import {
  MessageSquare,
  Search,
  Sparkles,
  AlertTriangle,
  Square,
  ArrowRight,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { PaginationBar, PaginationMetadata } from '@/components/ui/pagination-bar';
import { ChatSessionSummary } from '@/app/(dashboard)/chat/page';

interface ChatHistoryViewProps {
  sessions: ChatSessionSummary[];
  isLoading: boolean;
  pagination?: PaginationMetadata;
  onPageChange?: (page: number) => void;
  onPageSizeChange?: (limit: number) => void;
  searchQuery?: string;
  onSearchChange?: (query: string) => void;
}

/**
 * Displays saved chat sessions with search, error/stopped indicators, resume links, and pagination.
 */
export function ChatHistoryView({
  sessions,
  isLoading,
  pagination,
  onPageChange,
  onPageSizeChange,
  searchQuery: controlledSearch,
  onSearchChange,
}: ChatHistoryViewProps) {
  const [internalSearch, setInternalSearch] = useState('');
  const [internalPage, setInternalPage] = useState(1);
  const [internalLimit, setInternalLimit] = useState(10);

  const searchQuery = controlledSearch !== undefined ? controlledSearch : internalSearch;
  const isServerPaginated = Boolean(pagination && onPageChange);

  const filteredSessions = useMemo(() => {
    if (isServerPaginated) return sessions;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return sessions;
    return sessions.filter((session) => {
      const titleMatch = (session.title || '').toLowerCase().includes(q);
      const messageMatch = (session.messages || []).some((m) =>
        (m.content || '').toLowerCase().includes(q)
      );
      return titleMatch || messageMatch;
    });
  }, [sessions, searchQuery, isServerPaginated]);

  const effectiveTotal = isServerPaginated ? pagination!.total : filteredSessions.length;
  const effectiveLimit = isServerPaginated ? pagination!.limit : internalLimit;
  const effectiveTotalPages = isServerPaginated
    ? pagination!.totalPages
    : Math.max(1, Math.ceil(filteredSessions.length / internalLimit));
  const effectivePage = isServerPaginated
    ? pagination!.page
    : Math.min(internalPage, effectiveTotalPages);

  const displayedSessions = useMemo(() => {
    if (isServerPaginated) return filteredSessions;
    const start = (effectivePage - 1) * effectiveLimit;
    return filteredSessions.slice(start, start + effectiveLimit);
  }, [filteredSessions, isServerPaginated, effectivePage, effectiveLimit]);

  const handleSearch = (val: string) => {
    if (onSearchChange) {
      onSearchChange(val);
    } else {
      setInternalSearch(val);
      setInternalPage(1);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 border-2 border-border rounded-none bg-card">
        <div className="flex items-center gap-3">
          <h2 className="font-display text-xl font-bold">Saved Chats</h2>
          <Badge variant="outline" className="text-xs font-mono border border-border rounded-none tabular-nums">
            {effectiveTotal} total
          </Badge>
        </div>

        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search chat history..."
            value={searchQuery}
            onChange={(e) => handleSearch(e.target.value)}
            className="pl-9 w-full sm:w-64 h-9 text-xs font-mono rounded-none border border-border"
          />
        </div>
      </div>

      {isLoading ? (
        <div className="space-y-3 animate-pulse" aria-busy="true" aria-label="Loading chat history">
          {[1, 2, 3].map((idx) => (
            <div key={idx} className="h-24 border-2 border-border bg-card p-4 space-y-2.5">
              <div className="h-4 w-56 bg-muted" />
              <div className="h-3 w-80 max-w-full bg-muted/70" />
            </div>
          ))}
        </div>
      ) : displayedSessions.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 text-center text-muted-foreground border-2 border-border rounded-none bg-card px-4">
          <MessageSquare className="h-10 w-10 mb-3 text-muted-foreground" />
          <h3 className="font-display text-lg font-bold mb-1 text-foreground">
            {searchQuery.trim() ? 'No matching chats found' : 'No saved chats yet'}
          </h3>
          <p className="text-xs font-mono max-w-sm mb-4">
            {searchQuery.trim()
              ? 'Try searching for a different keyword or topic.'
              : 'Start a conversation in Create to see all your chats saved here.'}
          </p>
          <Link
            href="/chat"
            className="inline-flex items-center gap-2 border-2 border-border bg-primary text-primary-foreground px-4 py-2 text-xs font-sans font-bold shadow-[3px_3px_0_0_var(--border)] hover:translate-x-[1px] hover:translate-y-[1px]"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Start a chat</span>
          </Link>
        </div>
      ) : (
        <div className="space-y-3">
          {displayedSessions.map((session) => {
            const messages = session.messages || [];
            const firstUserMsg = messages.find((m) => m.role === 'user');
            const lastAssistantMsg = [...messages]
              .reverse()
              .find((m) => m.role === 'assistant');
            const lastMeta = (lastAssistantMsg?.metadata || {}) as Record<string, unknown>;
            const hasError = Boolean(lastMeta.error);
            const wasStopped = Boolean(lastMeta.stopped);
            const ideaCount = Array.isArray(session.ideas) ? session.ideas.length : 0;
            const dateVal = new Date(session.updatedAt || session.createdAt);
            const dateLabel = isNaN(dateVal.getTime()) ? '' : format(dateVal, 'MMM d, yyyy · p');

            const previewText = hasError
              ? String(lastMeta.errorMessage || lastAssistantMsg?.content || firstUserMsg?.content || '')
              : firstUserMsg?.content || lastAssistantMsg?.content || 'Open conversation';

            return (
              <Link
                key={session.id}
                href={`/chat?sessionId=${session.id}`}
                className="block border-2 border-border bg-card p-4 rounded-none transition-all hover:shadow-[4px_4px_0_0_var(--border)] hover:-translate-x-[1px] hover:-translate-y-[1px] group"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-display font-bold text-base text-foreground truncate group-hover:text-primary transition-colors">
                        {session.title || 'Untitled Chat'}
                      </h3>
                      {hasError && (
                        <Badge
                          variant="outline"
                          className="text-[10px] font-mono rounded-none border border-destructive text-destructive gap-1"
                        >
                          <AlertTriangle className="h-3 w-3" />
                          Provider error
                        </Badge>
                      )}
                      {!hasError && wasStopped && (
                        <Badge
                          variant="outline"
                          className="text-[10px] font-mono rounded-none border border-border text-muted-foreground gap-1"
                        >
                          <Square className="h-2.5 w-2.5" />
                          Stopped
                        </Badge>
                      )}
                      {ideaCount > 0 && (
                        <Badge
                          variant="secondary"
                          className="text-[10px] font-mono rounded-none border border-border"
                        >
                          {ideaCount} {ideaCount === 1 ? 'idea' : 'ideas'}
                        </Badge>
                      )}
                    </div>

                    <p className="text-xs font-mono text-muted-foreground line-clamp-1">
                      {previewText}
                    </p>
                  </div>

                  <div className="flex sm:flex-col items-center sm:items-end justify-between gap-1.5 shrink-0">
                    <span className="font-mono text-[11px] text-muted-foreground">
                      {dateLabel}
                    </span>
                    <span className="inline-flex items-center gap-1 font-mono text-xs font-bold text-foreground group-hover:text-primary">
                      <span>{messages.length} msg{messages.length === 1 ? '' : 's'}</span>
                      <span>·</span>
                      <span>Open chat</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </span>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}

      <PaginationBar
        page={effectivePage}
        totalPages={effectiveTotalPages}
        total={effectiveTotal}
        limit={effectiveLimit}
        onPageChange={(nextPage) => {
          if (onPageChange) {
            onPageChange(nextPage);
          } else {
            setInternalPage(nextPage);
          }
        }}
        onPageSizeChange={(nextLimit) => {
          if (onPageSizeChange) {
            onPageSizeChange(nextLimit);
          } else {
            setInternalLimit(nextLimit);
            setInternalPage(1);
          }
        }}
        itemLabel="chats"
      />
    </div>
  );
}
