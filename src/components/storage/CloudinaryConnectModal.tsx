'use client';

import { X, Cloud } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { CloudinarySetupCard, CloudinaryStatusInfo } from './CloudinarySetupCard';

interface CloudinaryConnectModalProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  description?: string;
  onConnected?: (status: CloudinaryStatusInfo) => void;
}

export function CloudinaryConnectModal({
  open,
  onClose,
  title = 'Connect Storage for Visual Posts',
  description = 'Text-only posts work immediately, while slides, images, and reels require Cloudinary or Google Drive (or connect both for automatic overflow fallback).',
  onConnected,
}: CloudinaryConnectModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className="w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-background border-2 border-border shadow-[6px_6px_0_0_var(--border)] p-5 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b-2 border-border pb-3">
          <div className="flex items-start gap-2.5">
            <Cloud className="h-5 w-5 text-primary shrink-0 mt-0.5" />
            <div>
              <h2 className="font-sans font-extrabold text-lg text-foreground leading-tight">
                {title}
              </h2>
              <p className="font-mono text-xs text-muted-foreground mt-1 leading-relaxed">
                {description}
              </p>
            </div>
          </div>

          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onClose}
            aria-label="Close Cloudinary setup dialog"
            className="h-8 w-8 rounded-none border-2 border-border shrink-0"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>

        <CloudinarySetupCard
          compact
          onStatusChange={(next) => {
            if (next.connected) {
              onConnected?.(next);
            }
          }}
        />
      </div>
    </div>
  );
}
