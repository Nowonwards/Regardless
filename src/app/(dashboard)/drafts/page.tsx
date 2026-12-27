'use client';

import { useState, useEffect } from 'react';
import { DraftsList } from '@/components/drafts/DraftsList';
import { PageHeader } from '@/components/layout/PageHeader';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import { PostWithRelations } from '@/types';

interface PostWithRelationsExtended extends PostWithRelations {
  ideaTitle?: string;
}

export default function DraftsPage() {
  const { toast } = useToast();
  const [posts, setPosts] = useState<PostWithRelationsExtended[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    fetchDrafts();
  }, []);

  const fetchDrafts = async () => {
    setIsLoading(true);
    try {
      const res = await fetch('/api/drafts');
      const data = await res.json();
      if (data.posts) {
        setPosts(data.posts);
      }
    } catch (error) {
      console.error('Failed to fetch drafts:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const handleRevise = async (postId: string, feedback: string) => {
    try {
      const res = await fetch('/api/drafts', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ postId, action: 'revise', feedback }),
      });
      if (res.ok) {
        const data = await res.json();
        setPosts((prev) =>
          prev.map((p) => (p.id === postId ? data.post : p))
        );
      }
    } catch (error) {
      console.error('Revision failed:', error);
    }
  };

  const handleApprove = async (postId: string) => {
    try {
      const res = await fetch('/api/drafts', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ postId, action: 'approve' }),
      });
      if (res.ok) {
        const data = await res.json();
        setPosts((prev) =>
          prev.map((p) => (p.id === postId ? data.post : p))
        );
      }
    } catch (error) {
      console.error('Approval failed:', error);
    }
  };

  const handleSchedule = async (postId: string, date: Date) => {
    try {
      const res = await fetch('/api/drafts', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ postId, action: 'schedule', scheduledAt: date.toISOString() }),
      });
      if (res.ok) {
        const data = await res.json();
        setPosts((prev) =>
          prev.map((p) => (p.id === postId ? data.post : p))
        );
      }
    } catch (error) {
      console.error('Scheduling failed:', error);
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
        // Post successfully published - remove from Drafts so it only shows in History
        setPosts((prev) => prev.filter((p) => p.id !== postId));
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

  const handleDelete = async (postId: string) => {
    if (!confirm('Are you sure you want to delete this draft?')) return;
    try {
      const res = await fetch(`/api/drafts?postId=${postId}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        setPosts((prev) => prev.filter((p) => p.id !== postId));
      }
    } catch (error) {
      console.error('Delete failed:', error);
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
          onRevise={handleRevise}
          onApprove={handleApprove}
          onSchedule={handleSchedule}
          onPublish={handlePublish}
          onDelete={handleDelete}
        />
      )}
    </div>
  );
}
