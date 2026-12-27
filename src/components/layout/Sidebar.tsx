'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Home,
  MessageSquare,
  Lightbulb,
  FileText,
  CalendarDays,
  Kanban,
  History,
  HardDrive,
  Settings,
  ChevronLeft,
  ChevronRight,
  Sun,
  Moon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useTheme } from '@/components/theme-provider';
import { Logo } from './Logo';
import { cn } from '@/lib/utils';

const NAV_ITEMS = [
  { href: '/overview', label: 'Overview', icon: Home },
  { href: '/chat', label: 'Chat', icon: MessageSquare },
  { href: '/ideas', label: 'Ideas', icon: Lightbulb },
  { href: '/drafts', label: 'Drafts', icon: FileText },
  { href: '/calendar', label: 'Calendar', icon: CalendarDays },
  { href: '/kanban', label: 'Kanban', icon: Kanban },
  { href: '/history', label: 'History', icon: History },
  { href: '/storage', label: 'Storage', icon: HardDrive },
  { href: '/settings', label: 'Settings', icon: Settings },
];

interface SidebarProps {
  collapsed?: boolean;
  onToggleCollapse: () => void;
  isMobile?: boolean;
  onCloseMobile?: () => void;
}

export function Sidebar({ collapsed = false, onToggleCollapse, isMobile = false, onCloseMobile }: SidebarProps) {
  const pathname = usePathname();
  const { setTheme, isDark } = useTheme();

  return (
    <aside
      data-sidebar="true"
      className={cn(
        'sidebar-component fixed left-0 top-0 z-40 h-screen bg-sidebar text-sidebar-foreground border-r border-border transition-all duration-100 flex flex-col',
        isMobile ? 'w-64 z-50' : collapsed ? 'w-16 hidden lg:flex' : 'w-64 hidden lg:flex'
      )}
    >
      {/* Sidebar Header with Logo */}
      <div className={cn('flex items-center h-16 px-3.5 border-b border-border bg-sidebar', collapsed && !isMobile ? 'justify-center' : 'justify-between')}>
        <Link href="/" className="flex items-center gap-2 group py-1 text-sidebar-foreground" aria-label="Regardless home">
          <Logo size={28} showWordmark={!collapsed || isMobile} className="text-sidebar-foreground" wordmarkClassName="text-sidebar-foreground" />
        </Link>
        {isMobile && (
          <Button
            variant="ghost"
            size="icon"
            onClick={onCloseMobile}
            className="h-7 w-7 shrink-0 text-sidebar-muted hover:text-sidebar-foreground rounded-none border border-transparent hover:border-sidebar-border hover:bg-sidebar-surface"
            aria-label="Close sidebar"
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
        )}
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 p-2 space-y-1.5 overflow-y-auto" aria-label="Main navigation">
        {NAV_ITEMS.map((item) => {
          const isActive = pathname === item.href || pathname.startsWith(item.href + '/');
          const Icon = item.icon;

          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={isMobile ? onCloseMobile : undefined}
              className={cn(
                'relative flex items-center gap-3 rounded-none px-3 py-2 text-xs font-mono font-bold uppercase tracking-wider transition-none border',
                isActive
                  ? 'bg-primary text-primary-foreground border-border shadow-[2px_2px_0_0_var(--sidebar-active-shadow)]'
                  : 'text-sidebar-foreground/80 hover:bg-sidebar-surface hover:text-sidebar-foreground border-transparent hover:border-sidebar-border',
                collapsed && !isMobile && 'justify-center px-2'
              )}
              title={collapsed && !isMobile ? item.label : undefined}
              aria-current={isActive ? 'page' : undefined}
            >
              <Icon className={cn('h-4 w-4 shrink-0', isActive ? 'text-primary-foreground' : 'text-sidebar-muted')} strokeWidth={2} aria-hidden="true" />
              {(!collapsed || isMobile) && <span className="truncate">{item.label}</span>}
            </Link>
          );
        })}
      </nav>

      {/* Footer / Collapse Control & Appearance Toggle */}
      <div className="p-3 border-t border-border bg-sidebar">
        {!collapsed || isMobile ? (
          <div className="space-y-3">
            {!isMobile && (
              <button
                type="button"
                onClick={onToggleCollapse}
                aria-label="Collapse sidebar"
                title="Collapse sidebar"
                className="h-8 w-full px-2.5 rounded-none border border-sidebar-border bg-sidebar-surface text-sidebar-muted hover:text-sidebar-foreground hover:border-sidebar-foreground/50 font-mono text-[10px] font-bold uppercase tracking-wider flex items-center justify-between transition-colors"
              >
                <span>Collapse</span>
                <ChevronLeft className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
              </button>
            )}
            <div className="space-y-1.5">
              <p className="px-1 text-[10px] font-mono font-bold tracking-wider uppercase text-sidebar-muted">Appearance</p>
              <div className="grid grid-cols-2 gap-1 rounded-none bg-sidebar-surface p-1 border border-sidebar-border">
                <button
                  type="button"
                  className={cn(
                    'h-7 text-xs rounded-none border font-mono font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 transition-none',
                    isDark ? 'bg-primary text-primary-foreground border-border' : 'bg-transparent text-sidebar-muted border-transparent hover:text-sidebar-foreground'
                  )}
                  onClick={() => setTheme('dark')}
                  aria-pressed={isDark}
                >
                  <Moon className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                  <span>Dark</span>
                </button>
                <button
                  type="button"
                  className={cn(
                    'h-7 text-xs rounded-none border font-mono font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 transition-none',
                    !isDark ? 'bg-primary text-primary-foreground border-border' : 'bg-transparent text-sidebar-muted border-transparent hover:text-sidebar-foreground'
                  )}
                  onClick={() => setTheme('light')}
                  aria-pressed={!isDark}
                >
                  <Sun className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                  <span>Light</span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-2">
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-label="Expand sidebar"
              title="Expand sidebar"
              className="h-8 w-8 rounded-none border border-sidebar-border bg-sidebar-surface flex items-center justify-center text-sidebar-muted hover:text-sidebar-foreground hover:border-sidebar-foreground/50 transition-colors"
            >
              <ChevronRight className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="h-8 w-8 rounded-none border border-sidebar-border bg-sidebar-surface flex items-center justify-center text-sidebar-foreground hover:bg-primary hover:text-primary-foreground transition-colors"
              onClick={() => setTheme(isDark ? 'light' : 'dark')}
              aria-label="Toggle theme"
              title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              {isDark ? <Sun className="h-4 w-4" aria-hidden="true" /> : <Moon className="h-4 w-4" aria-hidden="true" />}
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}
