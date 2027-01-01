'use client';

import { useState, useEffect, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { DraftsList } from '@/components/drafts/DraftsList';
import { PageHeader } from '@/components/layout/PageHeader';
import { Badge } from '@/components/ui/badge';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { useToast } from '@/hooks/use-toast';
import { PostWithRelations } from '@/types';

interface PostWithRelationsExtended extends PostWithRelations {
  ideaTitle?: string;
}

function DraftsPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { toast } = useToast();
  const initialPostId = searchParams.get('post') || searchParams.get('id');
  const shouldCreateNew = searchParams.get('new') === 'true';

  const [posts, setPosts] = useState<PostWithRelationsExtended[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    if (shouldCreateNew) {
      router.replace('/chat?tab=manual');
    }
  }, [shouldCreateNew, router]);

  useEffect(() => {
    fetchDrafts();
  }, []);

  const fetchDrafts = async () => {
    setIsLoading(true);
    try {
      const res = await fetch('/api/drafts');
      if (!res.ok) {
        throw new Error('Failed to load drafts');
      }
      const data = await res.json();
      if (data.posts) {
        setPosts(data.posts);
      }
    } catch (error) {
      console.error('Failed to fetch drafts:', error);
      toast({
        title: 'Failed to load drafts',
        description: 'Please refresh the page to try again.',
        variant: 'destructive',
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handleRevise = async (postId: string, feedback: string): Promise<void> => {
    try {
      const res = await fetch('/api/drafts', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ postId, action: 'revise', feedback }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.post) {
        setPosts((prev) =>
          prev.map((p) => (p.id === postId ? data.post : p))
        );
        toast({
          title: 'Revision applied',
          description: 'Updated draft copy and synced slide visuals.',
        });
      } else {
        toast({
          title: 'Revision failed',
          description: data?.error || 'Could not revise this draft.',
          variant: 'destructive',
        });
      }
    } catch (error) {
      console.error('Revision failed:', error);
      toast({
        title: 'Revision error',
        description: 'An unexpected network error occurred while revising.',
        variant: 'destructive',
      });
    }
  };

  const handleApprove = async (postId: string) => {
    try {
      const res = await fetch('/api/drafts', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ postId, action: 'approve' }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.post) {
        setPosts((prev) =>
          prev.map((p) => (p.id === postId ? data.post : p))
        );
        toast({ title: 'Draft approved', description: 'Ready to schedule or publish.' });
      } else {
        toast({
          title: 'Approval failed',
          description: data?.error || 'Could not approve this draft.',
          variant: 'destructive',
        });
      }
    } catch (error) {
      console.error('Approval failed:', error);
      toast({
        title: 'Approval error',
        description: 'An unexpected network error occurred while approving.',
        variant: 'destructive',
      });
    }
  };

  const handleSchedule = async (postId: string, date: Date) => {
    try {
      const res = await fetch('/api/drafts', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ postId, action: 'schedule', scheduledAt: date.toISOString() }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.post) {
        setPosts((prev) =>
          prev.map((p) => (p.id === postId ? data.post : p))
        );
        toast({ title: 'Draft scheduled', description: 'Added to your publishing calendar.' });
      } else {
        toast({
          title: 'Scheduling failed',
          description: data?.error || 'Could not schedule this draft.',
          variant: 'destructive',
        });
      }
    } catch (error) {
      console.error('Scheduling failed:', error);
      toast({
        title: 'Scheduling error',
        description: 'An unexpected network error occurred while scheduling.',
        variant: 'destructive',
      });
    }
  };

  const handlePublish = async (postId: string) => {
    try {
      const res = await fetch('/api/drafts', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ postId, action: 'publish' }),
      });
      const data = await res.json();
      if (data.success && data.post?.status === 'POSTED') {
        setPosts((prev) => prev.filter((p) => p.id !== postId));
        toast({ title: 'Published', description: 'Post moved to History.' });
      } else if (data.post) {
        setPosts((prev) =>
          prev.map((p) => (p.id === postId ? data.post : p))
        );
      }
      if (!data.success && data.error) {
        toast({
          title: 'Publishing Failed',
          description: data.error,
          variant: 'destructive',
        });
      }
    } catch (error) {
      console.error('Publishing failed:', error);
      toast({
        title: 'Publishing Error',
        description: 'An unexpected network error occurred while publishing.',
        variant: 'destructive',
      });
    }
  };

  const handleDelete = (postId: string) => {
    setPendingDeleteId(postId);
  };

  const confirmDelete = async () => {
    if (!pendingDeleteId) return;
    setIsDeleting(true);
    try {
      const res = await fetch(`/api/drafts?postId=${encodeURIComponent(pendingDeleteId)}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        setPosts((prev) => prev.filter((p) => p.id !== pendingDeleteId));
        toast({ title: 'Draft deleted' });
      } else {
        const errData = await res.json().catch(() => ({}));
        toast({
          title: 'Delete failed',
          description: errData?.error || 'Could not delete this draft.',
          variant: 'destructive',
        });
      }
    } catch (error) {
      console.error('Delete failed:', error);
      toast({
        title: 'Delete error',
        description: 'An unexpected network error occurred while deleting.',
        variant: 'destructive',
      });
    } finally {
      setIsDeleting(false);
      setPendingDeleteId(null);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Drafts"
        description="Review, revise, and approve your post drafts"
        badge={
          !isLoading ? (
            <Badge variant="outline" className="font-mono text-xs tabular-nums">
              {posts.length} active
            </Badge>
          ) : undefined
        }
      />

      {isLoading ? (
        <div
          className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 animate-pulse"
          aria-busy="true"
          aria-label="Loading drafts"
        >
          {[1, 2, 3].map((idx) => (
            <div key={idx} className="h-72 border-2 border-border bg-card p-4 space-y-3">
              <div className="h-40 border border-border bg-muted" />
              <div className="h-4 w-3/4 bg-muted" />
              <div className="h-3 w-1/2 bg-muted" />
            </div>
          ))}
        </div>
      ) : (
        <DraftsList
          posts={posts}
          initialPostId={initialPostId}
          onRevise={handleRevise}
          onApprove={handleApprove}
          onSchedule={handleSchedule}
          onPublish={handlePublish}
          onDelete={handleDelete}
          onCreateNew={() => router.push('/chat?tab=manual')}
        />
      )}

      <ConfirmDialog
        open={Boolean(pendingDeleteId)}
        onOpenChange={(open) => {
          if (!open && !isDeleting) setPendingDeleteId(null);
        }}
        title="Delete draft?"
        description="This permanently removes the draft and cannot be undone."
        confirmLabel="Delete draft"
        variant="destructive"
        isLoading={isDeleting}
        onConfirm={confirmDelete}
      />
    </div>
  );
}

export default function DraftsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-64 w-full items-center justify-center border-2 border-border bg-card font-mono text-xs text-muted-foreground gap-2">
          <Loader2 className="h-4 w-4 animate-spin text-foreground" />
          <span>Loading Drafts...</span>
        </div>
      }
    >
      <DraftsPageContent />
    </Suspense>
  );
}
