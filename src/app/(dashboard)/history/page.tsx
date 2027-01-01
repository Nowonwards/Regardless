'use client';

import { useState, useEffect, useCallback, useRef, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { HistoryView } from '@/components/history/HistoryView';
import { ChatHistoryView } from '@/components/history/ChatHistoryView';
import { PaginationBar, PaginationMetadata } from '@/components/ui/pagination-bar';
import { PageHeader } from '@/components/layout/PageHeader';
import { useToast } from '@/hooks/use-toast';
import { AnalyticsSummary, Platform, PostWithRelations } from '@/types';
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
  const autoSyncedKeyRef = useRef<Set<string>>(new Set());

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

  const fetchPostHistory = useCallback(async () => {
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
      if (data.posts) {
        setPosts(data.posts);
      }
      if (data.pagination) {
        setPostsPagination(data.pagination);
      }
    } catch (error) {
      console.error('Failed to fetch history:', error);
    } finally {
      setIsLoadingPosts(false);
    }
  }, [postsPage, postsLimit, platformFilter, debouncedPostsSearch]);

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
          if (
            data.summary.totalPublished > 0 &&
            data.summary.totalPublished > data.summary.trackedPosts &&
            !autoSyncedKeyRef.current.has(platformFilter)
          ) {
            autoSyncedKeyRef.current.add(platformFilter);
            void fetch('/api/analytics', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                platform: platformFilter !== 'all' ? platformFilter : undefined,
              }),
            })
              .then(async (syncRes) => {
                if (!syncRes.ok) return;
                const syncData = await syncRes.json().catch(() => null);
                if (syncData?.summary) {
                  setAnalyticsSummary(syncData.summary);
                }
                await fetchPostHistory();
              })
              .catch(() => {
                // Quiet background sync; user can still trigger manual Sync Metrics
              });
          }
        }
      }
    } catch (error) {
      console.error('Failed to fetch analytics summary:', error);
    }
  }, [platformFilter, fetchPostHistory]);

  useEffect(() => {
    if (activeTab === 'posts') {
      fetchPostHistory();
      fetchAnalyticsSummary();
    } else {
      fetchChatHistory();
    }
  }, [activeTab, fetchPostHistory, fetchAnalyticsSummary, fetchChatHistory]);

  const handleSyncAllAnalytics = async () => {
    setIsSyncingAnalytics(true);
    try {
      const res = await fetch('/api/analytics', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          platform: platformFilter !== 'all' ? platformFilter : undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || 'Could not sync post metrics.');
      }
      if (data.summary) {
        setAnalyticsSummary(data.summary);
      }
      await fetchPostHistory();
      const tracked = data.summary?.trackedPosts ?? 0;
      const totalViews = data.summary?.totals?.views ?? 0;
      toast({
        title: 'Metrics synced',
        description: `${tracked} post(s) tracked • ${totalViews.toLocaleString()} total views`,
      });
    } catch (error) {
      toast({
        title: 'Sync failed',
        description: error instanceof Error ? error.message : 'Network error syncing metrics.',
        variant: 'destructive',
      });
    } finally {
      setIsSyncingAnalytics(false);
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
