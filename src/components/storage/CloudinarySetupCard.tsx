'use client';

import { useState, useEffect, useCallback } from 'react';
import {
  Cloud,
  Check,
  Eye,
  EyeOff,
  Loader2,
  RefreshCw,
  Save,
  Trash2,
  ExternalLink,
  HardDrive,
  ShieldCheck,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

export type StorageProviderType = 'cloudinary' | 'google_drive';

export interface GoogleDriveStatusInfo {
  connected: boolean;
  email: string | null;
  folderId: string | null;
  folderName: string;
  clientIdMasked: string | null;
  hasSecret: boolean;
  hasRefreshToken: boolean;
  oauthConfigured: boolean;
  verifiedAt: string | null;
}

export interface CloudinaryStatusInfo {
  connected: boolean;
  provider: StorageProviderType;
  activeProvider?: StorageProviderType;
  fallbackEnabled?: boolean;
  cloudName: string | null;
  apiKeyMasked: string | null;
  hasSecret: boolean;
  folder: string;
  verifiedAt: string | null;
  cloudinary?: {
    connected: boolean;
    provider: 'cloudinary';
    cloudName: string | null;
    apiKeyMasked: string | null;
    hasSecret: boolean;
    folder: string;
    verifiedAt: string | null;
  };
  googleDrive?: GoogleDriveStatusInfo;
}

interface CloudinarySetupCardProps {
  onStatusChange?: (status: CloudinaryStatusInfo) => void;
  compact?: boolean;
}

export function CloudinarySetupCard({
  onStatusChange,
  compact = false,
}: CloudinarySetupCardProps) {
  const [status, setStatus] = useState<CloudinaryStatusInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<StorageProviderType>('cloudinary');

  // Cloudinary form fields
  const [cloudName, setCloudName] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [apiSecret, setApiSecret] = useState('');
  const [folder, setFolder] = useState('regardless');
  const [showSecret, setShowSecret] = useState(false);

  // Google Drive form fields
  const [driveClientId, setDriveClientId] = useState('');
  const [driveClientSecret, setDriveClientSecret] = useState('');
  const [driveRefreshToken, setDriveRefreshToken] = useState('');
  const [driveFolderName, setDriveFolderName] = useState('Regardless');
  const [driveFolderId, setDriveFolderId] = useState('');
  const [showDriveSecret, setShowDriveSecret] = useState(false);

  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [updatingRouting, setUpdatingRouting] = useState(false);
  const [feedback, setFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  const applyStatus = useCallback(
    (next: CloudinaryStatusInfo) => {
      setStatus(next);
      setCloudName(next.cloudinary?.cloudName ?? next.cloudName ?? '');
      setFolder(next.cloudinary?.folder ?? next.folder ?? 'regardless');
      setDriveFolderName(next.googleDrive?.folderName || 'Regardless');
      setDriveFolderId(next.googleDrive?.folderId || '');
      onStatusChange?.(next);
    },
    [onStatusChange]
  );

  const fetchStatus = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/settings/storage');
      const data = await res.json();
      if (data.storage) {
        applyStatus(data.storage);
        if (
          data.storage.activeProvider === 'google_drive' &&
          !data.storage.cloudinary?.connected
        ) {
          setActiveTab('google_drive');
        }
      }
    } catch (err) {
      console.error('Failed to fetch storage config:', err);
    } finally {
      setLoading(false);
    }
  }, [applyStatus]);

  useEffect(() => {
    fetchStatus();
  }, [fetchStatus]);

  const cloudinaryConnected = Boolean(
    status?.cloudinary ? status.cloudinary.connected : status?.connected
  );
  const driveConnected = Boolean(status?.googleDrive?.connected);
  const activeProvider: StorageProviderType = status?.activeProvider || status?.provider || 'cloudinary';
  const fallbackEnabled = status?.fallbackEnabled ?? true;

  const handleRoutingUpdate = async (patch: {
    activeProvider?: StorageProviderType;
    fallbackEnabled?: boolean;
  }) => {
    setUpdatingRouting(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/settings/storage', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      const data = await res.json();
      if (res.ok && data.storage) {
        applyStatus(data.storage);
        setFeedback({
          ok: true,
          message: 'Storage routing preferences updated.',
        });
      }
    } catch {
      setFeedback({ ok: false, message: 'Failed to update storage routing.' });
    } finally {
      setUpdatingRouting(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setFeedback(null);
    try {
      const payload =
        activeTab === 'google_drive'
          ? {
              provider: 'google_drive',
              clientId: driveClientId.trim(),
              clientSecret: driveClientSecret.trim(),
              refreshToken: driveRefreshToken.trim(),
              folderId: driveFolderId.trim(),
            }
          : {
              provider: 'cloudinary',
              cloudName: cloudName.trim(),
              apiKey: apiKey.trim(),
              apiSecret: apiSecret.trim(),
            };

      const res = await fetch('/api/settings/storage/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      setFeedback({
        ok: Boolean(res.ok && data.success),
        message:
          data.message ||
          (res.ok ? 'Storage connection verified.' : 'Connection check failed.'),
      });
    } catch (err: any) {
      setFeedback({
        ok: false,
        message: err?.message || 'Network error verifying storage connection.',
      });
    } finally {
      setTesting(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const payload =
        activeTab === 'google_drive'
          ? {
              provider: 'google_drive',
              clientId: driveClientId.trim(),
              clientSecret: driveClientSecret.trim(),
              refreshToken: driveRefreshToken.trim(),
              folderName: driveFolderName.trim() || 'Regardless',
              folderId: driveFolderId.trim() || null,
            }
          : {
              provider: 'cloudinary',
              cloudName: cloudName.trim(),
              apiKey: apiKey.trim(),
              apiSecret: apiSecret.trim(),
              folder: folder.trim() || 'regardless',
            };

      const res = await fetch('/api/settings/storage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          ok: false,
          message: data.error || 'Could not save storage credentials.',
        });
        return;
      }

      if (data.storage) {
        applyStatus(data.storage);
      }
      if (activeTab === 'google_drive') {
        setDriveClientSecret('');
        setDriveRefreshToken('');
      } else {
        setApiKey('');
        setApiSecret('');
      }
      setFeedback({
        ok: true,
        message:
          data.message ||
          `${activeTab === 'google_drive' ? 'Google Drive' : 'Cloudinary'} connected!`,
      });
    } catch (err: any) {
      setFeedback({
        ok: false,
        message: err?.message || 'Failed to save storage settings.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDisconnect = async (providerToDisconnect: StorageProviderType) => {
    setDisconnecting(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/settings/storage?provider=${providerToDisconnect}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (data.storage) {
        applyStatus(data.storage);
      }
      if (providerToDisconnect === 'google_drive') {
        setDriveClientId('');
        setDriveClientSecret('');
        setDriveRefreshToken('');
        setDriveFolderId('');
      } else {
        setCloudName('');
        setApiKey('');
        setApiSecret('');
      }
      setFeedback({
        ok: true,
        message: `${
          providerToDisconnect === 'google_drive' ? 'Google Drive' : 'Cloudinary'
        } disconnected.`,
      });
    } catch {
      setFeedback({
        ok: false,
        message: 'Failed to disconnect storage provider.',
      });
    } finally {
      setDisconnecting(false);
    }
  };

  if (loading) {
    return (
      <div className="border-2 border-border bg-card p-6 flex items-center justify-center gap-2 font-mono text-xs text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" />
        <span>Checking cloud storage connections...</span>
      </div>
    );
  }

  return (
    <div className="border-2 border-border bg-card shadow-[5px_5px_0_0_var(--border)]">
      {/* Header */}
      <div className="p-4 border-b-2 border-border flex flex-wrap items-center justify-between gap-3 bg-surface">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 border-2 border-border bg-card grid place-items-center shrink-0">
            {activeTab === 'google_drive' ? (
              <HardDrive className="h-5 w-5 text-foreground" />
            ) : (
              <Cloud className="h-5 w-5 text-foreground" />
            )}
          </div>
          <div>
            <h3 className="font-sans font-extrabold text-base text-foreground leading-tight">
              Cloud Media Storage
            </h3>
            <p className="font-mono text-xs text-[var(--dim)]">
              Store slides, images, and reels on Cloudinary and/or Google Drive (with automatic overflow fallback).
            </p>
          </div>
        </div>

        <span
          className={cn(
            'inline-flex items-center gap-1.5 font-mono text-xs font-bold uppercase px-2.5 py-1 border-2 border-border',
            status?.connected
              ? 'bg-[#dcfce7] text-[#166534] dark:bg-[#14532d] dark:text-[#bbf7d0]'
              : 'bg-muted text-muted-foreground'
          )}
        >
          {status?.connected && <Check className="h-3.5 w-3.5 stroke-[2.5]" />}
          {cloudinaryConnected && driveConnected
            ? 'Cloudinary + Google Drive'
            : cloudinaryConnected
            ? `Cloudinary (${status?.cloudinary?.cloudName ?? status?.cloudName})`
            : driveConnected
            ? `Google Drive (${status?.googleDrive?.email || 'Connected'})`
            : 'Not connected'}
        </span>
      </div>

      {/* Provider Tabs */}
      <div className="px-4 pt-3 border-b-2 border-border bg-background flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 -mb-[2px]" role="tablist" aria-label="Storage providers">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'cloudinary'}
            onClick={() => {
              setActiveTab('cloudinary');
              setFeedback(null);
            }}
            className={cn(
              'px-3.5 py-2 border-2 border-b-0 font-mono text-xs font-bold flex items-center gap-2 cursor-pointer transition-colors',
              activeTab === 'cloudinary'
                ? 'border-border bg-card text-foreground'
                : 'border-transparent bg-transparent text-muted-foreground hover:text-foreground'
            )}
          >
            <Cloud className="h-3.5 w-3.5" />
            <span>Cloudinary</span>
            {cloudinaryConnected && (
              <span className="h-2 w-2 rounded-full bg-[#16a34a]" aria-label="Connected" />
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'google_drive'}
            onClick={() => {
              setActiveTab('google_drive');
              setFeedback(null);
            }}
            className={cn(
              'px-3.5 py-2 border-2 border-b-0 font-mono text-xs font-bold flex items-center gap-2 cursor-pointer transition-colors',
              activeTab === 'google_drive'
                ? 'border-border bg-card text-foreground'
                : 'border-transparent bg-transparent text-muted-foreground hover:text-foreground'
            )}
          >
            <HardDrive className="h-3.5 w-3.5" />
            <span>Google Drive</span>
            {driveConnected && (
              <span className="h-2 w-2 rounded-full bg-[#16a34a]" aria-label="Connected" />
            )}
          </button>
        </div>
      </div>

      {/* Primary & Overflow Fallback Routing Bar */}
      {(cloudinaryConnected || driveConnected) && (
        <div className="px-4 py-3 border-b-2 border-border bg-surface/60 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-[11px] font-bold uppercase text-muted-foreground">
              Primary Destination:
            </span>
            <div className="inline-flex border-2 border-border bg-background">
              <button
                type="button"
                disabled={!cloudinaryConnected || updatingRouting}
                onClick={() => handleRoutingUpdate({ activeProvider: 'cloudinary' })}
                className={cn(
                  'px-2.5 py-1 font-mono text-[11px] font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed',
                  activeProvider === 'cloudinary'
                    ? 'bg-foreground text-background'
                    : 'text-foreground hover:bg-muted'
                )}
              >
                Cloudinary
              </button>
              <button
                type="button"
                disabled={!driveConnected || updatingRouting}
                onClick={() => handleRoutingUpdate({ activeProvider: 'google_drive' })}
                className={cn(
                  'px-2.5 py-1 font-mono text-[11px] font-bold cursor-pointer border-l-2 border-border disabled:opacity-40 disabled:cursor-not-allowed',
                  activeProvider === 'google_drive'
                    ? 'bg-foreground text-background'
                    : 'text-foreground hover:bg-muted'
                )}
              >
                Google Drive
              </button>
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs font-mono cursor-pointer select-none">
            <input
              type="checkbox"
              checked={fallbackEnabled}
              disabled={updatingRouting}
              onChange={(e) => handleRoutingUpdate({ fallbackEnabled: e.target.checked })}
              className="h-4 w-4 accent-[#1F3DFF] rounded-none border-2 border-border"
            />
            <ShieldCheck className="h-3.5 w-3.5 text-primary shrink-0" />
            <span>Auto-fallback to secondary storage when primary is full or fails</span>
          </label>
        </div>
      )}

      {/* Active Provider Body */}
      <form
        onSubmit={handleSave}
        className={cn(
          'p-4 sm:p-5 grid gap-5',
          compact ? 'grid-cols-1' : 'grid-cols-1 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,0.9fr)]'
        )}
      >
        {activeTab === 'cloudinary' ? (
          <>
            <div className="space-y-3.5">
              {cloudinaryConnected && (
                <div className="border-2 border-[var(--ok)] bg-background p-3 flex items-center justify-between gap-3">
                  <div>
                    <p className="font-mono text-[11px] font-bold uppercase text-[var(--ok)]">
                      ACTIVE CLOUDINARY ACCOUNT
                    </p>
                    <p className="font-mono text-xs text-foreground mt-0.5">
                      Cloud: <strong>{status?.cloudinary?.cloudName ?? status?.cloudName}</strong> ·
                      Key: {status?.cloudinary?.apiKeyMasked ?? status?.apiKeyMasked} · Folder:{' '}
                      <strong>/{status?.cloudinary?.folder ?? status?.folder}</strong>
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => handleDisconnect('cloudinary')}
                    disabled={disconnecting}
                    className="rounded-none border-2 border-border font-mono text-xs font-bold text-destructive hover:bg-destructive hover:text-destructive-foreground shrink-0"
                  >
                    {disconnecting ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="h-3.5 w-3.5 mr-1.5" />
                    )}
                    Disconnect
                  </Button>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="cloudinary-cloud-name"
                    className="block font-sans font-bold text-xs text-foreground mb-1"
                  >
                    Cloud Name
                  </label>
                  <Input
                    id="cloudinary-cloud-name"
                    type="text"
                    value={cloudName}
                    onChange={(e) => setCloudName(e.target.value)}
                    placeholder="e.g. dxyz123abc"
                    className="rounded-none border-2 border-border bg-background font-mono text-sm h-10"
                  />
                </div>

                <div>
                  <label
                    htmlFor="cloudinary-folder"
                    className="block font-sans font-bold text-xs text-foreground mb-1"
                  >
                    Root Folder
                  </label>
                  <Input
                    id="cloudinary-folder"
                    type="text"
                    value={folder}
                    onChange={(e) => setFolder(e.target.value)}
                    placeholder="regardless"
                    className="rounded-none border-2 border-border bg-background font-mono text-sm h-10"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="cloudinary-api-key"
                    className="block font-sans font-bold text-xs text-foreground mb-1"
                  >
                    API Key
                  </label>
                  <Input
                    id="cloudinary-api-key"
                    type="text"
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    placeholder={
                      status?.cloudinary?.apiKeyMasked || status?.apiKeyMasked || '123456789012345'
                    }
                    className="rounded-none border-2 border-border bg-background font-mono text-sm h-10"
                  />
                </div>

                <div>
                  <label
                    htmlFor="cloudinary-api-secret"
                    className="block font-sans font-bold text-xs text-foreground mb-1"
                  >
                    API Secret
                  </label>
                  <div className="relative">
                    <Input
                      id="cloudinary-api-secret"
                      type={showSecret ? 'text' : 'password'}
                      value={apiSecret}
                      onChange={(e) => setApiSecret(e.target.value)}
                      placeholder={
                        status?.cloudinary?.hasSecret || status?.hasSecret
                          ? 'Saved secret (leave blank to keep)'
                          : '••••••••••••••••••••'
                      }
                      className="rounded-none border-2 border-border bg-background font-mono text-sm h-10 pr-10"
                    />
                    <button
                      type="button"
                      onClick={() => setShowSecret((prev) => !prev)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                      aria-label={showSecret ? 'Hide API secret' : 'Show API secret'}
                    >
                      {showSecret ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <div className="border-2 border-border bg-background p-3.5 space-y-2 text-xs font-sans">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-foreground">How to connect Cloudinary</span>
                <a
                  href="https://console.cloudinary.com/settings/api-keys"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-mono text-[11px] font-bold text-primary hover:underline"
                >
                  console.cloudinary.com
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
              <ol className="list-decimal list-inside space-y-1.5 text-[var(--dim)] leading-relaxed">
                <li>Sign in to your free or paid Cloudinary account.</li>
                <li>
                  Copy your <strong className="text-foreground">Cloud Name</strong>,{' '}
                  <strong className="text-foreground">API Key</strong>, and{' '}
                  <strong className="text-foreground">API Secret</strong>.
                </li>
                <li>
                  Connect <strong className="text-foreground">Google Drive</strong> alongside
                  Cloudinary as automatic overflow storage if you run out of credits or storage.
                </li>
              </ol>
            </div>
          </>
        ) : (
          <>
            <div className="space-y-3.5">
              {driveConnected && (
                <div className="border-2 border-[var(--ok)] bg-background p-3 flex items-center justify-between gap-3">
                  <div>
                    <p className="font-mono text-[11px] font-bold uppercase text-[var(--ok)]">
                      ACTIVE GOOGLE DRIVE ACCOUNT
                    </p>
                    <p className="font-mono text-xs text-foreground mt-0.5">
                      Account: <strong>{status?.googleDrive?.email || 'Connected'}</strong> ·
                      Folder: <strong>{status?.googleDrive?.folderName || 'Regardless'}</strong>
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => handleDisconnect('google_drive')}
                    disabled={disconnecting}
                    className="rounded-none border-2 border-border font-mono text-xs font-bold text-destructive hover:bg-destructive hover:text-destructive-foreground shrink-0"
                  >
                    {disconnecting ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="h-3.5 w-3.5 mr-1.5" />
                    )}
                    Disconnect
                  </Button>
                </div>
              )}

              {status?.googleDrive?.oauthConfigured && (
                <div className="border-2 border-border bg-surface p-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs font-mono text-foreground">
                    <strong className="block font-sans text-sm">1-Click Google OAuth</strong>
                    Sign in with Google and authorize Drive folder access automatically.
                  </div>
                  <a
                    href="/api/settings/storage/google-drive/auth"
                    className="inline-flex items-center gap-2 px-3.5 py-2 border-2 border-border bg-primary text-primary-foreground font-sans font-bold text-xs shadow-[3px_3px_0_0_var(--border)] hover:opacity-90"
                  >
                    <HardDrive className="h-3.5 w-3.5" />
                    Connect with Google
                  </a>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="gdrive-folder-name"
                    className="block font-sans font-bold text-xs text-foreground mb-1"
                  >
                    Drive Folder Name
                  </label>
                  <Input
                    id="gdrive-folder-name"
                    type="text"
                    value={driveFolderName}
                    onChange={(e) => setDriveFolderName(e.target.value)}
                    placeholder="Regardless"
                    className="rounded-none border-2 border-border bg-background font-mono text-sm h-10"
                  />
                </div>

                <div>
                  <label
                    htmlFor="gdrive-folder-id"
                    className="block font-sans font-bold text-xs text-foreground mb-1"
                  >
                    Target Folder ID <span className="font-normal text-muted-foreground">(optional)</span>
                  </label>
                  <Input
                    id="gdrive-folder-id"
                    type="text"
                    value={driveFolderId}
                    onChange={(e) => setDriveFolderId(e.target.value)}
                    placeholder="Auto-created if empty"
                    className="rounded-none border-2 border-border bg-background font-mono text-sm h-10"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="gdrive-client-id"
                    className="block font-sans font-bold text-xs text-foreground mb-1"
                  >
                    OAuth Client ID
                  </label>
                  <Input
                    id="gdrive-client-id"
                    type="text"
                    value={driveClientId}
                    onChange={(e) => setDriveClientId(e.target.value)}
                    placeholder={
                      status?.googleDrive?.clientIdMasked || '1234567890.apps.googleusercontent.com'
                    }
                    className="rounded-none border-2 border-border bg-background font-mono text-sm h-10"
                  />
                </div>

                <div>
                  <label
                    htmlFor="gdrive-client-secret"
                    className="block font-sans font-bold text-xs text-foreground mb-1"
                  >
                    OAuth Client Secret
                  </label>
                  <div className="relative">
                    <Input
                      id="gdrive-client-secret"
                      type={showDriveSecret ? 'text' : 'password'}
                      value={driveClientSecret}
                      onChange={(e) => setDriveClientSecret(e.target.value)}
                      placeholder={
                        status?.googleDrive?.hasSecret
                          ? 'Saved secret (leave blank to keep)'
                          : 'GOCSPX-••••••••••••'
                      }
                      className="rounded-none border-2 border-border bg-background font-mono text-sm h-10 pr-10"
                    />
                    <button
                      type="button"
                      onClick={() => setShowDriveSecret((prev) => !prev)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                      aria-label={showDriveSecret ? 'Hide Client Secret' : 'Show Client Secret'}
                    >
                      {showDriveSecret ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>
              </div>

              <div>
                <label
                  htmlFor="gdrive-refresh-token"
                  className="block font-sans font-bold text-xs text-foreground mb-1"
                >
                  OAuth Refresh Token
                </label>
                <Input
                  id="gdrive-refresh-token"
                  type="password"
                  value={driveRefreshToken}
                  onChange={(e) => setDriveRefreshToken(e.target.value)}
                  placeholder={
                    status?.googleDrive?.hasRefreshToken
                      ? 'Saved refresh token (leave blank to keep)'
                      : '1//04••••••••••••••••••••'
                  }
                  className="rounded-none border-2 border-border bg-background font-mono text-sm h-10"
                />
              </div>
            </div>

            <div className="border-2 border-border bg-background p-3.5 space-y-2 text-xs font-sans">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-foreground">How to connect Google Drive</span>
                <a
                  href="https://developers.google.com/oauthplayground/"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-mono text-[11px] font-bold text-primary hover:underline"
                >
                  OAuth Playground
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
              <ol className="list-decimal list-inside space-y-1.5 text-[var(--dim)] leading-relaxed">
                <li>
                  Use Google Cloud OAuth credentials with the{' '}
                  <strong className="text-foreground">drive.file</strong> scope to store media directly in your Drive (15 GB+ free quota).
                </li>
                <li>
                  Works either as your <strong className="text-foreground">primary storage</strong>{' '}
                  or as an <strong className="text-foreground">automatic backup</strong> whenever
                  Cloudinary runs out of storage.
                </li>
                <li>
                  Uploaded slides and reels are saved inside your{' '}
                  <strong className="text-foreground">{driveFolderName || 'Regardless'}</strong>{' '}
                  folder and appear in your Storage gallery.
                </li>
              </ol>
            </div>
          </>
        )}

        <div className="lg:col-span-2 space-y-3">
          {feedback && (
            <div
              className={cn(
                'p-2.5 border-2 font-mono text-xs',
                feedback.ok
                  ? 'border-[var(--ok)] bg-[var(--ok)]/10 text-foreground'
                  : 'border-destructive bg-destructive/10 text-destructive'
              )}
            >
              {feedback.message}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2.5">
            <Button
              type="button"
              variant="outline"
              onClick={handleTest}
              disabled={testing || saving}
              className="rounded-none border-2 border-border font-sans font-bold text-xs shadow-[2px_2px_0_0_var(--border)] active:translate-x-[1px] active:translate-y-[1px]"
            >
              {testing ? (
                <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5 mr-1.5" />
              )}
              Test connection
            </Button>

            <Button
              type="submit"
              disabled={saving || testing}
              className="rounded-none border-2 border-border bg-primary text-primary-foreground font-sans font-bold text-xs shadow-[3px_3px_0_0_var(--border)] hover:opacity-90 active:translate-x-[1px] active:translate-y-[1px]"
            >
              {saving ? (
                <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
              ) : (
                <Save className="h-3.5 w-3.5 mr-1.5" />
              )}
              {activeTab === 'google_drive'
                ? 'Save & Connect Google Drive'
                : 'Save & Connect Cloudinary'}
            </Button>
          </div>
        </div>
      </form>
    </div>
  );
}
