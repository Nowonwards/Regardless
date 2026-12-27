'use client';

import { useState, useEffect } from 'react';
import {
  Instagram,
  Linkedin,
  CheckCircle2,
  AlertCircle,
  XCircle,
  Loader2,
  Link,
  Unlink,
  RefreshCw,
  Shield,
  Calendar,
  Plus,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Platform, ConnectionStatus, PlatformConnection, PinterestBoard } from '@/types';
import { cn } from '@/lib/utils';

const PLATFORM_CONFIG = {
  INSTAGRAM: {
    name: 'Instagram',
    icon: (props: { className?: string }) => <Instagram className={props.className} />,
    color: 'text-[#E1306C]',
  },
  LINKEDIN: {
    name: 'LinkedIn',
    icon: (props: { className?: string }) => <Linkedin className={props.className} />,
    color: 'text-[#0A66C2]',
  },
  PINTEREST: {
    name: 'Pinterest',
    icon: (props: { className?: string }) => (
      <span className={cn('inline-flex items-center justify-center border border-current font-mono font-bold text-[11px] leading-none', props.className)}>
        P
      </span>
    ),
    color: 'text-[#E60023]',
  },
};

const STATUS_CONFIG: Record<ConnectionStatus, { label: string; icon: React.ReactNode; badgeClass: string }> = {
  CONNECTED: { label: 'CONNECTED', icon: <CheckCircle2 className="h-3.5 w-3.5" />, badgeClass: 'badge-posted border' },
  EXPIRED: { label: 'EXPIRED', icon: <AlertCircle className="h-3.5 w-3.5" />, badgeClass: 'badge-in_revision border' },
  DISCONNECTED: { label: 'DISCONNECTED', icon: <XCircle className="h-3.5 w-3.5" />, badgeClass: 'badge-drafted border' },
  PENDING: { label: 'PENDING', icon: <Loader2 className="h-3.5 w-3.5 animate-spin" />, badgeClass: 'badge-scheduled border' },
  FAILED: { label: 'FAILED', icon: <AlertCircle className="h-3.5 w-3.5" />, badgeClass: 'badge-failed border' },
};

interface PlatformConnectionsProps {
  userId: string;
  connections: PlatformConnection[];
  onConnect: (platform: Platform) => void;
  onDisconnect: (platform: Platform) => void;
  onRefresh: (platform: Platform) => void;
}

export function PlatformConnections({
  userId,
  connections = [],
  onConnect,
  onDisconnect,
  onRefresh,
}: PlatformConnectionsProps) {
  const [connecting, setConnecting] = useState<Platform | null>(null);
  const [refreshing, setRefreshing] = useState<Platform | null>(null);
  const [pendingDisconnect, setPendingDisconnect] = useState<Platform | null>(null);
  const [isDisconnecting, setIsDisconnecting] = useState(false);

  // Pinterest Default Board management state
  const [pinBoards, setPinBoards] = useState<PinterestBoard[]>([]);
  const [defaultBoardId, setDefaultBoardId] = useState<string>('');
  const [defaultBoardName, setDefaultBoardName] = useState<string>('');
  const [loadingPinBoards, setLoadingPinBoards] = useState(false);
  const [pinBoardError, setPinBoardError] = useState<string | null>(null);
  const [pinBoardSavedMsg, setPinBoardSavedMsg] = useState<string | null>(null);
  const [savingDefaultBoard, setSavingDefaultBoard] = useState(false);
  const [showCreateBoardForm, setShowCreateBoardForm] = useState(false);
  const [newBoardName, setNewBoardName] = useState('');
  const [newBoardDesc, setNewBoardDesc] = useState('');
  const [newBoardPrivacy, setNewBoardPrivacy] = useState<'PUBLIC' | 'SECRET'>('PUBLIC');
  const [creatingBoard, setCreatingBoard] = useState(false);

  const safeConnections = Array.isArray(connections) ? connections.filter(Boolean) : [];
  const pinterestConnected = safeConnections.some(
    (c) => c?.platform === 'PINTEREST' && c?.status === 'CONNECTED'
  );

  const fetchPinterestBoards = async () => {
    setLoadingPinBoards(true);
    setPinBoardError(null);
    try {
      const res = await fetch('/api/platforms/pinterest/boards');
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Could not load Pinterest boards.');
      }
      const loadedBoards = Array.isArray(data?.boards) ? (data.boards as PinterestBoard[]) : [];
      setPinBoards(loadedBoards);
      setDefaultBoardId(typeof data?.defaultBoardId === 'string' ? data.defaultBoardId : '');
      setDefaultBoardName(typeof data?.defaultBoardName === 'string' ? data.defaultBoardName : '');
      if (loadedBoards.length === 0) {
        setShowCreateBoardForm(true);
      }
    } catch (err) {
      setPinBoardError(err instanceof Error ? err.message : 'Failed to load Pinterest boards.');
    } finally {
      setLoadingPinBoards(false);
    }
  };

  useEffect(() => {
    if (pinterestConnected) {
      fetchPinterestBoards();
    } else {
      setPinBoards([]);
      setDefaultBoardId('');
      setDefaultBoardName('');
      setPinBoardError(null);
    }
  }, [pinterestConnected]);

  const handleSaveDefaultBoard = async (nextBoardId: string) => {
    const selected = pinBoards.find((b) => b.id === nextBoardId);
    setSavingDefaultBoard(true);
    setPinBoardError(null);
    setPinBoardSavedMsg(null);
    try {
      const res = await fetch('/api/platforms/pinterest/boards', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          boardId: nextBoardId || null,
          boardName: selected?.name || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Could not save default board.');
      }
      setDefaultBoardId(data.defaultBoardId || '');
      setDefaultBoardName(data.defaultBoardName || '');
      setPinBoardSavedMsg('Default board saved');
      setTimeout(() => setPinBoardSavedMsg(null), 2500);
    } catch (err) {
      setPinBoardError(err instanceof Error ? err.message : 'Failed to save default board.');
    } finally {
      setSavingDefaultBoard(false);
    }
  };

  const handleCreateBoard = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newBoardName.trim();
    if (!cleanName) return;

    setCreatingBoard(true);
    setPinBoardError(null);
    setPinBoardSavedMsg(null);
    try {
      const res = await fetch('/api/platforms/pinterest/boards', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: cleanName,
          description: newBoardDesc.trim() || undefined,
          privacy: newBoardPrivacy,
          setAsDefault: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Could not create Pinterest board.');
      }
      if (data.board) {
        setPinBoards((prev) => [data.board, ...prev.filter((b) => b.id !== data.board.id)]);
      }
      setDefaultBoardId(data.defaultBoardId || data.board?.id || '');
      setDefaultBoardName(data.defaultBoardName || data.board?.name || cleanName);
      setNewBoardName('');
      setNewBoardDesc('');
      setNewBoardPrivacy('PUBLIC');
      setShowCreateBoardForm(false);
      setPinBoardSavedMsg(`Created "${data.board?.name || cleanName}" & set as default`);
      setTimeout(() => setPinBoardSavedMsg(null), 3500);
    } catch (err) {
      setPinBoardError(err instanceof Error ? err.message : 'Failed to create Pinterest board.');
    } finally {
      setCreatingBoard(false);
    }
  };

  const getConnection = (platform: Platform) =>
    safeConnections.find((c) => c?.platform === platform);

  const handleConnect = async (platform: Platform) => {
    setConnecting(platform);
    try {
      await onConnect(platform);
    } finally {
      setConnecting(null);
    }
  };

  const handleDisconnect = (platform: Platform) => {
    setPendingDisconnect(platform);
  };

  const confirmDisconnect = async () => {
    if (!pendingDisconnect) return;
    setIsDisconnecting(true);
    try {
      await onDisconnect(pendingDisconnect);
    } catch (error) {
      console.error('Disconnect failed:', error);
    } finally {
      setIsDisconnecting(false);
      setPendingDisconnect(null);
    }
  };

  const handleRefresh = async (platform: Platform) => {
    setRefreshing(platform);
    try {
      await onRefresh(platform);
    } finally {
      setRefreshing(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-bold font-display">Platform Connections</h2>
        <Badge variant="outline" className="text-xs font-mono border tabular-nums">
          {safeConnections.filter((c) => c?.status === 'CONNECTED').length} of 3 connected
        </Badge>
      </div>

      <p className="text-muted-foreground text-xs font-mono">
        Connect your social media accounts to schedule and publish posts directly. Each platform uses
        secure OAuth via Composio - credentials are never stored locally.
      </p>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {(['INSTAGRAM', 'LINKEDIN', 'PINTEREST'] as Platform[]).map((platform) => {
          const config = PLATFORM_CONFIG[platform];
          const connection = getConnection(platform);
          const status = connection?.status || 'DISCONNECTED';
          const statusConfig = STATUS_CONFIG[status];
          const Icon = config.icon;

          return (
            <Card
              key={platform}
              className={cn(
                'relative rounded-none border border-border transition-all duration-100 hover:shadow-[4px_4px_0_0_var(--border)]',
                status === 'CONNECTED' ? 'bg-surface' : 'bg-card'
              )}
            >
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="p-2.5 rounded-none border border-border bg-card">
                      <Icon className={cn('h-5 w-5', config.color)} />
                    </div>
                    <div>
                      <CardTitle className="font-display text-base font-bold">{config.name}</CardTitle>
                      <CardDescription className="text-xs font-mono text-muted-foreground">
                        {status === 'CONNECTED'
                          ? ((connection?.metadata as Record<string, unknown>)?.username
                              ? `@${String((connection?.metadata as Record<string, unknown>)?.username)}`
                              : 'Connected via Composio')
                          : status === 'PENDING'
                          ? 'Connection pending'
                          : 'Not connected'}
                      </CardDescription>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge
                      variant="outline"
                      className={cn(
                        'text-[10px] font-mono font-bold px-2 py-0.5 rounded-none flex items-center gap-1.5',
                        statusConfig.badgeClass
                      )}
                    >
                      {statusConfig.icon}
                      <span>{statusConfig.label}</span>
                    </Badge>
                  </div>
                </div>
              </CardHeader>

              <CardContent className="space-y-3">
                {connection?.expiresAt && (
                  <div className="text-xs font-mono text-muted-foreground flex items-center gap-1">
                    <Calendar className="h-3 w-3" />
                    Expires: {new Date(connection.expiresAt).toLocaleDateString()}
                  </div>
                )}

                <Separator className="border-border/60" />

                <div className="flex items-center gap-2">
                  {status === 'CONNECTED' ? (
                    <>
                      <Button
                        variant="outline"
                        size="sm"
                        className="flex-1 rounded-none border border-border font-mono text-xs font-semibold"
                        onClick={() => handleRefresh(platform)}
                        disabled={refreshing === platform}
                      >
                        {refreshing === platform ? (
                          <Loader2 className="h-4 w-4 animate-spin mr-1" />
                        ) : (
                          <RefreshCw className="h-4 w-4 mr-1" />
                        )}
                        Refresh
                      </Button>
                      <Button
                        variant="destructive"
                        size="sm"
                        onClick={() => handleDisconnect(platform)}
                        className="flex-1 rounded-none border border-border font-mono text-xs font-semibold"
                      >
                        <Unlink className="h-4 w-4 mr-1" />
                        Disconnect
                      </Button>
                    </>
                  ) : status === 'PENDING' ? (
                    <div className="flex items-center gap-2 w-full">
                      <Button
                        variant="outline"
                        size="sm"
                        className="flex-1 rounded-none border border-border font-mono text-xs font-semibold"
                        onClick={() => handleRefresh(platform)}
                        disabled={refreshing === platform}
                      >
                        {refreshing === platform ? (
                          <Loader2 className="h-4 w-4 animate-spin mr-1" />
                        ) : (
                          <RefreshCw className="h-4 w-4 mr-1" />
                        )}
                        Check Status
                      </Button>
                      <Button
                        size="sm"
                        className="flex-1 rounded-none border border-border bg-primary text-primary-foreground font-mono text-xs font-bold"
                        onClick={() => handleConnect(platform)}
                        disabled={connecting === platform}
                      >
                        {connecting === platform ? (
                          <Loader2 className="h-4 w-4 animate-spin mr-1" />
                        ) : (
                          <Link className="h-4 w-4 mr-1" />
                        )}
                        Retry Connect
                      </Button>
                    </div>
                  ) : (
                    <Button
                      size="sm"
                      className="w-full rounded-none border border-border bg-primary text-primary-foreground font-mono text-xs font-bold hover:shadow-[2px_2px_0_0_var(--border)]"
                      onClick={() => handleConnect(platform)}
                      disabled={connecting === platform}
                    >
                      {connecting === platform ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin mr-1" />
                          Connecting...
                        </>
                      ) : (
                        <>
                          <Link className="h-4 w-4 mr-1" />
                          Connect {config.name}
                        </>
                      )}
                    </Button>
                  )}
                </div>

                {status === 'EXPIRED' && (
                  <div className="p-2 bg-highlight text-highlight-foreground border border-border rounded-none text-xs font-mono font-semibold">
                    <AlertCircle className="h-3.5 w-3.5 inline mr-1" />
                    Token expired. Reconnect to continue publishing.
                  </div>
                )}

                {status === 'FAILED' && connection?.errorMessage && (
                  <div className="p-2 bg-destructive text-destructive-foreground border border-border rounded-none text-xs font-mono">
                    <AlertCircle className="h-3.5 w-3.5 inline mr-1" />
                    {connection.errorMessage}
                  </div>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>

      {pinterestConnected && (
        <Card className="rounded-none border-2 border-border bg-card">
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <CardTitle className="font-display text-base font-bold flex items-center gap-2">
                  <span className="inline-flex items-center justify-center w-5 h-5 border border-[#E60023] text-[#E60023] font-mono font-bold text-[10px]">
                    P
                  </span>
                  Pinterest Default Board
                </CardTitle>
                <CardDescription className="text-xs font-mono text-muted-foreground">
                  Choose where Pins publish by default. You can still pick a different board per Pin inside Drafts or via MCP.
                </CardDescription>
              </div>
              <div className="flex items-center gap-2">
                {pinBoardSavedMsg && (
                  <span className="font-mono text-[10px] font-bold uppercase text-emerald-600 dark:text-emerald-400">
                    {pinBoardSavedMsg}
                  </span>
                )}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={fetchPinterestBoards}
                  disabled={loadingPinBoards}
                  className="h-8 gap-1.5 rounded-none border border-border font-mono text-[11px] font-bold"
                >
                  {loadingPinBoards ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" />
                  )}
                  Refresh
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => setShowCreateBoardForm((prev) => !prev)}
                  className="h-8 gap-1.5 rounded-none border border-border font-mono text-[11px] font-bold"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {showCreateBoardForm ? 'Close' : 'New Board'}
                </Button>
              </div>
            </div>
          </CardHeader>

          <CardContent className="space-y-4">
            {pinBoardError && (
              <div className="p-2.5 border border-destructive bg-destructive/10 text-destructive text-xs font-mono flex items-start gap-2">
                <AlertCircle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                <span>{pinBoardError}</span>
              </div>
            )}

            {loadingPinBoards && pinBoards.length === 0 ? (
              <div className="flex items-center gap-2 text-xs font-mono text-muted-foreground py-1">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>Loading your Pinterest boards...</span>
              </div>
            ) : pinBoards.length > 0 ? (
              <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                <label
                  htmlFor="default-pinterest-board"
                  className="font-mono text-[11px] font-bold uppercase tracking-wider text-muted-foreground shrink-0"
                >
                  Default board
                </label>
                <select
                  id="default-pinterest-board"
                  value={defaultBoardId}
                  onChange={(e) => handleSaveDefaultBoard(e.target.value)}
                  disabled={savingDefaultBoard}
                  className="flex-1 max-w-sm h-9 px-2.5 border border-border bg-background font-mono text-xs rounded-none"
                >
                  <option value="">First available board</option>
                  {pinBoards.map((board) => (
                    <option key={board.id} value={board.id}>
                      {board.name}
                      {typeof board.pinCount === 'number' ? ` (${board.pinCount} pins)` : ''}
                    </option>
                  ))}
                </select>
                {defaultBoardName && (
                  <Badge variant="outline" className="font-mono text-[10px] rounded-none w-fit">
                    Active: {defaultBoardName}
                  </Badge>
                )}
              </div>
            ) : (
              <div className="p-3 border border-border bg-surface text-xs font-mono text-foreground">
                No Pinterest boards found on your connected account yet. Pinterest requires a board to publish Pins — create your first board below.
              </div>
            )}

            {showCreateBoardForm && (
              <form
                onSubmit={handleCreateBoard}
                className="p-4 border border-border bg-surface/60 space-y-3"
              >
                <p className="font-mono text-[11px] font-bold uppercase tracking-wider text-foreground">
                  Create Pinterest Board
                </p>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="sm:col-span-2 space-y-1">
                    <label
                      htmlFor="new-pinterest-board-name"
                      className="text-[10px] font-mono uppercase text-muted-foreground"
                    >
                      Board Name (max 50 chars)
                    </label>
                    <Input
                      id="new-pinterest-board-name"
                      value={newBoardName}
                      onChange={(e) => setNewBoardName(e.target.value)}
                      maxLength={50}
                      placeholder="e.g. Tech & Everyday Finds"
                      required
                      className="h-9 rounded-none border border-border bg-background font-mono text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <label
                      htmlFor="new-pinterest-board-privacy"
                      className="text-[10px] font-mono uppercase text-muted-foreground"
                    >
                      Visibility
                    </label>
                    <select
                      id="new-pinterest-board-privacy"
                      value={newBoardPrivacy}
                      onChange={(e) =>
                        setNewBoardPrivacy(e.target.value === 'SECRET' ? 'SECRET' : 'PUBLIC')
                      }
                      className="w-full h-9 px-2 border border-border bg-background font-mono text-xs rounded-none"
                    >
                      <option value="PUBLIC">Public</option>
                      <option value="SECRET">Secret</option>
                    </select>
                  </div>
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor="new-pinterest-board-desc"
                    className="text-[10px] font-mono uppercase text-muted-foreground"
                  >
                    Description (optional)
                  </label>
                  <Input
                    id="new-pinterest-board-desc"
                    value={newBoardDesc}
                    onChange={(e) => setNewBoardDesc(e.target.value)}
                    maxLength={500}
                    placeholder="Curated gear, desk setup essentials, and everyday finds."
                    className="h-9 rounded-none border border-border bg-background font-mono text-xs"
                  />
                </div>
                <div className="flex items-center justify-end gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setShowCreateBoardForm(false)}
                    className="h-8 rounded-none border border-border font-mono text-xs"
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    size="sm"
                    disabled={creatingBoard || !newBoardName.trim()}
                    className="h-8 rounded-none border border-border bg-primary text-primary-foreground font-mono text-xs font-bold gap-1.5"
                  >
                    {creatingBoard ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Plus className="h-3.5 w-3.5" />
                    )}
                    {creatingBoard ? 'Creating...' : 'Create & Set Default'}
                  </Button>
                </div>
              </form>
            )}
          </CardContent>
        </Card>
      )}

      <Card className="rounded-none border border-border shadow-[4px_4px_0_0_var(--border)]">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 font-display text-base font-bold">
            <Shield className="h-5 w-5 text-accent" />
            Security & Privacy
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-1.5 text-xs font-mono text-muted-foreground">
          <p>• All connections use OAuth 2.0 via Composio - we never see your passwords</p>
          <p>• Tokens are encrypted at rest and only used for publishing your posts</p>
          <p>• You can revoke access anytime from this page or the platform settings</p>
          <p>• Each platform connection is isolated per user account</p>
        </CardContent>
      </Card>

      <ConfirmDialog
        open={Boolean(pendingDisconnect)}
        onOpenChange={(open) => {
          if (!open && !isDisconnecting) setPendingDisconnect(null);
        }}
        title={pendingDisconnect ? `Disconnect ${PLATFORM_CONFIG[pendingDisconnect].name}?` : 'Disconnect platform?'}
        description="This will remove your connected account. You can reconnect at any time via Composio OAuth."
        confirmLabel="Disconnect"
        variant="destructive"
        isLoading={isDisconnecting}
        onConfirm={confirmDisconnect}
      />
    </div>
  );
}