'use client';

import { useState, useEffect, useCallback, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { HistoryView } from '@/components/history/HistoryView';
import { ChatHistoryView } from '@/components/history/ChatHistoryView';
import { PaginationMetadata } from '@/components/ui/pagination-bar';
import { Platform, PostWithRelations } from '@/types';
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

  useEffect(() => {
    fetchPostHistory();
  }, [fetchPostHistory]);

  useEffect(() => {
    fetchChatHistory();
  }, [fetchChatHistory]);

  const handleTabChange = (tab: HistoryTab) => {
    router.replace(`/history?tab=${tab}`);
  };

  const handlePostClick = (post: PostWithRelations) => {
    console.log('Open post:', post.id);
  };

  const handleRetryPublish = async (_postId: string) => {
    // Retry publishing not yet implemented here
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight">History</h1>
          <p className="text-sm text-muted-foreground">
            {activeTab === 'chats'
              ? 'Review and resume your saved chat sessions'
              : 'View your published posts'}
          </p>
        </div>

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
      </div>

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
