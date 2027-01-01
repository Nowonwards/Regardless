'use client';

import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { StorageView } from '@/components/storage/StorageView';

function StoragePageInner() {
  const searchParams = useSearchParams();
  const setupParam = searchParams.get('setup') === '1';

  return <StorageView openSetupInitially={setupParam} />;
}

export default function StoragePage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-64 w-full items-center justify-center border-2 border-border bg-card font-mono text-xs text-muted-foreground gap-2">
          <Loader2 className="h-4 w-4 animate-spin text-foreground" />
          <span>Loading Storage...</span>
        </div>
      }
    >
      <StoragePageInner />
    </Suspense>
  );
}
