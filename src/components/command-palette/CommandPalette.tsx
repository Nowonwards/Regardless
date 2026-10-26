'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import * as Dialog from '@radix-ui/react-dialog';
import { Command } from 'cmdk';
import {
  Search,
  Home,
  MessageSquare,
  Lightbulb,
  FileText,
  CalendarDays,
  Kanban,
  History,
  Settings,
  Sparkles,
  Sun,
  Moon,
  Plus,
  Clock,
  ArrowRight,
  Send,
  AlertCircle,
} from 'lucide-react';
import { useCommandPalette } from './use-command-palette';
import { useTheme } from '@/components/theme-provider';

interface SearchResultItem {
  id: string;
  title: string;
  caption?: string;
  topic?: string;
  platform?: string | null;
  status?: string | null;
  updatedAt: string;
}

interface RecentItem {
  id: string;
  type: 'draft' | 'idea' | 'published' | 'page';
  title: string;
  href: string;
  platform?: string | null;
  timestamp: number;
}

const RECENT_STORAGE_KEY = 'regardless_recent_searches';

function getStoredRecents(): RecentItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(RECENT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 5) : [];
  } catch {
    return [];
  }
}

function saveStoredRecent(item: RecentItem) {
  if (typeof window === 'undefined') return;
  try {
    const existing = getStoredRecents().filter((r) => r.id !== item.id && r.href !== item.href);
    const updated = [item, ...existing].slice(0, 5);
    localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(updated));
  } catch {
    // Ignore localStorage write failures
  }
}

export function CommandPalette() {
  const router = useRouter();
  const { isOpen, close, open, toggle, triggerRef } = useCommandPalette();
  const { setTheme, isDark } = useTheme();

  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recents, setRecents] = useState<RecentItem[]>([]);

  const [draftResults, setDraftResults] = useState<SearchResultItem[]>([]);
  const [ideaResults, setIdeaResults] = useState<SearchResultItem[]>([]);
  const [publishedResults, setPublishedResults] = useState<SearchResultItem[]>([]);

  // Load recents on open
  useEffect(() => {
    if (isOpen) {
      setRecents(getStoredRecents());
      setQuery('');
      setDraftResults([]);
      setIdeaResults([]);
      setPublishedResults([]);
      setError(null);
    } else {
      // Return focus to trigger
      if (triggerRef?.current) {
        setTimeout(() => triggerRef.current?.focus(), 50);
      }
    }
  }, [isOpen, triggerRef]);

  // Global keyboard shortcuts (⌘K, Ctrl+K, and "/")
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // ⌘K or Ctrl+K always triggers
      if ((e.metaKey || e.ctrlKey) && (e.key === 'k' || e.key === 'K')) {
        e.preventDefault();
        toggle();
        return;
      }

      // "/" opens palette only when no input/textarea/select/contentEditable is active
      if (e.key === '/' && !isOpen) {
        const active = document.activeElement;
        const isInput =
          active instanceof HTMLInputElement ||
          active instanceof HTMLTextAreaElement ||
          active instanceof HTMLSelectElement ||
          (active as HTMLElement | null)?.isContentEditable;

        if (!isInput) {
          e.preventDefault();
          open();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, open, toggle]);

  // Debounced search query fetching
  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setDraftResults([]);
      setIdeaResults([]);
      setPublishedResults([]);
      setLoading(false);
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);

    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(trimmed)}`);
        if (!res.ok) {
          throw new Error('Search failed to respond');
        }
        const data = await res.json();
        setDraftResults(data.drafts || []);
        setIdeaResults(data.ideas || []);
        setPublishedResults(data.published || []);
      } catch (err: any) {
        console.error('Command palette search error:', err);
        setError('Failed to fetch search results. Please try again.');
      } finally {
        setLoading(false);
      }
    }, 150);

    return () => clearTimeout(timer);
  }, [query]);

  const handleSelectPage = (title: string, href: string) => {
    saveStoredRecent({
      id: href,
      type: 'page',
      title,
      href,
      timestamp: Date.now(),
    });
    close();
    router.push(href);
  };

  const handleSelectDraft = (item: SearchResultItem) => {
    const href = `/drafts?id=${item.id}`;
    saveStoredRecent({
      id: item.id,
      type: 'draft',
      title: item.title,
      href,
      platform: item.platform,
      timestamp: Date.now(),
    });
    close();
    router.push(href);
  };

  const handleSelectIdea = (item: SearchResultItem) => {
    const href = `/ideas`;
    saveStoredRecent({
      id: item.id,
      type: 'idea',
      title: item.title,
      href,
      timestamp: Date.now(),
    });
    close();
    router.push(href);
  };

  const handleSelectPublished = (item: SearchResultItem) => {
    const href = `/history`;
    saveStoredRecent({
      id: item.id,
      type: 'published',
      title: item.title,
      href,
      platform: item.platform,
      timestamp: Date.now(),
    });
    close();
    router.push(href);
  };

  const handleSelectRecent = (recent: RecentItem) => {
    close();
    router.push(recent.href);
  };

  const handleNewChatWithQuery = () => {
    const target = query.trim() ? `/chat?topic=${encodeURIComponent(query.trim())}` : '/chat?new=true';
    close();
    router.push(target);
  };

  const totalResultsCount =
    draftResults.length + ideaResults.length + publishedResults.length;

  return (
    <Dialog.Root open={isOpen} onOpenChange={(openVal) => !openVal && close()}>
      <Dialog.Portal>
        {/* 60% ink overlay, no blur */}
        <Dialog.Overlay className="fixed inset-0 z-50 bg-[#0B0B0C]/60" />

        <Dialog.Content
          className="fixed left-1/2 top-[12vh] -translate-x-1/2 z-50 w-[calc(100%-32px)] max-w-[640px] bg-card border-2 border-border shadow-[8px_8px_0_0_var(--border)] rounded-none p-0 focus:outline-none"
          aria-describedby={undefined}
        >
          <Dialog.Title className="sr-only">Command Palette Search</Dialog.Title>

          <Command
            label="Command Palette"
            className="flex flex-col w-full bg-card"
            shouldFilter={false} // We handle search querying and filtering ourselves
          >
            {/* Top input bar */}
            <div className="flex items-center gap-2.5 px-3.5 py-2.5 border-b-2 border-border bg-card">
              <Search className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <Command.Input
                value={query}
                onValueChange={setQuery}
                placeholder="Search drafts, ideas, posts, or run a command"
                className="w-full bg-transparent text-sm font-sans text-foreground placeholder:text-muted-foreground placeholder:text-xs border-0 outline-none focus:outline-none focus:ring-0"
                autoFocus
              />
              <kbd className="shrink-0 px-1.5 py-0.5 text-[10px] font-mono text-muted-foreground bg-muted border border-border rounded-none">
                Esc
              </kbd>
            </div>

            {/* Screen reader live updates */}
            <div className="sr-only" aria-live="polite">
              {loading
                ? 'Searching...'
                : query.trim()
                ? `${totalResultsCount} results found`
                : 'Showing navigation pages and quick actions'}
            </div>

            {/* Scrollable results list */}
            <Command.List className="max-h-[60vh] overflow-y-auto p-2 no-scrollbar">
              {loading && (
                <div className="px-3 py-2.5 text-xs font-mono text-muted-foreground">
                  Searching...
                </div>
              )}

              {error && (
                <div className="px-3 py-2.5 text-xs font-mono text-destructive flex items-center gap-1.5">
                  <AlertCircle className="h-3.5 w-3.5" />
                  <span>{error}</span>
                </div>
              )}

              {/* Empty state when query produces no matches */}
              {!loading && query.trim() && totalResultsCount === 0 && (
                <div className="py-6 px-4 text-center space-y-3">
                  <p className="text-xs font-mono text-muted-foreground">
                    No results for &ldquo;{query}&rdquo;
                  </p>
                  <button
                    type="button"
                    onClick={handleNewChatWithQuery}
                    className="inline-flex items-center gap-2 px-3 py-1.5 border-2 border-border bg-primary text-primary-foreground font-mono text-xs font-bold hover:shadow-[2px_2px_0_0_var(--border)] transition-all"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>Start a new chat about this</span>
                  </button>
                </div>
              )}

              {/* Recent searches (shown on empty query) */}
              {!query.trim() && recents.length > 0 && (
                <Command.Group
                  heading={
                    <span className="block px-2 py-1 text-[11px] font-mono font-bold uppercase tracking-wider text-muted-foreground">
                      Recent
                    </span>
                  }
                >
                  {recents.map((item) => (
                    <Command.Item
                      key={`recent-${item.id}-${item.href}`}
                      onSelect={() => handleSelectRecent(item)}
                      className="group flex h-10 min-h-[40px] items-center gap-3 px-3 py-1.5 cursor-pointer text-xs font-sans text-foreground data-[selected=true]:bg-[#FF4B1F] data-[selected=true]:text-[#0B0B0C] data-[selected=true]:border-l-4 data-[selected=true]:border-[#0B0B0C] border-l-4 border-transparent select-none"
                    >
                      <Clock className="h-4 w-4 shrink-0 text-muted-foreground group-data-[selected=true]:text-[#0B0B0C]" />
                      <span className="truncate flex-1 font-medium">{item.title}</span>
                      {item.platform && (
                        <span className="shrink-0 text-[10px] font-mono uppercase px-1.5 py-0.5 border border-current">
                          {item.platform}
                        </span>
                      )}
                    </Command.Item>
                  ))}
                </Command.Group>
              )}

              {/* Drafts */}
              {draftResults.length > 0 && (
                <Command.Group
                  heading={
                    <span className="block px-2 py-1 text-[11px] font-mono font-bold uppercase tracking-wider text-muted-foreground">
                      Drafts
                    </span>
                  }
                >
                  {draftResults.map((item) => (
                    <Command.Item
                      key={`draft-${item.id}`}
                      onSelect={() => handleSelectDraft(item)}
                      className="group flex h-10 min-h-[40px] items-center gap-3 px-3 py-1.5 cursor-pointer text-xs font-sans text-foreground data-[selected=true]:bg-[#FF4B1F] data-[selected=true]:text-[#0B0B0C] data-[selected=true]:border-l-4 data-[selected=true]:border-[#0B0B0C] border-l-4 border-transparent select-none"
                    >
                      <FileText className="h-4 w-4 shrink-0 text-muted-foreground group-data-[selected=true]:text-[#0B0B0C]" />
                      <span className="truncate flex-1 font-medium">{item.title}</span>
                      {item.platform && (
                        <span className="shrink-0 text-[10px] font-mono uppercase px-1.5 py-0.5 border border-current">
                          {item.platform}
                        </span>
                      )}
                      {item.status && (
                        <span className="shrink-0 text-[10px] font-mono uppercase px-1.5 py-0.5 border border-current">
                          {item.status}
                        </span>
                      )}
                    </Command.Item>
                  ))}
                </Command.Group>
              )}

              {/* Ideas */}
              {ideaResults.length > 0 && (
                <Command.Group
                  heading={
                    <span className="block px-2 py-1 text-[11px] font-mono font-bold uppercase tracking-wider text-muted-foreground">
                      Ideas
                    </span>
                  }
                >
                  {ideaResults.map((item) => (
                    <Command.Item
                      key={`idea-${item.id}`}
                      onSelect={() => handleSelectIdea(item)}
                      className="group flex h-10 min-h-[40px] items-center gap-3 px-3 py-1.5 cursor-pointer text-xs font-sans text-foreground data-[selected=true]:bg-[#FF4B1F] data-[selected=true]:text-[#0B0B0C] data-[selected=true]:border-l-4 data-[selected=true]:border-[#0B0B0C] border-l-4 border-transparent select-none"
                    >
                      <Lightbulb className="h-4 w-4 shrink-0 text-muted-foreground group-data-[selected=true]:text-[#0B0B0C]" />
                      <span className="truncate flex-1 font-medium">{item.title}</span>
                      {item.topic && (
                        <span className="shrink-0 text-[10px] font-mono px-1.5 py-0.5 text-muted-foreground group-data-[selected=true]:text-[#0B0B0C]">
                          {item.topic}
                        </span>
                      )}
                    </Command.Item>
                  ))}
                </Command.Group>
              )}

              {/* Published */}
              {publishedResults.length > 0 && (
                <Command.Group
                  heading={
                    <span className="block px-2 py-1 text-[11px] font-mono font-bold uppercase tracking-wider text-muted-foreground">
                      Published
                    </span>
                  }
                >
                  {publishedResults.map((item) => (
                    <Command.Item
                      key={`pub-${item.id}`}
                      onSelect={() => handleSelectPublished(item)}
                      className="group flex h-10 min-h-[40px] items-center gap-3 px-3 py-1.5 cursor-pointer text-xs font-sans text-foreground data-[selected=true]:bg-[#FF4B1F] data-[selected=true]:text-[#0B0B0C] data-[selected=true]:border-l-4 data-[selected=true]:border-[#0B0B0C] border-l-4 border-transparent select-none"
                    >
                      <History className="h-4 w-4 shrink-0 text-muted-foreground group-data-[selected=true]:text-[#0B0B0C]" />
                      <span className="truncate flex-1 font-medium">{item.title}</span>
                      {item.platform && (
                        <span className="shrink-0 text-[10px] font-mono uppercase px-1.5 py-0.5 border border-current">
                          {item.platform}
                        </span>
                      )}
                    </Command.Item>
                  ))}
                </Command.Group>
              )}

              {/* Pages */}
              <Command.Group
                heading={
                  <span className="block px-2 py-1 text-[11px] font-mono font-bold uppercase tracking-wider text-muted-foreground">
                    Pages
                  </span>
                }
              >
                {[
                  { title: 'Overview', href: '/overview', icon: Home },
                  { title: 'Chat', href: '/chat', icon: MessageSquare },
                  { title: 'Ideas', href: '/ideas', icon: Lightbulb },
                  { title: 'Drafts', href: '/drafts', icon: FileText },
                  { title: 'Calendar', href: '/calendar', icon: CalendarDays },
                  { title: 'Kanban', href: '/kanban', icon: Kanban },
                  { title: 'History', href: '/history', icon: History },
                  { title: 'Settings', href: '/settings', icon: Settings },
                ]
                  .filter((p) =>
                    !query.trim() || p.title.toLowerCase().includes(query.trim().toLowerCase())
                  )
                  .map((page) => {
                    const PageIcon = page.icon;
                    return (
                      <Command.Item
                        key={page.href}
                        onSelect={() => handleSelectPage(page.title, page.href)}
                        className="group flex h-10 min-h-[40px] items-center gap-3 px-3 py-1.5 cursor-pointer text-xs font-sans text-foreground data-[selected=true]:bg-[#FF4B1F] data-[selected=true]:text-[#0B0B0C] data-[selected=true]:border-l-4 data-[selected=true]:border-[#0B0B0C] border-l-4 border-transparent select-none"
                      >
                        <PageIcon className="h-4 w-4 shrink-0 text-muted-foreground group-data-[selected=true]:text-[#0B0B0C]" />
                        <span className="truncate flex-1 font-medium">{page.title}</span>
                        <ArrowRight className="h-3.5 w-3.5 opacity-0 group-data-[selected=true]:opacity-100 transition-opacity" />
                      </Command.Item>
                    );
                  })}
              </Command.Group>

              {/* Actions */}
              <Command.Group
                heading={
                  <span className="block px-2 py-1 text-[11px] font-mono font-bold uppercase tracking-wider text-muted-foreground">
                    Actions
                  </span>
                }
              >
                {[
                  {
                    title: 'New chat',
                    action: () => {
                      close();
                      router.push('/chat?new=true');
                    },
                    icon: Plus,
                  },
                  {
                    title: 'New manual post',
                    action: () => {
                      close();
                      router.push('/drafts?new=true');
                    },
                    icon: FileText,
                  },
                  {
                    title: 'Open AI providers settings',
                    action: () => {
                      close();
                      router.push('/settings?tab=ai');
                    },
                    icon: Sparkles,
                  },
                  {
                    title: isDark ? 'Toggle light theme' : 'Toggle dark theme',
                    action: () => {
                      setTheme(isDark ? 'light' : 'dark');
                      close();
                    },
                    icon: isDark ? Sun : Moon,
                  },
                ]
                  .filter((a) =>
                    !query.trim() || a.title.toLowerCase().includes(query.trim().toLowerCase())
                  )
                  .map((act) => {
                    const ActionIcon = act.icon;
                    return (
                      <Command.Item
                        key={act.title}
                        onSelect={act.action}
                        className="group flex h-10 min-h-[40px] items-center gap-3 px-3 py-1.5 cursor-pointer text-xs font-sans text-foreground data-[selected=true]:bg-[#FF4B1F] data-[selected=true]:text-[#0B0B0C] data-[selected=true]:border-l-4 data-[selected=true]:border-[#0B0B0C] border-l-4 border-transparent select-none"
                      >
                        <ActionIcon className="h-4 w-4 shrink-0 text-muted-foreground group-data-[selected=true]:text-[#0B0B0C]" />
                        <span className="truncate flex-1 font-medium">{act.title}</span>
                        <ArrowRight className="h-3.5 w-3.5 opacity-0 group-data-[selected=true]:opacity-100 transition-opacity" />
                      </Command.Item>
                    );
                  })}
              </Command.Group>
            </Command.List>
          </Command>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
