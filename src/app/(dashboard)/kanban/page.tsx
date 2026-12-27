'use client';

import { useState, useEffect } from 'react';
import { KanbanBoard } from '@/components/kanban/KanbanBoard';
import { PageHeader } from '@/components/layout/PageHeader';
import { useToast } from '@/hooks/use-toast';
import { PostWithRelations, PostStatus } from '@/types';
import { useRouter } from 'next/navigation';

export default function KanbanPage() {
  const router = useRouter();
  const { toast } = useToast();
  const [posts, setPosts] = useState<PostWithRelations[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    fetchKanbanPosts();
  }, []);

  const fetchKanbanPosts = async () => {
    setIsLoading(true);
    try {
      const res = await fetch('/api/kanban');
      const data = await res.json();
      if (data.columns) {
        // Flatten columns into posts array
        const allPosts = data.columns.flatMap((col: any) => col.posts);
        setPosts(allPosts);
      }
    } catch (error) {
      console.error('Failed to fetch kanban posts:', error);
      toast({
        title: 'Failed to load Kanban board',
        description: 'Please refresh the page to try again.',
        variant: 'destructive',
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handlePostClick = (post: PostWithRelations) => {
    router.push(`/drafts?post=${post.id}`);
  };

  const handleMovePost = async (postId: string, newStatus: PostStatus) => {
    const previousPosts = posts;
    const target = posts.find((p) => p.id === postId);
    if (!target || target.status === newStatus) return;

    // Optimistic update so dragged cards stay in their target column immediately
    setPosts((prev) =>
      prev.map((p) => (p.id === postId ? { ...p, status: newStatus, updatedAt: new Date() } : p))
    );

    try {
      const res = await fetch('/api/kanban', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ postId, newStatus }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData?.error || 'Could not update post status');
      }
      const data = await res.json();
      if (data.post) {
        setPosts((prev) =>
          prev.map((p) => (p.id === postId ? data.post : p))
        );
      }
    } catch (error: any) {
      console.error('Failed to move post:', error);
      setPosts(previousPosts);
      toast({
        title: 'Move failed',
        description: error?.message || 'Reverted card to its previous column.',
        variant: 'destructive',
      });
    }
  };

  const handleCreatePost = (_status: PostStatus) => {
    router.push('/chat');
  };

  return (
    <div className="h-full min-h-0 flex flex-col gap-3 overflow-hidden">
      <PageHeader
        title="Kanban"
        description="Drag and move posts across production stages"
      />
      <div className="flex-1 min-h-0 flex flex-col">
        {isLoading ? (
          <div
            className="flex gap-3 overflow-x-auto pb-4 animate-pulse"
            aria-busy="true"
            aria-label="Loading kanban board"
          >
            {[1, 2, 3, 4].map((col) => (
              <div
                key={col}
                className="min-w-[280px] h-96 border-2 border-border bg-card p-3 space-y-2.5"
              >
                <div className="h-6 w-28 bg-muted border border-border" />
                <div className="h-20 bg-muted/70 border border-border" />
                <div className="h-20 bg-muted/70 border border-border" />
              </div>
            ))}
          </div>
        ) : (
          <KanbanBoard
            posts={posts}
            onPostClick={handlePostClick}
            onMovePost={handleMovePost}
            onCreatePost={handleCreatePost}
          />
        )}
      </div>
    </div>
  );
}
