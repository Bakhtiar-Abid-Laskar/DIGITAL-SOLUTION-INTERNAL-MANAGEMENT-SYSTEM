'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/lib/supabase';
import {
  Shield,
  User,
  Globe,
  Store,
  Bell,
  CheckCircle2,
  Cloud,
  Send,
  MapPin,
  MessageCircle,
  ArrowRight,
  Lock,
  Wifi,
  WifiOff,
  Smartphone,
  RefreshCw,
} from 'lucide-react';
import {
  checkWebPushSupport,
  subscribeToWebPush,
  unsubscribeFromWebPush,
  WebPushSupportStatus,
} from '@/lib/webPushManager';
import { PageHeader } from '@/components/common/PageHeader';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/common/Card';
import { Input } from '@/components/common/Input';
import { Button } from '@/components/common/Button';
import { useToast } from '@/components/common/ToastProvider';
import { Badge } from '@/components/common/Badge';

interface GeofenceSummary {
  lat: number;
  lng: number;
  radius: number;
}

interface WhatsAppSummary {
  gatewayStatus: string | null;
  phoneNumber: string | null;
  isActive: boolean | null;
}

export default function SettingsPage() {
  const { profile, role } = useAuth();
  const { showToast } = useToast();

  const [profileName, setProfileName] = useState(profile?.name || '');
  const [newPassword, setNewPassword] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  // Shop details
  const [shopName, setShopName] = useState('Digital Solution');
  const [shopAddress, setShopAddress] = useState('');
  const [savingShop, setSavingShop] = useState(false);

  // Web push state
  const [pushStatus, setPushStatus] = useState<WebPushSupportStatus | null>(null);
  const [subscribingWeb, setSubscribingWeb] = useState(false);
  const [sendingTestPush, setSendingTestPush] = useState(false);
  const [testPushResult, setTestPushResult] = useState<{ error?: string } | null>(null);

  // Separate module summaries (Geofence + WhatsApp)
  const [geofenceSummary, setGeofenceSummary] = useState<GeofenceSummary | null>(null);
  const [waSummary, setWaSummary] = useState<WhatsAppSummary>({
    gatewayStatus: null,
    phoneNumber: null,
    isActive: null,
  });

  const refreshPushStatus = useCallback(async () => {
    try {
      const status = await checkWebPushSupport();
      setPushStatus(status);
    } catch {
      // Non-fatal in unsupported browsers
    }
  }, []);

  useEffect(() => {
    void refreshPushStatus();
  }, [refreshPushStatus]);

  useEffect(() => {
    if (role !== 'admin') return;
    let cancelled = false;

    const loadModuleSummaries = async () => {
      try {
        const [{ data: geoData }, { data: waSettingsData }, { data: sessionData }] =
          await Promise.all([
            supabase
              .from('geofence_settings')
              .select('center_lat, center_lng, radius_meters')
              .limit(1)
              .maybeSingle(),
            supabase.from('whatsapp_settings').select('is_active').limit(1).maybeSingle(),
            supabase.auth.getSession(),
          ]);

        if (!cancelled && geoData) {
          setGeofenceSummary({
            lat: Number(geoData.center_lat ?? 0),
            lng: Number(geoData.center_lng ?? 0),
            radius: Number(geoData.radius_meters ?? 50),
          });
        }

        let gatewayStatus: string | null = null;
        let phoneNumber: string | null = null;
        const token = sessionData?.session?.access_token;
        if (token) {
          const res = await fetch('/api/whatsapp/status', {
            headers: { Authorization: `Bearer ${token}` },
            cache: 'no-store',
          }).catch(() => null);
          if (res?.ok) {
            const payload = await res.json().catch(() => null);
            gatewayStatus = payload?.status || null;
            phoneNumber = payload?.phoneNumber || null;
          }
        }

        if (!cancelled) {
          setWaSummary({
            gatewayStatus,
            phoneNumber,
            isActive: waSettingsData?.is_active ?? null,
          });
        }
      } catch {
        // Non-fatal summary fetch
      }
    };

    void loadModuleSummaries();
    return () => {
      cancelled = true;
    };
  }, [role]);

  const handleToggleWebPush = async () => {
    if (!pushStatus) return;
    setSubscribingWeb(true);
    try {
      if (pushStatus.isSubscribed) {
        await unsubscribeFromWebPush();
        showToast('Web push notifications disabled', 'info');
      } else {
        const res = await subscribeToWebPush();
        if (res.success) {
          showToast(res.message || 'Web push enabled successfully!', 'success');
        } else {
          showToast(res.message || 'Failed to enable web push', 'error');
        }
      }
      await refreshPushStatus();
    } catch (err: any) {
      showToast(err.message || 'Error configuring web push', 'error');
    } finally {
      setSubscribingWeb(false);
    }
  };

  const handleSendTestPush = async () => {
    if (!profile?.id) {
      showToast('Profile not loaded', 'error');
      return;
    }
    setSendingTestPush(true);
    setTestPushResult(null);
    try {
      const { data, error } = await supabase.functions.invoke('send-notification', {
        body: {
          user_ids: [profile.id],
          title: 'Digital Solution Diagnostic Test',
          body: 'Unified Push Test: Verified across Android, iOS Safari PWA, and Web.',
          data: { test: true, timestamp: Date.now() },
        },
      });

      if (error) throw error;
      setTestPushResult(data);
      showToast('Diagnostic test push dispatched successfully!', 'success');
    } catch (err: any) {
      setTestPushResult({ error: err.message || 'Failed to dispatch test notification' });
      showToast(err.message || 'Failed to dispatch test notification', 'error');
    } finally {
      setSendingTestPush(false);
    }
  };

  useEffect(() => {
    if (profile?.name) {
      setProfileName(profile.name);
    }
  }, [profile?.name]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const savedName = localStorage.getItem('repairshop_shop_name');
      const savedAddr = localStorage.getItem('repairshop_shop_address');
      if (savedName) setShopName(savedName);
      if (savedAddr) setShopAddress(savedAddr);
    }
  }, []);

  const handleSaveProfile = async () => {
    if (!profile?.id) {
      showToast('User profile not loaded.', 'error');
      return;
    }
    if (!profileName.trim()) {
      showToast('Full name cannot be empty.', 'error');
      return;
    }
    setSavingProfile(true);
    try {
      const { error: profileError } = await supabase
        .from('users')
        .update({
          name: profileName.trim(),
          updated_at: new Date().toISOString(),
        })
        .eq('id', profile.id);

      if (profileError) throw profileError;

      if (newPassword.trim().length > 0) {
        if (newPassword.length < 6) {
          throw new Error('Password must be at least 6 characters long.');
        }
        const { error: authError } = await supabase.auth.updateUser({
          password: newPassword,
        });
        if (authError) throw authError;
      }

      showToast('Profile updated successfully', 'success');
      setNewPassword('');
    } catch (err: any) {
      showToast(err.message || 'Failed to update profile', 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSaveShop = async () => {
    if (!shopName.trim()) {
      showToast('Shop name cannot be empty.', 'error');
      return;
    }
    setSavingShop(true);
    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem('repairshop_shop_name', shopName.trim());
        localStorage.setItem('repairshop_shop_address', shopAddress.trim());
      }
      showToast('Shop details updated successfully', 'success');
    } catch (err: any) {
      showToast(err.message || 'Failed to update shop details', 'error');
    } finally {
      setSavingShop(false);
    }
  };

  return (
    <div className="space-y-6 w-full pb-10">
      <PageHeader
        title="System Settings"
        description="Manage your account, shop identity, push notifications, and connected modules."
      />

      {/* Dedicated Admin Sub-Pages Hub */}
      {role === 'admin' && (
        <section aria-label="Settings Modules" className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Link
            href="/settings/geofence"
            className="group bg-admin-bg-surface border border-admin-border rounded-xl p-5 shadow-subtle hover:border-admin-accent/60 hover:shadow-card transition-all flex items-start justify-between gap-4"
          >
            <div className="flex items-start gap-3.5 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-admin-accent-dim text-admin-accent-text flex items-center justify-center shrink-0">
                <MapPin size={20} />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-bold text-admin-text-primary group-hover:text-admin-accent-text transition-colors">
                    Geofence &amp; Attendance Location
                  </h2>
                  {geofenceSummary ? (
                    <Badge variant="success">{geofenceSummary.radius} m radius</Badge>
                  ) : (
                    <Badge variant="warning">Setup required</Badge>
                  )}
                </div>
                <p className="text-xs text-admin-text-secondary mt-1 leading-relaxed">
                  {geofenceSummary
                    ? `Shop pin set at ${geofenceSummary.lat.toFixed(5)}, ${geofenceSummary.lng.toFixed(5)} for technician & receptionist check-ins.`
                    : 'Pin your shop coordinates on the map and set the allowed check-in radius.'}
                </p>
              </div>
            </div>
            <ArrowRight
              size={18}
              className="text-admin-text-muted group-hover:text-admin-accent-text group-hover:translate-x-0.5 transition-all shrink-0 mt-1"
            />
          </Link>

          <Link
            href="/settings/whatsapp"
            className="group bg-admin-bg-surface border border-admin-border rounded-xl p-5 shadow-subtle hover:border-admin-accent/60 hover:shadow-card transition-all flex items-start justify-between gap-4"
          >
            <div className="flex items-start gap-3.5 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200/80 flex items-center justify-center shrink-0">
                <MessageCircle size={20} />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-bold text-admin-text-primary group-hover:text-admin-accent-text transition-colors">
                    WhatsApp Gateway &amp; Alerts
                  </h2>
                  {waSummary.gatewayStatus === 'CONNECTED' ? (
                    <Badge variant="success" className="gap-1">
                      <Wifi size={11} /> Connected
                    </Badge>
                  ) : waSummary.gatewayStatus ? (
                    <Badge variant="warning" className="gap-1">
                      <WifiOff size={11} /> {waSummary.gatewayStatus.replace('_', ' ')}
                    </Badge>
                  ) : waSummary.isActive === false ? (
                    <Badge variant="neutral">Paused</Badge>
                  ) : (
                    <Badge variant="neutral">Configure</Badge>
                  )}
                </div>
                <p className="text-xs text-admin-text-secondary mt-1 leading-relaxed">
                  {waSummary.phoneNumber
                    ? `Linked to +${waSummary.phoneNumber}. Manage triggers, Google review link & outbox logs.`
                    : 'Link your shop WhatsApp number via QR or pairing code, configure automated customer alerts, and inspect outbox delivery.'}
                </p>
              </div>
            </div>
            <ArrowRight
              size={18}
              className="text-admin-text-muted group-hover:text-admin-accent-text group-hover:translate-x-0.5 transition-all shrink-0 mt-1"
            />
          </Link>
        </section>
      )}

      {/* Core Settings Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* Left Column */}
        <div className="space-y-6">
          <Card className="rounded-xl shadow-subtle">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <User className="text-admin-accent" size={18} /> My Profile
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-admin-text-secondary mb-1.5">
                  Email Address
                </label>
                <Input
                  type="email"
                  value={profile?.email || ''}
                  disabled
                  className="bg-admin-bg-subtle text-admin-text-muted"
                />
                <p className="text-xs text-admin-text-muted mt-1">
                  Account email is locked for audit integrity.
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-admin-text-secondary mb-1.5">
                  Full Name
                </label>
                <Input
                  type="text"
                  value={profileName}
                  onChange={(e) => setProfileName(e.target.value)}
                  placeholder="Enter your display name"
                />
              </div>

              <div className="pt-3 border-t border-admin-border">
                <label className="block text-xs font-semibold uppercase tracking-wide text-admin-text-secondary mb-1.5">
                  Change Password
                </label>
                <Input
                  type="password"
                  placeholder="Leave blank to keep current password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                />
              </div>

              <div className="pt-2 flex justify-end">
                <Button onClick={handleSaveProfile} isLoading={savingProfile}>
                  Save Profile
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card className="rounded-xl shadow-subtle">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Store className="text-admin-accent" size={18} /> Shop Details
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-admin-text-secondary mb-1.5">
                  Shop Name
                </label>
                <Input
                  type="text"
                  value={shopName}
                  onChange={(e) => setShopName(e.target.value)}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-admin-text-secondary mb-1.5">
                  Branch Address
                </label>
                <Input
                  type="text"
                  placeholder="Enter shop street address"
                  value={shopAddress}
                  onChange={(e) => setShopAddress(e.target.value)}
                />
                <p className="text-xs text-admin-text-muted mt-1">
                  Saved in this browser for local display preferences.
                </p>
              </div>

              <div className="pt-2 flex justify-end">
                <Button onClick={handleSaveShop} isLoading={savingShop} variant="outline">
                  Save Shop Details
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Right Column */}
        <div className="space-y-6">
          <Card className="rounded-xl shadow-subtle">
            <CardHeader>
              <CardTitle className="flex items-center justify-between gap-2 text-base">
                <span className="flex items-center gap-2">
                  <Bell className="text-admin-accent" size={18} /> Browser Push Notifications
                </span>
                {pushStatus && (
                  <Badge variant={pushStatus.isSubscribed ? 'success' : 'neutral'}>
                    {pushStatus.isSubscribed ? 'Subscribed' : 'Not Subscribed'}
                  </Badge>
                )}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-admin-bg-subtle border border-admin-border">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Smartphone size={18} className="text-admin-text-secondary shrink-0" />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-admin-text-primary">
                      This Browser Session
                    </p>
                    <p className="text-xs text-admin-text-secondary truncate">
                      {pushStatus
                        ? pushStatus.supported
                          ? `Permission: ${pushStatus.permission}`
                          : 'Web Push not supported in this browser'
                        : 'Checking browser support...'}
                    </p>
                  </div>
                </div>
                <Button
                  size="sm"
                  variant={pushStatus?.isSubscribed ? 'outline' : 'primary'}
                  onClick={() => void handleToggleWebPush()}
                  isLoading={subscribingWeb}
                  disabled={!pushStatus?.supported}
                >
                  {pushStatus?.isSubscribed ? 'Disable Push' : 'Enable Push'}
                </Button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <p className="text-xs text-admin-text-secondary">
                  Send a diagnostic notification to verify web &amp; mobile push delivery for your account.
                </p>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void refreshPushStatus()}
                    leftIcon={<RefreshCw size={14} />}
                  >
                    Refresh
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => void handleSendTestPush()}
                    isLoading={sendingTestPush}
                    leftIcon={<Send size={14} />}
                  >
                    Send Test Push
                  </Button>
                </div>
              </div>

              {testPushResult && (
                <div
                  className={`text-xs rounded-lg p-3 border ${
                    testPushResult.error
                      ? 'bg-red-50 border-red-200 text-red-700'
                      : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  }`}
                >
                  {testPushResult.error
                    ? `Diagnostic failed: ${testPushResult.error}`
                    : 'Diagnostic push sent! Check your registered devices or browser notification tray.'}
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="rounded-xl shadow-subtle">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Globe className="text-admin-accent" size={18} /> Environment &amp; Security
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex items-center justify-between py-2 border-b border-admin-border">
                <div>
                  <p className="text-sm font-medium text-admin-text-primary">Database Connection</p>
                  <p className="text-xs text-admin-text-secondary">Supabase PostgreSQL &amp; Auth</p>
                </div>
                <Badge variant="success" className="gap-1">
                  <CheckCircle2 size={12} /> Connected
                </Badge>
              </div>

              <div className="flex items-center justify-between py-2 border-b border-admin-border">
                <div>
                  <p className="text-sm font-medium text-admin-text-primary">Runtime Mode</p>
                  <p className="text-xs text-admin-text-secondary">Next.js application build</p>
                </div>
                <Badge variant="neutral">
                  {process.env.NODE_ENV === 'development' ? 'Development' : 'Production'}
                </Badge>
              </div>

              <div className="flex items-start gap-2.5 pt-1 text-xs text-admin-text-secondary leading-relaxed">
                <Lock size={15} className="text-admin-accent shrink-0 mt-0.5" />
                <span>
                  Enforced via PostgreSQL Row Level Security (RLS) using your authenticated session. Client apps never bundle service-role keys.
                </span>
              </div>
            </CardContent>
          </Card>

          <Card className="rounded-xl shadow-subtle">
            <CardHeader>
              <CardTitle className="flex items-center justify-between gap-2 text-base">
                <span className="flex items-center gap-2">
                  <Cloud className="text-admin-accent" size={18} /> Google Drive Integration
                </span>
                <Badge variant="neutral">Server Secrets</Badge>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-sm text-admin-text-secondary leading-relaxed">
                Attendance selfies, onsite visit photos, and invoice archives are backed up to Google Drive using OAuth 2.0 refresh tokens stored inside Supabase Edge Function secrets.
              </p>

              <div className="p-3.5 border border-admin-border bg-admin-bg-subtle rounded-xl space-y-2.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-admin-text-muted flex items-center gap-1.5">
                  <Shield size={13} className="text-admin-accent" /> Required Edge Secrets
                </h3>
                <ul className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs font-mono text-admin-text-primary">
                  <li className="px-2.5 py-1.5 bg-admin-bg-surface border border-admin-border rounded-lg truncate">
                    GOOGLE_CLIENT_ID
                  </li>
                  <li className="px-2.5 py-1.5 bg-admin-bg-surface border border-admin-border rounded-lg truncate">
                    GOOGLE_CLIENT_SECRET
                  </li>
                  <li className="px-2.5 py-1.5 bg-admin-bg-surface border border-admin-border rounded-lg truncate">
                    GOOGLE_REFRESH_TOKEN
                  </li>
                </ul>
                <p className="text-xs text-admin-text-muted leading-relaxed">
                  Configure via <code className="bg-admin-bg-surface px-1.5 py-0.5 rounded border border-admin-border">npx supabase secrets set ...</code> or generate tokens with <code className="bg-admin-bg-surface px-1.5 py-0.5 rounded border border-admin-border">node scripts/get-google-refresh-token.mjs</code>.
                </p>
              </div>

              <div className="flex justify-end">
                <a
                  href="https://supabase.com/docs/guides/functions/secrets"
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs font-medium text-admin-accent-text hover:underline"
                >
                  View Supabase Secrets Docs &rarr;
                </a>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
