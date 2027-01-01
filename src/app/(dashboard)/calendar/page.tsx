'use client';

import { useEffect, useState, useRef, useCallback } from 'react';
import { addDays, subDays, isBefore, isAfter } from 'date-fns';
import { Plus } from 'lucide-react';
import { CalendarView } from '@/components/calendar/CalendarView';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/button';
import { Platform, PostWithRelations } from '@/types';
import { useRouter } from 'next/navigation';

export default function CalendarPage() {
  const router = useRouter();
  const [posts, setPosts] = useState<PostWithRelations[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const loadedRangeRef = useRef<{ start: Date; end: Date } | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const fetchCalendarPosts = useCallback(async (centerDate: Date, showSkeleton = false) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    if (showSkeleton) setIsLoading(true);
    try {
      const start = subDays(centerDate, 60);
      const end = addDays(centerDate, 60);

      const res = await fetch(
        `/api/calendar?start=${start.toISOString()}&end=${end.toISOString()}`,
        { signal: controller.signal }
      );
      if (!res.ok) return;
      const data = await res.json();
      if (data.posts) {
        setPosts(data.posts);
        loadedRangeRef.current = { start, end };
      }
    } catch (error: any) {
      if (error?.name !== 'AbortError') {
        console.error('Failed to fetch calendar posts:', error);
      }
    } finally {
      if (abortRef.current === controller) {
        setIsLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    fetchCalendarPosts(new Date(), true);
    return () => {
      abortRef.current?.abort();
    };
  }, [fetchCalendarPosts]);

  const handleDateChange = useCallback(
    (nextDate: Date) => {
      const range = loadedRangeRef.current;
      if (!range || isBefore(nextDate, addDays(range.start, 14)) || isAfter(nextDate, subDays(range.end, 14))) {
        fetchCalendarPosts(nextDate, false);
      }
    },
    [fetchCalendarPosts]
  );

  const handlePostClick = (post: PostWithRelations) => {
    if (post.status === 'POSTED') {
      router.push('/history');
    } else {
      router.push(`/drafts?post=${post.id}`);
    }
  };

  const handleCreatePost = (date: Date, platform?: Platform) => {
    router.push(`/chat?date=${date.toISOString()}${platform ? `&platform=${platform}` : ''}`);
  };

  return (
    <div className="h-full min-h-0 flex flex-col gap-3 overflow-hidden">
      <PageHeader
        title="Calendar"
        description="View and manage your scheduled posts"
        actions={
          <Button size="sm" onClick={() => handleCreatePost(new Date())}>
            <Plus className="h-4 w-4 mr-1.5" />
            New Post
          </Button>
        }
      />

      <div className="flex-1 min-h-0 flex flex-col">
        {isLoading ? (
          <div
            className="flex-1 grid grid-cols-7 gap-2 border-2 border-border bg-card p-3 animate-pulse"
            aria-busy="true"
            aria-label="Loading calendar"
          >
            {[1, 2, 3, 4, 5, 6, 7].map((day) => (
              <div key={day} className="border border-border bg-muted/60 h-full min-h-[200px]" />
            ))}
          </div>
        ) : (
          <CalendarView
            posts={posts}
            onPostClick={handlePostClick}
            onCreatePost={handleCreatePost}
            onDateChange={handleDateChange}
          />
        )}
      </div>
    </div>
  );
}
