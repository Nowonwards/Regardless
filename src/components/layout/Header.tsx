'use client';

import {
  Bell,
  Menu,
  Search,
  CheckCheck,
  Rocket,
  AlertTriangle,
  CalendarDays,
  Info,
  Check,
} from 'lucide-react';
import { useState, useRef, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { SignInButton, SignUpButton, Show, UserButton } from '@clerk/nextjs';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import { useCommandPalette } from '@/components/command-palette/use-command-palette';

interface NotificationItem {
  id: string;
  title: string;
  message: string;
  type: string;
  platform: string | null;
  postId: string | null;
  read: boolean;
  createdAt: string;
}

interface HeaderProps {
  user?: { name?: string | null; email?: string | null; image?: string | null } | null;
  onMenuClick: () => void;
  sidebarCollapsed: boolean;
}

function formatTimeAgo(dateString: string): string {
  const date = new Date(dateString);
  const now = new Date();
  const diffInSeconds = Math.floor((now.getTime() - date.getTime()) / 1000);

  if (diffInSeconds < 60) return 'Just now';
  if (diffInSeconds < 3600) return `${Math.floor(diffInSeconds / 60)}m ago`;
  if (diffInSeconds < 86400) return `${Math.floor(diffInSeconds / 3600)}h ago`;
  if (diffInSeconds < 604800) return `${Math.floor(diffInSeconds / 86400)}d ago`;
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function Header({ onMenuClick, sidebarCollapsed }: HeaderProps) {
  const router = useRouter();
  const { open: openPalette, setTriggerRef } = useCommandPalette();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [mounted, setMounted] = useState(false);
  const [isMac, setIsMac] = useState(true);

  useEffect(() => {
    setMounted(true);
    if (typeof window !== 'undefined') {
      const platform = (navigator as any)?.userAgentData?.platform || navigator?.platform || '';
      setIsMac(/Mac|iPhone|iPod|iPad/i.test(platform));
    }
    setTriggerRef(triggerRef);
  }, [setTriggerRef]);

  // Notification state
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [popoverOpen, setPopoverOpen] = useState(false);

  const fetchNotifications = async (signal?: AbortSignal): Promise<boolean> => {
    try {
      const res = await fetch('/api/notifications', { signal });
      if (res.ok) {
        const data = await res.json();
        setNotifications(data.notifications || []);
        setUnreadCount(data.unreadCount || 0);
        return true;
      }
      return false;
    } catch (err: any) {
      if (err?.name === 'AbortError') return true;
      console.error('Failed to fetch notifications:', err);
      return false;
    }
  };

  useEffect(() => {
    const controller = new AbortController();
    let timerId: ReturnType<typeof setTimeout> | null = null;
    let failureCount = 0;

    const scheduleNext = (delayMs: number) => {
      if (timerId) clearTimeout(timerId);
      timerId = setTimeout(async () => {
        if (controller.signal.aborted) return;
        if (document.visibilityState !== 'visible') {
          scheduleNext(15000);
          return;
        }
        const ok = await fetchNotifications(controller.signal);
        failureCount = ok ? 0 : Math.min(failureCount + 1, 4);
        const nextDelay = Math.min(15000 * Math.pow(2, failureCount), 120000);
        scheduleNext(nextDelay);
      }, delayMs);
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        fetchNotifications(controller.signal).then((ok) => {
          failureCount = ok ? 0 : Math.min(failureCount + 1, 4);
        });
      }
    };

    fetchNotifications(controller.signal);
    scheduleNext(15000);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      controller.abort();
      if (timerId) clearTimeout(timerId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  const handleMarkAsRead = async (id: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    try {
      await fetch('/api/notifications', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ notificationId: id }),
      });
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, read: true } : n))
      );
      setUnreadCount((prev) => Math.max(0, prev - 1));
    } catch (err) {
      console.error('Failed to mark read:', err);
    }
  };

  const handleMarkAllAsRead = async () => {
    try {
      await fetch('/api/notifications', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ markAll: true }),
      });
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
      setUnreadCount(0);
    } catch (err) {
      console.error('Failed to mark all read:', err);
    }
  };

  const handleNotificationClick = (item: NotificationItem) => {
    if (!item.read) {
      handleMarkAsRead(item.id);
    }
    setPopoverOpen(false);
    if (item.type === 'POST_PUBLISHED') {
      router.push('/history');
    } else if (item.type === 'POST_SCHEDULED') {
      router.push('/calendar');
    } else {
      router.push('/drafts');
    }
  };

  const getNotificationIcon = (type: string) => {
    switch (type) {
      case 'POST_PUBLISHED':
        return (
          <div className="p-1.5 rounded-none border border-border bg-foreground text-background shrink-0">
            <Rocket className="h-4 w-4" />
          </div>
        );
      case 'POST_FAILED':
        return (
          <div className="p-1.5 rounded-none border border-border bg-destructive text-destructive-foreground shrink-0">
            <AlertTriangle className="h-4 w-4" />
          </div>
        );
      case 'POST_SCHEDULED':
        return (
          <div className="p-1.5 rounded-none border border-border bg-primary text-primary-foreground shrink-0">
            <CalendarDays className="h-4 w-4" />
          </div>
        );
      default:
        return (
          <div className="p-1.5 rounded-none border border-border bg-muted text-foreground shrink-0">
            <Info className="h-4 w-4" />
          </div>
        );
    }
  };

  return (
    <header
      className={cn(
        'fixed top-0 right-0 z-30 h-16 bg-background border-b border-border transition-all duration-100 left-0',
        sidebarCollapsed ? 'lg:left-16' : 'lg:left-64'
      )}
    >
      <div className="flex items-center justify-between h-full px-4 sm:px-6 gap-3">
        <div className="flex items-center gap-3 flex-1 max-w-[380px]">
          <Button
            variant="ghost"
            size="icon"
            onClick={onMenuClick}
            className="lg:hidden rounded-none border border-border bg-card shrink-0"
            aria-label="Open navigation menu"
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
          </Button>

          <button
            ref={triggerRef}
            type="button"
            onClick={openPalette}
            aria-label="Search"
            aria-keyshortcuts="Meta+K Control+K"
            className="flex h-[38px] w-full max-w-[380px] items-center gap-2 border-2 border-border bg-card px-2.5 py-1.5 text-xs text-muted-foreground transition-none hover:bg-muted focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2 overflow-hidden max-[760px]:w-[38px] max-[760px]:h-[38px] max-[760px]:p-0 max-[760px]:justify-center shrink-0 cursor-pointer"
          >
            <Search className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span className="truncate flex-1 text-left min-w-0 font-sans max-[760px]:hidden">
              Search drafts, ideas, posts
            </span>
            <kbd className="shrink-0 font-mono text-[11px] border-[1.5px] border-border px-1.5 py-0 text-foreground ml-auto max-[760px]:hidden">
              {mounted ? (isMac ? '⌘K' : 'Ctrl K') : '⌘K'}
            </kbd>
          </button>
        </div>

        <div className="flex items-center gap-3 ml-auto">
          {/* Notifications Popover */}
          <Popover open={popoverOpen} onOpenChange={setPopoverOpen}>
            <PopoverTrigger asChild>
              <Button
                variant="outline"
                size="icon"
                className="relative rounded-none border border-border bg-card hover:bg-muted shadow-none active:translate-x-0 active:translate-y-0"
                aria-label="View notifications"
              >
                <Bell className="h-4 w-4 text-foreground" aria-hidden="true" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 flex h-4 min-w-4 px-1 items-center justify-center rounded-none bg-primary text-[10px] font-mono font-bold text-primary-foreground border border-border">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </Button>
            </PopoverTrigger>
            <PopoverContent
              className="w-80 sm:w-96 max-w-[calc(100vw-2rem)] max-h-[min(460px,calc(100vh-5rem))] flex flex-col overflow-hidden p-0 rounded-none border border-border bg-card shadow-[6px_6px_0_0_var(--border)]"
              align="end"
            >
              <div className="shrink-0 p-3.5 border-b border-border flex items-center justify-between gap-2 bg-card">
                <div className="flex items-center gap-2">
                  <span className="font-extrabold text-sm uppercase font-mono tracking-wider">Notifications</span>
                  {unreadCount > 0 && (
                    <Badge variant="default" className="text-[10px] h-5 px-1.5 font-mono font-bold">
                      {unreadCount} NEW
                    </Badge>
                  )}
                </div>
                {unreadCount > 0 && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={handleMarkAllAsRead}
                    className="h-7 text-xs text-muted-foreground hover:text-foreground gap-1 px-2 font-mono uppercase"
                  >
                    <CheckCheck className="h-3.5 w-3.5" />
                    Mark all read
                  </Button>
                )}
              </div>

              <div
                data-testid="notifications-scroll-container"
                className="flex-1 min-h-0 max-h-[380px] overflow-y-auto overflow-x-hidden overscroll-contain"
              >
                {notifications.length === 0 ? (
                  <div className="p-8 text-center space-y-2">
                    <div className="mx-auto w-10 h-10 rounded-none border border-border bg-muted flex items-center justify-center text-muted-foreground">
                      <Bell className="h-5 w-5" />
                    </div>
                    <p className="text-xs font-bold uppercase font-mono text-foreground">No notifications yet</p>
                    <p className="text-[11px] font-mono text-muted-foreground">
                      You will receive notifications whenever a post publishes, schedules, or requires attention.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-border">
                    {notifications.map((item) => (
                      <div
                        key={item.id}
                        onClick={() => handleNotificationClick(item)}
                        className={cn(
                          'p-3.5 flex items-start gap-3 w-full min-w-0 cursor-pointer hover:bg-muted relative group transition-none',
                          !item.read && 'bg-muted/40'
                        )}
                      >
                        {getNotificationIcon(item.type)}

                        <div className="flex-1 min-w-0 space-y-1">
                          <div className="flex items-start justify-between gap-2 min-w-0">
                            <p className={cn('text-xs line-clamp-1 min-w-0 flex-1 break-words', !item.read ? 'font-bold text-foreground font-sans' : 'font-medium text-foreground/80 font-sans')}>
                              {item.title}
                            </p>
                            <span className="text-[10px] font-mono text-muted-foreground shrink-0 whitespace-nowrap font-medium">
                              {formatTimeAgo(item.createdAt)}
                            </span>
                          </div>

                          <p className="text-[11px] text-muted-foreground line-clamp-2 leading-relaxed break-words">
                            {item.message}
                          </p>

                          {item.platform && (
                            <div className="pt-0.5">
                              <Badge variant="outline" className="text-[9px] h-4 uppercase font-bold px-1.5 py-0 tracking-wider">
                                {item.platform}
                              </Badge>
                            </div>
                          )}
                        </div>

                        {!item.read && (
                          <div className="flex flex-col items-center justify-center gap-1 shrink-0 self-center">
                            <span className="h-2 w-2 rounded-none bg-primary border border-border" />
                            <button
                              type="button"
                              onClick={(e) => handleMarkAsRead(item.id, e)}
                              title="Mark as read"
                              aria-label="Mark notification as read"
                              className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100 text-muted-foreground hover:text-foreground p-0.5 rounded-none"
                            >
                              <Check className="h-3 w-3" />
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </PopoverContent>
          </Popover>

          {/* Clerk Auth Controls */}
          <Show when="signed-out">
            <div className="flex items-center gap-2">
              <SignInButton mode="modal">
                <Button variant="outline" size="sm" className="rounded-none border border-border text-xs font-mono font-bold">
                  Sign In
                </Button>
              </SignInButton>
              <SignUpButton mode="modal">
                <Button size="sm" className="rounded-none bg-primary text-primary-foreground border border-border text-xs font-mono font-bold hover:opacity-90">
                  Sign Up
                </Button>
              </SignUpButton>
            </div>
          </Show>
          <Show when="signed-in">
            <UserButton
              appearance={{
                elements: {
                  avatarBox: 'h-8 w-8 rounded-none border border-border shadow-[2px_2px_0_0_var(--border)]',
                },
              }}
            />
          </Show>
        </div>
      </div>
    </header>
  );
}
