'use client';

import { useState, useEffect, Suspense } from 'react';
import dynamic from 'next/dynamic';
import { useSearchParams, useRouter } from 'next/navigation';
import { useUser, useClerk } from '@clerk/nextjs';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Separator } from '@/components/ui/separator';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { PageHeader } from '@/components/layout/PageHeader';
import { Bell, Shield, Key, Palette, Database, Loader2 } from 'lucide-react';
import { useTheme } from '@/components/theme-provider';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import { Platform } from '@/types';

const BIO_STORAGE_KEY = 'regardless-user-bio';
const NOTIFICATION_PREFS_STORAGE_KEY = 'regardless-notification-prefs';

const NOTIFICATION_ITEMS = [
  { id: 'email-drafts', label: 'Draft ready for review', desc: 'Get notified when a draft is generated' },
  { id: 'email-scheduled', label: 'Post scheduled', desc: 'Confirmation when posts are scheduled' },
  { id: 'email-published', label: 'Post published', desc: 'Notification when posts go live' },
  { id: 'email-failed', label: 'Publishing failed', desc: 'Alert when a post fails to publish' },
  { id: 'email-weekly', label: 'Weekly digest', desc: "Summary of your week's performance" },
] as const;

type NotificationPrefs = Record<(typeof NOTIFICATION_ITEMS)[number]['id'], boolean>;

const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = {
  'email-drafts': true,
  'email-scheduled': true,
  'email-published': true,
  'email-failed': true,
  'email-weekly': true,
};

function TabPanelSkeleton() {
  return (
    <div className="space-y-4 animate-pulse" aria-busy="true" aria-label="Loading settings panel">
      <div className="h-24 border-2 border-border bg-card" />
      <div className="h-40 border-2 border-border bg-card" />
    </div>
  );
}

const PlatformConnections = dynamic(
  () => import('@/components/platform/PlatformConnections').then((m) => m.PlatformConnections),
  { loading: TabPanelSkeleton }
);
const AiProvidersTab = dynamic(
  () => import('@/components/settings/AiProvidersTab').then((m) => m.AiProvidersTab),
  { loading: TabPanelSkeleton }
);
const CloudinarySetupCard = dynamic(
  () => import('@/components/storage/CloudinarySetupCard').then((m) => m.CloudinarySetupCard),
  { loading: TabPanelSkeleton }
);
const McpIntegrationCard = dynamic(
  () => import('@/components/settings/McpIntegrationCard').then((m) => m.McpIntegrationCard),
  { loading: TabPanelSkeleton }
);

function SettingsPageInner() {
  const { theme, setTheme, isDark } = useTheme();
  const { toast } = useToast();
  const { user } = useUser();
  const clerk = useClerk();
  const searchParams = useSearchParams();
  const router = useRouter();
  const tabParam = searchParams.get('tab');
  const [activeTab, setActiveTab] = useState(
    tabParam && ['profile', 'platforms', 'ai', 'storage', 'notifications', 'advanced'].includes(tabParam)
      ? tabParam
      : 'profile'
  );
  const [connections, setConnections] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [bio, setBio] = useState('Social media content creator');
  const [notificationPrefs, setNotificationPrefs] = useState<NotificationPrefs>(DEFAULT_NOTIFICATION_PREFS);
  const [isExporting, setIsExporting] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);

  useEffect(() => {
    try {
      const savedBio = localStorage.getItem(BIO_STORAGE_KEY);
      if (savedBio !== null) setBio(savedBio);
      const savedPrefs = localStorage.getItem(NOTIFICATION_PREFS_STORAGE_KEY);
      if (savedPrefs) {
        const parsed = JSON.parse(savedPrefs);
        if (parsed && typeof parsed === 'object') {
          setNotificationPrefs({ ...DEFAULT_NOTIFICATION_PREFS, ...parsed });
        }
      }
    } catch {
      // Ignore storage access errors
    }
  }, []);

  useEffect(() => {
    const tab = searchParams.get('tab');
    if (tab && ['profile', 'platforms', 'ai', 'storage', 'notifications', 'advanced'].includes(tab)) {
      setActiveTab(tab);
    }
  }, [searchParams]);

  useEffect(() => {
    fetchConnections();
  }, []);

  // Handle Composio OAuth callback: ?connected=INSTAGRAM&status=success
  useEffect(() => {
    const connected = searchParams.get('connected') as Platform | null;
    const status = searchParams.get('status');

    if (connected && status === 'success') {
      fetch('/api/platforms', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ platform: connected }),
      })
        .then(() => {
          fetchConnections();
          setActiveTab('platforms');
          router.replace('/settings?tab=platforms');
        })
        .catch(console.error);
    }
  }, [searchParams, router]);

  const fetchConnections = async () => {
    try {
      const res = await fetch('/api/platforms');
      const data = await res.json();
      if (data.connections) {
        setConnections(data.connections);
      }
    } catch (error) {
      console.error('Failed to fetch connections:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleSaveProfile = () => {
    try {
      localStorage.setItem(BIO_STORAGE_KEY, bio);
      toast({
        title: 'Profile saved',
        description: 'Your bio preference has been saved locally.',
      });
    } catch {
      toast({
        title: 'Save failed',
        description: 'Could not save profile preferences in this browser.',
        variant: 'destructive',
      });
    }
  };

  const handleOpenAccountSecurity = () => {
    try {
      clerk.openUserProfile();
    } catch {
      toast({
        title: 'Account management unavailable',
        description: 'Use the profile avatar menu in the top-right corner to manage security.',
      });
    }
  };

  const handleNotificationToggle = (
    id: (typeof NOTIFICATION_ITEMS)[number]['id'],
    checked: boolean
  ) => {
    const nextPrefs = { ...notificationPrefs, [id]: checked };
    setNotificationPrefs(nextPrefs);
    try {
      localStorage.setItem(NOTIFICATION_PREFS_STORAGE_KEY, JSON.stringify(nextPrefs));
      toast({
        title: 'Preference updated',
        description: 'Notification preference saved.',
      });
    } catch {
      toast({
        title: 'Save failed',
        description: 'Could not persist notification preference.',
        variant: 'destructive',
      });
    }
  };

  const handleExportData = async () => {
    setIsExporting(true);
    try {
      const [draftsRes, ideasRes, historyRes] = await Promise.all([
        fetch('/api/drafts'),
        fetch('/api/ideas'),
        fetch('/api/history?page=1&limit=100'),
      ]);
      const [drafts, ideas, history] = await Promise.all([
        draftsRes.ok ? draftsRes.json() : { posts: [] },
        ideasRes.ok ? ideasRes.json() : { ideas: [] },
        historyRes.ok ? historyRes.json() : { posts: [] },
      ]);

      const payload = {
        exportedAt: new Date().toISOString(),
        account: {
          name: user?.fullName || user?.firstName || null,
          email: user?.primaryEmailAddress?.emailAddress || null,
          bio,
        },
        drafts: drafts.posts || [],
        ideas: ideas.ideas || [],
        history: history.posts || [],
      };

      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `regardless-export-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);

      toast({ title: 'Export complete', description: 'Your data archive has been downloaded.' });
    } catch (error) {
      console.error('Export failed:', error);
      toast({
        title: 'Export failed',
        description: 'Could not export your workspace data.',
        variant: 'destructive',
      });
    } finally {
      setIsExporting(false);
    }
  };

  const handleConnect = async (platform: Platform) => {
    try {
      const res = await fetch('/api/platforms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ platform }),
      });
      const data = await res.json();
      if (data.authUrl) {
        window.location.href = data.authUrl;
      } else if (data.error) {
        toast({
          title: `Failed to connect ${platform}`,
          description: data.error,
          variant: 'destructive',
        });
      }
    } catch (error) {
      console.error('Connect failed:', error);
      toast({
        title: 'Connection Error',
        description: `Network error connecting to ${platform}`,
        variant: 'destructive',
      });
    }
  };

  const handleDisconnect = async (platform: Platform) => {
    try {
      await fetch(`/api/platforms?platform=${platform}`, {
        method: 'DELETE',
      });
      fetchConnections();
    } catch (error) {
      console.error('Disconnect failed:', error);
    }
  };

  const handleRefresh = async (platform: Platform) => {
    try {
      await fetch('/api/platforms', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ platform }),
      });
    } catch (error) {
      console.error('Refresh failed:', error);
    } finally {
      fetchConnections();
    }
  };

  const SETTINGS_TABS = [
    { id: 'profile', label: 'Profile' },
    { id: 'platforms', label: 'Platforms' },
    { id: 'ai', label: 'AI providers' },
    { id: 'storage', label: 'Storage' },
    { id: 'notifications', label: 'Notifications' },
    { id: 'advanced', label: 'Advanced' },
  ];

  const displayName = user?.fullName || user?.firstName || 'Not set';
  const displayEmail = user?.primaryEmailAddress?.emailAddress || 'No email available';

  return (
    <div className="max-w-[1160px] w-full mx-auto space-y-6 pb-8">
      <PageHeader
        title="Settings"
        description="Manage your account, platforms, AI providers, storage, and appearance."
      />

      {/* Segmented tab control */}
      <div
        className="flex border-2 border-border bg-card overflow-x-auto w-max max-w-full no-scrollbar select-none"
        role="tablist"
        aria-label="Settings navigation"
      >
        {SETTINGS_TABS.map((tab, idx) => {
          const isSelected = activeTab === tab.id;
          const isLast = idx === SETTINGS_TABS.length - 1;
          return (
            <button
              key={tab.id}
              role="tab"
              aria-selected={isSelected}
              onClick={() => {
                setActiveTab(tab.id);
                router.replace(`/settings?tab=${tab.id}`, { scroll: false });
              }}
              className={cn(
                'flex items-center gap-2 px-[18px] py-[9px] font-sans font-bold text-sm cursor-pointer whitespace-nowrap transition-none focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
                !isLast && 'border-r-2 border-border',
                isSelected
                  ? 'bg-foreground text-background'
                  : 'bg-card text-foreground hover:bg-muted'
              )}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {activeTab === 'profile' && (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Profile</CardTitle>
              <CardDescription>Manage your account information</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="name">Name</Label>
                  <Input id="name" value={displayName} disabled />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="email">Email</Label>
                  <Input id="email" type="email" value={displayEmail} disabled />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="bio" className="text-xs font-mono font-bold uppercase tracking-wider">Bio</Label>
                <textarea
                  id="bio"
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  className="w-full min-h-[100px] p-2 border border-border rounded-none bg-surface text-foreground font-mono text-xs focus:ring-1 focus:ring-primary focus:outline-none"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" onClick={handleSaveProfile}>
                  Save Changes
                </Button>
                <Button type="button" variant="outline" onClick={handleOpenAccountSecurity}>
                  Edit name or email
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Shield className="h-5 w-5" />
                Security
              </CardTitle>
              <CardDescription>Manage your password and security settings via Clerk</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="font-medium">Two-Factor Authentication</p>
                  <p className="text-sm text-muted-foreground">Add an extra layer of security</p>
                </div>
                <Button type="button" variant="outline" onClick={handleOpenAccountSecurity}>
                  Manage 2FA
                </Button>
              </div>
              <Separator />
              <div className="flex items-center justify-between">
                <div>
                  <p className="font-medium">Change Password</p>
                  <p className="text-sm text-muted-foreground">Update your password</p>
                </div>
                <Button type="button" variant="outline" onClick={handleOpenAccountSecurity}>
                  Change
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {activeTab === 'platforms' && (
        <div className="space-y-6">
          {loading ? (
            <div
              className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 animate-pulse"
              aria-busy="true"
              aria-label="Loading platform connections"
            >
              {[1, 2, 3].map((idx) => (
                <div key={idx} className="h-44 border-2 border-border bg-card p-4 space-y-3">
                  <div className="h-5 w-32 bg-muted" />
                  <div className="h-3 w-44 bg-muted/70" />
                  <div className="h-9 w-full bg-muted mt-6" />
                </div>
              ))}
            </div>
          ) : (
            <PlatformConnections
              userId={user?.id || 'current-user'}
              connections={connections}
              onConnect={handleConnect}
              onDisconnect={handleDisconnect}
              onRefresh={handleRefresh}
            />
          )}
        </div>
      )}

      {activeTab === 'ai' && (
        <div className="space-y-6">
          <AiProvidersTab />
        </div>
      )}

      {activeTab === 'storage' && (
        <div className="space-y-6">
          <CloudinarySetupCard />
        </div>
      )}

      {activeTab === 'notifications' && (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Bell className="h-5 w-5" />
                Notifications
              </CardTitle>
              <CardDescription>Choose what notifications you receive (saved in this browser)</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {NOTIFICATION_ITEMS.map((item) => (
                <div key={item.id} className="flex items-center justify-between">
                  <div>
                    <p className="font-medium">{item.label}</p>
                    <p className="text-sm text-muted-foreground">{item.desc}</p>
                  </div>
                  <Switch
                    checked={notificationPrefs[item.id]}
                    onCheckedChange={(checked) => handleNotificationToggle(item.id, checked)}
                  />
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      )}

      {activeTab === 'advanced' && (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Database className="h-5 w-5" />
                Data & Privacy
              </CardTitle>
              <CardDescription>Manage your data and privacy settings</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="font-medium">Export Data</p>
                  <p className="text-sm text-muted-foreground">Download your drafts, ideas, and post history as JSON</p>
                </div>
                <Button type="button" variant="outline" onClick={handleExportData} disabled={isExporting}>
                  {isExporting ? (
                    <>
                      <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />
                      Exporting...
                    </>
                  ) : (
                    'Export'
                  )}
                </Button>
              </div>
              <Separator />
              <div className="flex items-center justify-between">
                <div>
                  <p className="font-medium text-destructive">Delete Account</p>
                  <p className="text-sm text-muted-foreground">Permanently delete your account and all data</p>
                </div>
                <Button type="button" variant="destructive" onClick={() => setDeleteDialogOpen(true)}>
                  Delete Account
                </Button>
              </div>
            </CardContent>
          </Card>

          <McpIntegrationCard />

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Key className="h-5 w-5" />
                AI Providers & Task Routing
              </CardTitle>
              <CardDescription>
                Ollama Cloud, Higgsfield AI, and Composio (Google Gemini & Veo)
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-xs font-mono text-muted-foreground leading-relaxed">
                Connect your Ollama Cloud API Key for text drafting & chat, Higgsfield AI credentials
                for reel creation & slide images, and Composio for Google Gemini & Veo video generation.
                Customize which provider executes each generation workflow in the dedicated AI Providers tab.
              </p>
              <Button
                type="button"
                onClick={() => {
                  setActiveTab('ai');
                  router.push('/settings?tab=ai');
                }}
                className="font-mono text-xs uppercase font-bold"
              >
                Configure AI Providers & Routing
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Palette className="h-5 w-5" />
                Appearance
              </CardTitle>
              <CardDescription>Customize how Regardless looks</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="font-medium">Dark Mode</p>
                  <p className="text-sm text-muted-foreground">Toggle dark theme across the application</p>
                </div>
                <Switch
                  checked={isDark}
                  onCheckedChange={(checked) => setTheme(checked ? 'dark' : 'light')}
                />
              </div>
              <div className="flex items-center justify-between">
                <div>
                  <p className="font-medium">Theme Setting</p>
                  <p className="text-sm text-muted-foreground">Current: {theme.toUpperCase()}</p>
                </div>
                <div className="flex gap-2">
                  <Button
                    variant={theme === 'light' ? 'default' : 'outline'}
                    size="sm"
                    onClick={() => setTheme('light')}
                  >
                    Light
                  </Button>
                  <Button
                    variant={theme === 'dark' ? 'default' : 'outline'}
                    size="sm"
                    onClick={() => setTheme('dark')}
                  >
                    Dark
                  </Button>
                  <Button
                    variant={theme === 'system' ? 'default' : 'outline'}
                    size="sm"
                    onClick={() => setTheme('system')}
                  >
                    System
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      <ConfirmDialog
        open={deleteDialogOpen}
        onOpenChange={setDeleteDialogOpen}
        title="Manage account deletion"
        description="Account deletion is handled securely in your Clerk account profile. Continue to open your profile settings?"
        confirmLabel="Open Account Profile"
        variant="destructive"
        onConfirm={() => {
          setDeleteDialogOpen(false);
          handleOpenAccountSecurity();
        }}
      />
    </div>
  );
}

export default function SettingsPage() {
  return (
    <Suspense fallback={<div className="flex items-center justify-center h-64"><Loader2 className="h-8 w-8 animate-spin" /></div>}>
      <SettingsPageInner />
    </Suspense>
  );
}
