'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  Cloud,
  Film,
  Image as ImageIcon,
  Layers,
  Search,
  Copy,
  Check,
  ExternalLink,
  Trash2,
  Loader2,
  FolderOpen,
  Settings2,
  RefreshCw,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { PaginationBar, PaginationMetadata } from '@/components/ui/pagination-bar';
import { PageHeader } from '@/components/layout/PageHeader';
import { CloudinarySetupCard, CloudinaryStatusInfo } from './CloudinarySetupCard';
import { cn } from '@/lib/utils';

interface StoragePostRef {
  id: string;
  title: string;
  platform: string;
  status: string;
  createdAt: string;
}

interface StorageAssetRecord {
  id: string;
  postId: string | null;
  post?: StoragePostRef | null;
  kind: string;
  resourceType: 'image' | 'video';
  provider: string;
  publicId: string | null;
  url: string;
  format: string | null;
  bytes: number | null;
  width: number | null;
  height: number | null;
  duration: number | null;
  slideNumber: number | null;
  label: string | null;
  createdAt: string;
}

interface StorageStats {
  totalAssets: number;
  slidesCount: number;
  imagesCount: number;
  reelsCount: number;
  postsCount: number;
}

type FilterKind = 'all' | 'slide' | 'image' | 'reel';
type ProviderFilter = 'all' | 'cloudinary' | 'google_drive';
type ViewGrouping = 'by_post' | 'all_media';

function formatBytes(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function StorageView({ openSetupInitially = false }: { openSetupInitially?: boolean }) {
  const [assets, setAssets] = useState<StorageAssetRecord[]>([]);
  const [stats, setStats] = useState<StorageStats>({
    totalAssets: 0,
    slidesCount: 0,
    imagesCount: 0,
    reelsCount: 0,
    postsCount: 0,
  });
  const [storage, setStorage] = useState<CloudinaryStatusInfo | null>(null);
  const [pagination, setPagination] = useState<PaginationMetadata>({
    page: 1,
    limit: 24,
    total: 0,
    totalPages: 1,
    hasNextPage: false,
    hasPrevPage: false,
  });

  const [kind, setKind] = useState<FilterKind>('all');
  const [providerFilter, setProviderFilter] = useState<ProviderFilter>('all');
  const [grouping, setGrouping] = useState<ViewGrouping>('by_post');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(24);
  const [loading, setLoading] = useState(true);
  const [showSetup, setShowSetup] = useState(openSetupInitially);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [search]);

  const fetchAssets = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        kind,
        page: String(page),
        limit: String(limit),
      });
      if (providerFilter !== 'all') {
        params.set('provider', providerFilter);
      }
      if (debouncedSearch.trim()) {
        params.set('search', debouncedSearch.trim());
      }

      const res = await fetch(`/api/storage/assets?${params}`);
      const data = await res.json();
      if (res.ok) {
        setAssets(Array.isArray(data.assets) ? data.assets : []);
        if (data.stats) setStats(data.stats);
        if (data.pagination) setPagination(data.pagination);
        if (data.storage) {
          setStorage(data.storage);
          if (!data.storage.connected) {
            setShowSetup(true);
          }
        }
      }
    } catch (err) {
      console.error('Failed to fetch storage assets:', err);
    } finally {
      setLoading(false);
    }
  }, [kind, providerFilter, page, limit, debouncedSearch]);

  useEffect(() => {
    fetchAssets();
  }, [fetchAssets]);

  const handleCopy = (id: string, url: string) => {
    navigator.clipboard.writeText(url);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const handleSyncSlides = async () => {
    setSyncing(true);
    setSyncMessage(null);
    try {
      const res = await fetch('/api/storage/assets/sync', {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) {
        setSyncMessage(data.error || 'Could not sync pending slides.');
        return;
      }
      if (data.syncedCount > 0) {
        setSyncMessage(
          `Synced ${data.syncedCount} slide${data.syncedCount === 1 ? '' : 's'} across ${data.postsUpdated} post${data.postsUpdated === 1 ? '' : 's'} to Cloudinary.`
        );
        await fetchAssets();
      } else {
        setSyncMessage('All post slides are already synced to Cloudinary.');
      }
    } catch (err: any) {
      setSyncMessage(err?.message || 'Failed to sync slides.');
    } finally {
      setSyncing(false);
    }
  };

  const handleDelete = async (id: string) => {
    setDeletingId(id);
    try {
      const res = await fetch(`/api/storage/assets?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        await fetchAssets();
      }
    } catch (err) {
      console.error('Failed to delete asset:', err);
    } finally {
      setDeletingId(null);
    }
  };

  const renderAssetCard = (asset: StorageAssetRecord) => {
    const isVideo = asset.resourceType === 'video' || asset.kind === 'reel' || asset.kind === 'video';
    const sizeText = formatBytes(asset.bytes);

    return (
      <div
        key={asset.id}
        className="border-2 border-border bg-card flex flex-col overflow-hidden hover:shadow-[4px_4px_0_0_var(--border)] transition-shadow"
      >
        <div className="relative aspect-[4/5] bg-surface border-b-2 border-border overflow-hidden">
          {isVideo ? (
            <video
              src={asset.url}
              controls
              preload="metadata"
              className="w-full h-full object-cover bg-black"
            />
          ) : (
            <img
              src={asset.url}
              alt={asset.label || 'Stored media asset'}
              className="w-full h-full object-cover"
              loading="lazy"
            />
          )}

          <div className="absolute top-2 left-2 flex flex-wrap gap-1">
            <Badge className="rounded-none border border-border bg-background/95 text-foreground font-mono text-[10px] font-bold uppercase">
              {asset.kind}
            </Badge>
            {typeof asset.slideNumber === 'number' && (
              <Badge className="rounded-none border border-border bg-primary text-primary-foreground font-mono text-[10px] font-bold">
                Slide #{asset.slideNumber}
              </Badge>
            )}
          </div>
        </div>

        <div className="p-3 flex-1 flex flex-col justify-between gap-2.5">
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <p className="font-sans font-bold text-xs text-foreground line-clamp-1">
                {asset.label || asset.post?.title || 'Media asset'}
              </p>
              <Badge
                variant="outline"
                className="rounded-none border border-border font-mono text-[9px] uppercase shrink-0"
              >
                {asset.provider === 'google_drive' ? 'Google Drive' : 'Cloudinary'}
              </Badge>
            </div>
            <p className="font-mono text-[11px] text-muted-foreground">
              {[
                asset.format?.toUpperCase(),
                sizeText,
                asset.duration ? `${Math.round(asset.duration)}s` : '',
              ]
                .filter(Boolean)
                .join(' · ') ||
                (asset.provider === 'google_drive' ? 'Google Drive asset' : 'Cloudinary asset')}
            </p>
          </div>

          <div className="flex items-center justify-between gap-1.5 pt-2 border-t border-border">
            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={() => handleCopy(asset.id, asset.url)}
                aria-label="Copy asset URL"
                className="h-7 w-7 rounded-none border border-border"
              >
                {copiedId === asset.id ? (
                  <Check className="h-3.5 w-3.5 text-[var(--ok)]" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
              </Button>
              <a
                href={asset.url}
                target="_blank"
                rel="noreferrer"
                aria-label="Open media in new tab"
                className="inline-flex h-7 w-7 items-center justify-center border border-border bg-background hover:bg-muted text-foreground"
              >
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>

            <Button
              type="button"
              variant="ghost"
              size="icon"
              disabled={deletingId === asset.id}
              onClick={() => handleDelete(asset.id)}
              aria-label="Delete asset"
              className="h-7 w-7 rounded-none border border-transparent hover:border-destructive text-destructive"
            >
              {deletingId === asset.id ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Trash2 className="h-3.5 w-3.5" />
              )}
            </Button>
          </div>
        </div>
      </div>
    );
  };

  // Group paginated assets by postId for "By Post" view, keeping slides sorted 1..N
  const postGroups = (() => {
    const groups = new Map<string, { post: StoragePostRef | null; items: StorageAssetRecord[] }>();
    for (const item of assets) {
      const key = item.post?.id || 'unassigned';
      const existing = groups.get(key);
      if (existing) {
        existing.items.push(item);
      } else {
        groups.set(key, { post: item.post || null, items: [item] });
      }
    }
    return Array.from(groups.entries()).map(([key, group]) => [
      key,
      {
        ...group,
        items: [...group.items].sort(
          (a, b) => (a.slideNumber ?? 999) - (b.slideNumber ?? 999)
        ),
      },
    ] as const);
  })();

  return (
    <div className="space-y-6">
      {/* Header */}
      <PageHeader
        title="Storage"
        description="Browse generated slides, images, posters, and reels stored across Cloudinary & Google Drive."
        actions={
          <>
            {storage?.connected && (
              <Button
                type="button"
                variant="outline"
                disabled={syncing}
                onClick={handleSyncSlides}
                className="rounded-none border-2 border-border font-mono text-xs font-bold shadow-[3px_3px_0_0_var(--border)]"
              >
                {syncing ? (
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                ) : (
                  <RefreshCw className="h-4 w-4 mr-2" />
                )}
                {syncing ? 'Syncing slides...' : 'Sync pending slides'}
              </Button>
            )}

            <Button
              type="button"
              variant={showSetup ? 'default' : 'outline'}
              onClick={() => setShowSetup((prev) => !prev)}
              className="rounded-none border-2 border-border font-mono text-xs font-bold shadow-[3px_3px_0_0_var(--border)]"
            >
              <Settings2 className="h-4 w-4 mr-2" />
              {storage?.cloudinary?.connected && storage?.googleDrive?.connected
                ? 'Cloudinary + Google Drive'
                : storage?.googleDrive?.connected && !storage?.cloudinary?.connected
                ? `Google Drive (${storage.googleDrive.folderName})`
                : storage?.connected
                ? `Cloudinary (${storage.cloudName})`
                : 'Configure Storage'}
            </Button>
          </>
        }
      />

      {syncMessage && (
        <div className="border-2 border-border bg-card px-4 py-2.5 font-mono text-xs text-foreground">
          {syncMessage}
        </div>
      )}

      {/* Collapsible Cloudinary Setup */}
      {showSetup && (
        <CloudinarySetupCard
          onStatusChange={(next) => {
            setStorage(next);
            if (next.connected) {
              fetchAssets();
            }
          }}
        />
      )}

      {/* Summary Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { label: 'Total Media', value: stats.totalAssets, icon: Cloud },
          { label: 'Slides', value: stats.slidesCount, icon: Layers },
          { label: 'Images & Posters', value: stats.imagesCount, icon: ImageIcon },
          { label: 'Reels & Videos', value: stats.reelsCount, icon: Film },
        ].map((stat) => {
          const Icon = stat.icon;
          return (
            <div key={stat.label} className="border-2 border-border bg-card p-3.5 flex items-center justify-between">
              <div>
                <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
                  {stat.label}
                </p>
                <p className="font-sans text-2xl font-extrabold tabular-nums text-foreground mt-0.5">
                  {stat.value}
                </p>
              </div>
              <Icon className="h-5 w-5 text-muted-foreground" />
            </div>
          );
        })}
      </div>

      {/* Filter & Grouping Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 p-4 border-2 border-border bg-card">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'all', label: 'All Media' },
              { id: 'slide', label: 'Slides' },
              { id: 'image', label: 'Images' },
              { id: 'reel', label: 'Reels & Videos' },
            ] as Array<{ id: FilterKind; label: string }>
          ).map((tab) => (
            <Button
              key={tab.id}
              type="button"
              size="sm"
              aria-pressed={kind === tab.id}
              variant={kind === tab.id ? 'default' : 'outline'}
              onClick={() => {
                setKind(tab.id);
                setPage(1);
              }}
              className={cn(
                'h-8 px-3 rounded-none border border-border font-mono text-xs font-bold',
                kind === tab.id ? 'bg-primary text-primary-foreground' : 'bg-background text-foreground'
              )}
            >
              {tab.label}
            </Button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex border border-border bg-background p-0.5">
            {(
              [
                { id: 'all', label: 'All Hosts' },
                { id: 'cloudinary', label: 'Cloudinary' },
                { id: 'google_drive', label: 'Google Drive' },
              ] as Array<{ id: ProviderFilter; label: string }>
            ).map((opt) => (
              <Button
                key={opt.id}
                type="button"
                size="sm"
                aria-pressed={providerFilter === opt.id}
                variant={providerFilter === opt.id ? 'default' : 'ghost'}
                onClick={() => {
                  setProviderFilter(opt.id);
                  setPage(1);
                }}
                className={cn(
                  'h-7 px-2.5 rounded-none font-mono text-xs font-bold',
                  providerFilter === opt.id && 'bg-primary text-primary-foreground'
                )}
              >
                {opt.label}
              </Button>
            ))}
          </div>

          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search by post or label..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9 w-60 h-9 text-xs font-mono rounded-none border border-border bg-background"
            />
          </div>

          <div className="inline-flex border border-border bg-background p-0.5">
            <Button
              type="button"
              size="sm"
              aria-pressed={grouping === 'by_post'}
              variant={grouping === 'by_post' ? 'default' : 'ghost'}
              onClick={() => setGrouping('by_post')}
              className={cn(
                'h-7 px-2.5 rounded-none font-mono text-xs font-bold',
                grouping === 'by_post' && 'bg-primary text-primary-foreground'
              )}
            >
              By Post
            </Button>
            <Button
              type="button"
              size="sm"
              aria-pressed={grouping === 'all_media'}
              variant={grouping === 'all_media' ? 'default' : 'ghost'}
              onClick={() => setGrouping('all_media')}
              className={cn(
                'h-7 px-2.5 rounded-none font-mono text-xs font-bold',
                grouping === 'all_media' && 'bg-primary text-primary-foreground'
              )}
            >
              Gallery
            </Button>
          </div>
        </div>
      </div>

      {/* Assets Area */}
      {loading ? (
        <div
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 animate-pulse"
          aria-busy="true"
          aria-label="Loading stored media"
        >
          {[1, 2, 3, 4].map((idx) => (
            <div key={idx} className="border-2 border-border bg-card overflow-hidden">
              <div className="aspect-[4/5] bg-muted border-b-2 border-border" />
              <div className="p-3 space-y-2">
                <div className="h-4 w-3/4 bg-muted" />
                <div className="h-3 w-1/2 bg-muted/70" />
              </div>
            </div>
          ))}
        </div>
      ) : assets.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 border-2 border-border bg-card text-center px-4">
          <FolderOpen className="h-10 w-10 mb-3 text-muted-foreground" />
          <h3 className="font-display text-lg font-bold text-foreground mb-1">
            No media stored yet
          </h3>
          <p className="font-mono text-xs text-muted-foreground max-w-md mb-4">
            {storage?.connected
              ? 'Generate slides, images, or reels in Create / Drafts and every asset will appear here organized by post.'
              : 'Connect Cloudinary or Google Drive above to automatically store generated slides, images, and reels.'}
          </p>
          <Link
            href="/chat"
            className="inline-flex items-center gap-2 border-2 border-border bg-primary text-primary-foreground px-4 py-2 text-xs font-sans font-bold shadow-[3px_3px_0_0_var(--border)]"
          >
            Create a post
          </Link>
        </div>
      ) : grouping === 'all_media' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {assets.map(renderAssetCard)}
        </div>
      ) : (
        <div className="space-y-5">
          {postGroups.map(([groupKey, group]) => (
            <div key={groupKey} className="border-2 border-border bg-card">
              <div className="p-3.5 border-b-2 border-border bg-surface flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <h2 className="font-sans font-extrabold text-sm text-foreground truncate">
                    {group.post ? group.post.title : 'Direct & Unlinked Uploads'}
                  </h2>
                  {group.post && (
                    <>
                      <Badge variant="outline" className="rounded-none border border-border font-mono text-[10px]">
                        {group.post.platform}
                      </Badge>
                      <Badge variant="outline" className="rounded-none border border-border font-mono text-[10px]">
                        {group.post.status}
                      </Badge>
                    </>
                  )}
                  <Badge variant="secondary" className="rounded-none border border-border font-mono text-[10px]">
                    {group.items.length} {group.items.length === 1 ? 'asset' : 'assets'}
                  </Badge>
                </div>

                {group.post && (
                  <Link
                    href="/drafts"
                    className="font-mono text-xs font-bold text-primary hover:underline"
                  >
                    Open in Drafts →
                  </Link>
                )}
              </div>

              <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {group.items.map(renderAssetCard)}
              </div>
            </div>
          ))}
        </div>
      )}

      <PaginationBar
        page={pagination.page}
        totalPages={pagination.totalPages}
        total={pagination.total}
        limit={pagination.limit}
        onPageChange={(nextPage) => setPage(nextPage)}
        onPageSizeChange={(nextLimit) => {
          setLimit(nextLimit);
          setPage(1);
        }}
        pageSizeOptions={[12, 24, 48]}
        itemLabel="assets"
      />
    </div>
  );
}
