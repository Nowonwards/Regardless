'use client';

import { useState, useEffect, ReactNode } from 'react';
import Link from 'next/link';
import { Cloud, X } from 'lucide-react';
import { Sidebar } from './Sidebar';
import { Header } from './Header';
import { CommandPalette } from '@/components/command-palette/CommandPalette';
import { CloudinaryConnectModal } from '@/components/storage/CloudinaryConnectModal';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

interface AppLayoutProps {
  children: ReactNode;
  user?: { name?: string | null; email?: string | null; image?: string | null } | null;
}

const DISMISS_STORAGE_KEY = 'regardless:cloudinary-banner-dismissed';

export function AppLayout({ children, user }: AppLayoutProps) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [cloudinaryConnected, setCloudinaryConnected] = useState<boolean | null>(null);
  const [bannerDismissed, setBannerDismissed] = useState(true);
  const [connectModalOpen, setConnectModalOpen] = useState(false);
  const [modalReason, setModalReason] = useState<string | undefined>(undefined);

  useEffect(() => {
    if (!user) return;
    let active = true;
    const wasDismissed =
      typeof window !== 'undefined' &&
      window.sessionStorage.getItem(DISMISS_STORAGE_KEY) === '1';

    fetch('/api/settings/storage')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data?.storage) return;
        const connected = Boolean(data.storage.connected);
        setCloudinaryConnected(connected);
        setBannerDismissed(connected || wasDismissed);
      })
      .catch(() => {
        // Ignore non-fatal status check errors in layout
      });

    const handleRequireEvent = (event: Event) => {
      const detail = (event as CustomEvent<{ message?: string }>).detail;
      if (detail?.message) setModalReason(detail.message);
      setConnectModalOpen(true);
    };

    window.addEventListener('regardless:cloudinary-required', handleRequireEvent);
    return () => {
      active = false;
      window.removeEventListener('regardless:cloudinary-required', handleRequireEvent);
    };
  }, [user]);

  const handleDismissBanner = () => {
    setBannerDismissed(true);
    if (typeof window !== 'undefined') {
      window.sessionStorage.setItem(DISMISS_STORAGE_KEY, '1');
    }
  };

  return (
    <div className="h-screen w-full overflow-hidden bg-background text-foreground flex">
      <CommandPalette />
      <CloudinaryConnectModal
        open={connectModalOpen}
        onClose={() => {
          setConnectModalOpen(false);
          setModalReason(undefined);
        }}
        description={modalReason}
        onConnected={() => {
          setCloudinaryConnected(true);
          setBannerDismissed(true);
          setConnectModalOpen(false);
          setModalReason(undefined);
        }}
      />
      <Sidebar
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed(!sidebarCollapsed)}
      />

      <div
        className={cn(
          'flex-1 flex flex-col h-screen min-w-0 transition-all duration-100',
          'ml-0',
          sidebarCollapsed ? 'lg:ml-16' : 'lg:ml-64'
        )}
      >
        <Header
          user={user}
          onMenuClick={() => setMobileSidebarOpen(true)}
          sidebarCollapsed={sidebarCollapsed}
        />

        <main className="flex-1 min-h-0 overflow-hidden pt-16 flex flex-col bg-background">
          {user && cloudinaryConnected === false && !bannerDismissed && (
            <div className="border-b-2 border-border bg-card px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-xs font-mono">
                <Cloud className="h-4 w-4 text-primary shrink-0" />
                <span>
                  <strong>Connect Cloudinary or Google Drive</strong> to save generated slides, images, and reels.
                  Text-only posts work right away without it.
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    setModalReason(undefined);
                    setConnectModalOpen(true);
                  }}
                  className="h-7 px-3 rounded-none border-2 border-border bg-primary text-primary-foreground font-mono text-[11px] font-bold shadow-[2px_2px_0_0_var(--border)]"
                >
                  Connect Cloudinary
                </Button>
                <Link
                  href="/storage?setup=1"
                  className="font-mono text-[11px] font-bold underline hover:text-primary"
                >
                  Open Storage
                </Link>
                <button
                  type="button"
                  onClick={handleDismissBanner}
                  aria-label="Dismiss Cloudinary setup reminder"
                  className="p-1 text-muted-foreground hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}

          <div className="flex-1 min-h-0 flex flex-col p-3 sm:p-4 lg:p-5 max-w-7xl mx-auto w-full overflow-y-auto no-scrollbar">
            {children}
          </div>
        </main>
      </div>

      {mobileSidebarOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden bg-black/60 animate-in fade-in duration-100"
          onClick={() => setMobileSidebarOpen(false)}
        >
          <div onClick={(e) => e.stopPropagation()}>
            <Sidebar
              collapsed={false}
              isMobile={true}
              onCloseMobile={() => setMobileSidebarOpen(false)}
              onToggleCollapse={() => setMobileSidebarOpen(false)}
            />
          </div>
        </div>
      )}
    </div>
  );
}
