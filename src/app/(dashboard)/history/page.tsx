'use client';

import { useState, useEffect, useCallback, useRef, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { HistoryView } from '@/components/history/HistoryView';
import { ChatHistoryView } from '@/components/history/ChatHistoryView';
import { PaginationBar, PaginationMetadata } from '@/components/ui/pagination-bar';
import { PageHeader } from '@/components/layout/PageHeader';
import { useToast } from '@/hooks/use-toast';
import { isAnalyticsCacheFresh, MAX_REFRESH_BATCH } from '@/lib/analytics-cache';
import { AnalyticsSummary, Platform, PostAnalytics, PostWithRelations } from '@/types';
import { ChatSessionSummary } from '@/app/(dashboard)/chat/page';
import { MessageSquare, FileText, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';

type HistoryTab = 'posts' | 'chats';

const DEFAULT_PAGINATION: PaginationMetadata = {
  page: 1,
  limit: 10,
  total: 0,
  totalPages: 1,
  hasNextPage: false,
  hasPrevPage: false,
};

function HistoryPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { toast } = useToast();
  const rawTab = searchParams.get('tab');
  const activeTab: HistoryTab = rawTab === 'chats' ? 'chats' : 'posts';

  // Published posts pagination & filter state
  const [posts, setPosts] = useState<PostWithRelations[]>([]);
  const [isLoadingPosts, setIsLoadingPosts] = useState(false);
  const [postsPagination, setPostsPagination] = useState<PaginationMetadata>(DEFAULT_PAGINATION);
  const [postsPage, setPostsPage] = useState(1);
  const [postsLimit, setPostsLimit] = useState(10);
  const [postsSearch, setPostsSearch] = useState('');
  const [debouncedPostsSearch, setDebouncedPostsSearch] = useState('');
  const [platformFilter, setPlatformFilter] = useState<Platform | 'all'>('all');
  const [analyticsSummary, setAnalyticsSummary] = useState<AnalyticsSummary | null>(null);
  const [isSyncingAnalytics, setIsSyncingAnalytics] = useState(false);
  const [syncingPostId, setSyncingPostId] = useState<string | null>(null);
  const historyRequestSeqRef = useRef(0);
  const inFlightSyncIdsRef = useRef<Set<string>>(new Set());
  const activeSyncCountRef = useRef(0);

  const beginSync = useCallback(() => {
    activeSyncCountRef.current += 1;
    setIsSyncingAnalytics(activeSyncCountRef.current > 0);
  }, []);

  const endSync = useCallback(() => {
    activeSyncCountRef.current = Math.max(0, activeSyncCountRef.current - 1);
    setIsSyncingAnalytics(activeSyncCountRef.current > 0);
  }, []);

  const mergeSyncedAnalytics = useCallback(
    (syncedRecords?: Array<{ postId?: string; analytics?: PostAnalytics | null }>) => {
      if (!Array.isArray(syncedRecords) || syncedRecords.length === 0) return;
      const analyticsById = new Map<string, PostAnalytics>();
      for (const rec of syncedRecords) {
        if (rec?.postId && rec.analytics) {
          analyticsById.set(rec.postId, rec.analytics);
        }
      }
      if (analyticsById.size === 0) return;
      setPosts((prev) =>
        prev.map((post) => {
          const nextAnalytics = analyticsById.get(post.id);
          if (!nextAnalytics) return post;
          return {
            ...post,
            content: {
              ...post.content,
              analytics: nextAnalytics,
            },
          };
        })
      );
    },
    []
  );

  // Chat history pagination & search state
  const [sessions, setSessions] = useState<ChatSessionSummary[]>([]);
  const [isLoadingSessions, setIsLoadingSessions] = useState(false);
  const [chatsPagination, setChatsPagination] = useState<PaginationMetadata>(DEFAULT_PAGINATION);
  const [chatsPage, setChatsPage] = useState(1);
  const [chatsLimit, setChatsLimit] = useState(10);
  const [chatsSearch, setChatsSearch] = useState('');
  const [debouncedChatsSearch, setDebouncedChatsSearch] = useState('');

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedPostsSearch(postsSearch);
      setPostsPage(1);
    }, 250);
    return () => clearTimeout(t);
  }, [postsSearch]);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedChatsSearch(chatsSearch);
      setChatsPage(1);
    }, 250);
    return () => clearTimeout(t);
  }, [chatsSearch]);

  const syncStalePagePosts = useCallback(
    async (loadedPosts: PostWithRelations[]) => {
      const staleIds = loadedPosts
        .filter(
          (post) =>
            post.status === 'POSTED' &&
            !isAnalyticsCacheFresh(post.content?.analytics) &&
            !inFlightSyncIdsRef.current.has(post.id)
        )
        .map((post) => post.id)
        .slice(0, MAX_REFRESH_BATCH);

      if (staleIds.length === 0) return;

      for (const id of staleIds) {
        inFlightSyncIdsRef.current.add(id);
      }
      beginSync();

      try {
        const res = await fetch('/api/analytics', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            postIds: staleIds,
            platform: platformFilter !== 'all' ? platformFilter : undefined,
            forceRefresh: false,
          }),
        });
        if (!res.ok) return;
        const syncData = await res.json().catch(() => null);
        if (syncData?.summary) {
          setAnalyticsSummary(syncData.summary);
        }
        mergeSyncedAnalytics(syncData?.posts);
      } catch {
        // Quiet background sync; user can still trigger manual Sync Metrics
      } finally {
        for (const id of staleIds) {
          inFlightSyncIdsRef.current.delete(id);
        }
        endSync();
      }
    },
    [platformFilter, beginSync, endSync, mergeSyncedAnalytics]
  );

  const fetchPostHistory = useCallback(async () => {
    const reqId = ++historyRequestSeqRef.current;
    setIsLoadingPosts(true);
    try {
      const params = new URLSearchParams({
        page: String(postsPage),
        limit: String(postsLimit),
      });
      if (platformFilter !== 'all') {
        params.set('platform', platformFilter);
      }
      if (debouncedPostsSearch.trim()) {
        params.set('search', debouncedPostsSearch.trim());
      }

      const res = await fetch(`/api/history?${params}`);
      const data = await res.json();
      if (reqId !== historyRequestSeqRef.current) return;
      const loadedPosts: PostWithRelations[] = Array.isArray(data.posts) ? data.posts : [];
      if (data.posts) {
        setPosts(loadedPosts);
      }
      if (data.pagination) {
        setPostsPagination(data.pagination);
      }
      if (loadedPosts.length > 0) {
        void syncStalePagePosts(loadedPosts);
      }
    } catch (error) {
      if (reqId === historyRequestSeqRef.current) {
        console.error('Failed to fetch history:', error);
      }
    } finally {
      if (reqId === historyRequestSeqRef.current) {
        setIsLoadingPosts(false);
      }
    }
  }, [postsPage, postsLimit, platformFilter, debouncedPostsSearch, syncStalePagePosts]);

  const fetchChatHistory = useCallback(async () => {
    setIsLoadingSessions(true);
    try {
      const params = new URLSearchParams({
        page: String(chatsPage),
        limit: String(chatsLimit),
      });
      if (debouncedChatsSearch.trim()) {
        params.set('search', debouncedChatsSearch.trim());
      }

      const res = await fetch(`/api/sessions?${params}`);
      if (res.ok) {
        const data = await res.json();
        setSessions(Array.isArray(data.sessions) ? data.sessions : []);
        if (data.pagination) {
          setChatsPagination(data.pagination);
        }
      }
    } catch (error) {
      console.error('Failed to fetch chat sessions:', error);
    } finally {
      setIsLoadingSessions(false);
    }
  }, [chatsPage, chatsLimit, debouncedChatsSearch]);

  const fetchAnalyticsSummary = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (platformFilter !== 'all') {
        params.set('platform', platformFilter);
      }
      const query = params.toString();
      const res = await fetch(`/api/analytics${query ? `?${query}` : ''}`);
      if (res.ok) {
        const data = await res.json();
        if (data.summary) {
          setAnalyticsSummary(data.summary);
        }
      }
    } catch (error) {
      console.error('Failed to fetch analytics summary:', error);
    }
  }, [platformFilter]);

  useEffect(() => {
    if (activeTab === 'posts') {
      fetchPostHistory();
    } else {
      fetchChatHistory();
    }
  }, [activeTab, fetchPostHistory, fetchChatHistory]);

  useEffect(() => {
    if (activeTab === 'posts') {
      fetchAnalyticsSummary();
    }
  }, [activeTab, fetchAnalyticsSummary]);

  const handleSyncAllAnalytics = async () => {
    beginSync();
    try {
      const pagePostIds = posts
        .filter((post) => post.status === 'POSTED')
        .map((post) => post.id)
        .slice(0, MAX_REFRESH_BATCH);

      const res = await fetch('/api/analytics', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          postIds: pagePostIds.length > 0 ? pagePostIds : undefined,
          platform: platformFilter !== 'all' ? platformFilter : undefined,
          forceRefresh: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || 'Could not sync post metrics.');
      }
      if (data.summary) {
        setAnalyticsSummary(data.summary);
      }
      mergeSyncedAnalytics(data.posts);
      const totalViews = data.summary?.totals?.views ?? 0;
      const description =
        typeof data.refreshedCount === 'number'
          ? `${data.refreshedCount} post(s) refreshed • ${totalViews.toLocaleString()} total views`
          : `${data.summary?.trackedPosts ?? 0} post(s) tracked • ${totalViews.toLocaleString()} total views`;
      toast({
        title: 'Metrics synced',
        description,
      });
    } catch (error) {
      toast({
        title: 'Sync failed',
        description: error instanceof Error ? error.message : 'Network error syncing metrics.',
        variant: 'destructive',
      });
    } finally {
      endSync();
    }
  };

  const handleSyncPostAnalytics = async (postId: string) => {
    setSyncingPostId(postId);
    try {
      const res = await fetch('/api/analytics', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ postId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || 'Could not refresh metrics for this post.');
      }
      if (data.analytics) {
        setPosts((prev) =>
          prev.map((post) =>
            post.id === postId
              ? {
                  ...post,
                  content: {
                    ...post.content,
                    analytics: data.analytics,
                  },
                }
              : post
          )
        );
        await fetchAnalyticsSummary();
        toast({
          title:
            data.analytics.source === 'live'
              ? 'Post metrics updated'
              : data.analytics.source === 'partial'
                ? 'Partial metrics loaded'
                : 'Metrics unavailable',
          description:
            data.analytics.note ||
            `Views: ${data.analytics.views ?? '—'} • Likes: ${data.analytics.likes ?? '—'} • Comments: ${data.analytics.comments ?? '—'}`,
        });
      }
    } catch (error) {
      toast({
        title: 'Metric refresh failed',
        description: error instanceof Error ? error.message : 'Network error refreshing metrics.',
        variant: 'destructive',
      });
    } finally {
      setSyncingPostId(null);
    }
  };

  const handleTabChange = (tab: HistoryTab) => {
    router.replace(`/history?tab=${tab}`);
  };

  const handlePostClick = (_post: PostWithRelations) => {
    // Handled inside HistoryView preview modal
  };

  const handleRetryPublish = async (postId: string) => {
    try {
      const res = await fetch('/api/drafts', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ postId, action: 'publish' }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        toast({ title: 'Published', description: 'Post retry succeeded.' });
        fetchPostHistory();
      } else {
        toast({
          title: 'Retry failed',
          description: data?.error || 'Could not republish this post.',
          variant: 'destructive',
        });
      }
    } catch (error) {
      console.error('Retry publish failed:', error);
      toast({
        title: 'Retry error',
        description: 'Network error while retrying publish.',
        variant: 'destructive',
      });
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="History"
        description={
          activeTab === 'chats'
            ? 'Review and resume your saved chat sessions'
            : 'View your published posts'
        }
        actions={
          <div
            role="tablist"
            aria-label="History sections"
            className="inline-flex w-full sm:w-auto items-stretch border-2 border-border bg-card p-0 select-none"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'posts'}
              onClick={() => handleTabChange('posts')}
              className={cn(
                'flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2 text-sm font-sans font-bold transition-none border-r-2 border-border',
                activeTab === 'posts'
                  ? 'bg-foreground text-background'
                  : 'bg-card text-foreground hover:bg-muted'
              )}
            >
              <FileText className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Published posts</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'chats'}
              onClick={() => handleTabChange('chats')}
              className={cn(
                'flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2 text-sm font-sans font-bold transition-none',
                activeTab === 'chats'
                  ? 'bg-foreground text-background'
                  : 'bg-card text-foreground hover:bg-muted'
              )}
            >
              <MessageSquare className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Chat history</span>
            </button>
          </div>
        }
      />

      {activeTab === 'chats' ? (
        <ChatHistoryView
          sessions={sessions}
          isLoading={isLoadingSessions}
          pagination={chatsPagination}
          onPageChange={setChatsPage}
          onPageSizeChange={(nextLimit) => {
            setChatsLimit(nextLimit);
            setChatsPage(1);
          }}
          searchQuery={chatsSearch}
          onSearchChange={setChatsSearch}
        />
      ) : (
        <HistoryView
          posts={posts}
          onPostClick={handlePostClick}
          onRetryPublish={handleRetryPublish}
          pagination={postsPagination}
          onPageChange={setPostsPage}
          onPageSizeChange={(nextLimit) => {
            setPostsLimit(nextLimit);
            setPostsPage(1);
          }}
          searchQuery={postsSearch}
          onSearchChange={setPostsSearch}
          platformFilter={platformFilter}
          onPlatformFilterChange={(nextPlatform) => {
            setPlatformFilter(nextPlatform);
            setPostsPage(1);
          }}
          isLoading={isLoadingPosts}
          analyticsSummary={analyticsSummary}
          isSyncingAnalytics={isSyncingAnalytics}
          syncingPostId={syncingPostId}
          onSyncAllAnalytics={handleSyncAllAnalytics}
          onSyncPostAnalytics={handleSyncPostAnalytics}
        />
      )}
    </div>
  );
}

export default function HistoryPage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-64 w-full items-center justify-center border-2 border-border bg-card font-mono text-xs text-muted-foreground gap-2">
          <Loader2 className="h-4 w-4 animate-spin text-foreground" />
          <span>Loading History...</span>
        </div>
      }
    >
      <HistoryPageContent />
    </Suspense>
  );
}
