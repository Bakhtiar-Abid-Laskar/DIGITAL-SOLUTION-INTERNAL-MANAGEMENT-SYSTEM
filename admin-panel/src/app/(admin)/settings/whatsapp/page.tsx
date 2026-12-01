"use client";

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  FileText,
  KeyRound,
  Link2Off,
  MessageCircle,
  QrCode,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldAlert,
  Smartphone,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import { PageHeader } from '@/components/common/PageHeader';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/common/Card';
import { Button } from '@/components/common/Button';
import { Input } from '@/components/common/Input';
import { Badge } from '@/components/common/Badge';
import { EmptyState } from '@/components/common/EmptyState';
import { ConfirmationModal } from '@/components/common/ConfirmationModal';
import { useToast } from '@/components/common/ToastProvider';

type GatewaySessionStatus =
  | 'DISCONNECTED'
  | 'INITIALIZING'
  | 'QR_READY'
  | 'CODE_READY'
  | 'AUTHENTICATING'
  | 'CONNECTED'
  | 'FAILED';

interface GatewayStatusPayload {
  tenantId?: string;
  status: GatewaySessionStatus;
  phoneNumber: string | null;
  qrDataUrl: string | null;
  pairingCode: string | null;
  lastError: string | null;
  updatedAt: string | null;
  notConfigured?: boolean;
}

interface WhatsAppSettingsState {
  id?: string;
  is_active: boolean;
  google_review_url: string;
  notify_job_created: boolean;
  notify_job_status_changed: boolean;
  notify_job_completed: boolean;
  notify_device_delivered: boolean;
  notify_review_link: boolean;
  notify_sale_created: boolean;
  notify_invoice_pdf: boolean;
  notify_payment_pending: boolean;
}

interface OutboxLogRow {
  id: string;
  created_at: string;
  scheduled_at: string | null;
  sent_at: string | null;
  to_number: string;
  customer_name: string | null;
  kind: string | null;
  event_type: string | null;
  status: string;
  attempts: number | null;
  max_attempts: number | null;
  last_error: string | null;
  error_detail: string | null;
  attachment_name: string | null;
  storage_bucket: string | null;
  storage_path: string | null;
  wa_message_id: string | null;
}

const DEFAULT_SETTINGS: WhatsAppSettingsState = {
  is_active: true,
  google_review_url: '',
  notify_job_created: true,
  notify_job_status_changed: true,
  notify_job_completed: true,
  notify_device_delivered: true,
  notify_review_link: true,
  notify_sale_created: true,
  notify_invoice_pdf: true,
  notify_payment_pending: true,
};

const STATUS_BADGE_MAP: Record<
  GatewaySessionStatus,
  { variant: 'success' | 'warning' | 'danger' | 'neutral' | 'accent'; label: string }
> = {
  CONNECTED: { variant: 'success', label: 'Connected' },
  QR_READY: { variant: 'warning', label: 'QR Ready — Scan Now' },
  CODE_READY: { variant: 'warning', label: 'Pairing Code Ready' },
  INITIALIZING: { variant: 'accent', label: 'Initializing...' },
  AUTHENTICATING: { variant: 'accent', label: 'Authenticating...' },
  DISCONNECTED: { variant: 'neutral', label: 'Disconnected' },
  FAILED: { variant: 'danger', label: 'Failed' },
};

const OUTBOX_STATUS_BADGE: Record<
  string,
  'default' | 'success' | 'warning' | 'danger' | 'neutral' | 'accent'
> = {
  queued: 'warning',
  pending: 'warning',
  sending: 'accent',
  sent: 'accent',
  delivered: 'success',
  read: 'success',
  failed: 'danger',
};

const TRANSITION_STATES = new Set<GatewaySessionStatus>([
  'INITIALIZING',
  'QR_READY',
  'CODE_READY',
  'AUTHENTICATING',
]);

export default function WhatsAppSettingsPage() {
  const { role } = useAuth();
  const { showToast } = useToast();

  // Gateway connection state
  const [gatewayState, setGatewayState] = useState<GatewayStatusPayload>({
    status: 'DISCONNECTED',
    phoneNumber: null,
    qrDataUrl: null,
    pairingCode: null,
    lastError: null,
    updatedAt: null,
  });
  const [gatewayLoading, setGatewayLoading] = useState(true);
  const [gatewayActionBusy, setGatewayActionBusy] = useState(false);
  const [gatewayConfigError, setGatewayConfigError] = useState<string | null>(null);
  const [socketLive, setSocketLive] = useState(false);
  const [linkMode, setLinkMode] = useState<'qr' | 'pair'>('qr');
  const [pairPhone, setPairPhone] = useState('');
  const [confirmWipeOpen, setConfirmWipeOpen] = useState(false);

  // Settings toggles state
  const [settings, setSettings] = useState<WhatsAppSettingsState>(DEFAULT_SETTINGS);
  const [loadingSettings, setLoadingSettings] = useState(true);
  const [savingSettings, setSavingSettings] = useState(false);

  // Test send state
  const [testPhone, setTestPhone] = useState('');
  const [sendingTest, setSendingTest] = useState(false);

  // Outbox state
  const [outboxRows, setOutboxRows] = useState<OutboxLogRow[]>([]);
  const [outboxFilter, setOutboxFilter] = useState<string>('all');
  const [loadingOutbox, setLoadingOutbox] = useState(false);
  const [retryingIds, setRetryingIds] = useState<Set<string>>(new Set());

  const socketRef = useRef<{ disconnect: () => void } | null>(null);

  const getAccessToken = useCallback(async (): Promise<string | null> => {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    return session?.access_token || null;
  }, []);

  const fetchGatewayStatus = useCallback(async () => {
    try {
      const token = await getAccessToken();
      if (!token) return;

      const res = await fetch('/api/whatsapp/status', {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setGatewayConfigError(data?.error || 'Unable to check WhatsApp gateway status');
        return;
      }

      setGatewayConfigError(null);
      setGatewayState({
        tenantId: data.tenantId,
        status: data.status || 'DISCONNECTED',
        phoneNumber: data.phoneNumber || null,
        qrDataUrl: data.qrDataUrl || null,
        pairingCode: data.pairingCode || null,
        lastError: data.lastError || null,
        updatedAt: data.updatedAt || null,
      });
    } catch (err) {
      setGatewayConfigError((err as Error).message);
    } finally {
      setGatewayLoading(false);
    }
  }, [getAccessToken]);

  const fetchSettings = useCallback(async () => {
    setLoadingSettings(true);
    try {
      const { data, error } = await supabase
        .from('whatsapp_settings')
        .select(
          'id, is_active, google_review_url, notify_job_created, notify_job_status_changed, notify_job_completed, notify_device_delivered, notify_review_link, notify_sale_created, notify_invoice_pdf, notify_payment_pending'
        )
        .limit(1)
        .maybeSingle();

      if (error) {
        showToast('Failed to load notification settings', 'error');
        return;
      }
      if (data) {
        setSettings({
          id: data.id,
          is_active: data.is_active ?? true,
          google_review_url: data.google_review_url || '',
          notify_job_created: data.notify_job_created ?? true,
          notify_job_status_changed: data.notify_job_status_changed ?? true,
          notify_job_completed: data.notify_job_completed ?? true,
          notify_device_delivered: data.notify_device_delivered ?? true,
          notify_review_link: data.notify_review_link ?? true,
          notify_sale_created: data.notify_sale_created ?? true,
          notify_invoice_pdf: data.notify_invoice_pdf ?? true,
          notify_payment_pending: data.notify_payment_pending ?? true,
        });
      }
    } finally {
      setLoadingSettings(false);
    }
  }, [showToast]);

  const fetchOutbox = useCallback(async () => {
    setLoadingOutbox(true);
    try {
      let query = supabase
        .from('whatsapp_messages')
        .select(
          'id, created_at, scheduled_at, sent_at, to_number, customer_name, kind, event_type, status, attempts, max_attempts, last_error, error_detail, attachment_name, storage_bucket, storage_path, wa_message_id'
        )
        .order('created_at', { ascending: false })
        .limit(40);

      if (outboxFilter !== 'all') {
        query = query.eq('status', outboxFilter);
      }

      const { data, error } = await query;
      if (error) {
        showToast(`Failed to load outbox log: ${error.message}`, 'error');
        return;
      }
      setOutboxRows((data as OutboxLogRow[]) || []);
    } finally {
      setLoadingOutbox(false);
    }
  }, [outboxFilter, showToast]);

  // Initial loads
  useEffect(() => {
    if (role !== 'admin') return;
    void fetchGatewayStatus();
    void fetchSettings();
  }, [role, fetchGatewayStatus, fetchSettings]);

  useEffect(() => {
    if (role !== 'admin') return;
    void fetchOutbox();
  }, [role, fetchOutbox]);

  // Live Socket.IO connection for QR/pairing/status updates when NEXT_PUBLIC_WA_GATEWAY_URL is set
  useEffect(() => {
    if (role !== 'admin') return;
    const publicGatewayUrl = process.env.NEXT_PUBLIC_WA_GATEWAY_URL?.trim();
    if (!publicGatewayUrl) return;

    let cancelled = false;

    async function connectSocket() {
      const token = await getAccessToken();
      if (!token || cancelled) return;

      const { io } = await import('socket.io-client');
      if (cancelled) return;

      const socket = io(publicGatewayUrl!, {
        transports: ['websocket', 'polling'],
        reconnectionDelayMax: 10_000,
      });
      socketRef.current = socket;

      socket.on('connect', () => {
        socket.emit('join:tenant', { token }, (ack?: { ok?: boolean }) => {
          if (!cancelled && ack?.ok) {
            setSocketLive(true);
          }
        });
      });

      socket.on('disconnect', () => {
        if (!cancelled) setSocketLive(false);
      });

      socket.on('whatsapp:status', (payload: GatewayStatusPayload) => {
        if (cancelled || !payload) return;
        setGatewayState(payload);
        setGatewayConfigError(null);
      });

      socket.on('whatsapp:qr', (payload: { qrDataUrl?: string }) => {
        if (cancelled || !payload?.qrDataUrl) return;
        setGatewayState((prev) => ({
          ...prev,
          status: 'QR_READY',
          qrDataUrl: payload.qrDataUrl || null,
          lastError: null,
        }));
      });

      socket.on('whatsapp:pairing_code', (payload: { pairingCode?: string }) => {
        if (cancelled || !payload?.pairingCode) return;
        setGatewayState((prev) => ({
          ...prev,
          status: 'CODE_READY',
          pairingCode: payload.pairingCode || null,
          lastError: null,
        }));
      });

      socket.on('whatsapp:authenticated', (payload: { phoneNumber?: string | null }) => {
        if (cancelled) return;
        setGatewayState((prev) => ({
          ...prev,
          status: 'AUTHENTICATING',
          phoneNumber: payload?.phoneNumber || prev.phoneNumber,
          qrDataUrl: null,
          pairingCode: null,
          lastError: null,
        }));
      });

      socket.on('whatsapp:ready', (payload: { phoneNumber?: string | null }) => {
        if (cancelled) return;
        setGatewayState((prev) => ({
          ...prev,
          status: 'CONNECTED',
          phoneNumber: payload?.phoneNumber || prev.phoneNumber,
          qrDataUrl: null,
          pairingCode: null,
          lastError: null,
        }));
        showToast('WhatsApp connected successfully!', 'success');
      });

      socket.on('whatsapp:disconnected', (payload: { reason?: string }) => {
        if (cancelled) return;
        setGatewayState((prev) => ({
          ...prev,
          status: 'DISCONNECTED',
          qrDataUrl: null,
          pairingCode: null,
          lastError: payload?.reason ? `Disconnected (${payload.reason})` : prev.lastError,
        }));
      });
    }

    void connectSocket();

    return () => {
      cancelled = true;
      setSocketLive(false);
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
      }
    };
  }, [role, getAccessToken, showToast]);

  // Fallback polling while linking/transitioning (or if Socket.IO isn't live)
  useEffect(() => {
    if (role !== 'admin') return;
    if (!TRANSITION_STATES.has(gatewayState.status)) return;

    const timer = setInterval(() => {
      void fetchGatewayStatus();
    }, 3000);
    return () => clearInterval(timer);
  }, [role, gatewayState.status, fetchGatewayStatus]);

  const callGatewayPost = async (path: string, body: Record<string, unknown>) => {
    setGatewayActionBusy(true);
    try {
      const token = await getAccessToken();
      if (!token) {
        showToast('Session expired, please sign in again', 'error');
        return null;
      }

      const res = await fetch(path, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(body),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data?.error || 'Gateway action failed', 'error');
        return null;
      }

      if (data?.status) {
        setGatewayState(data as GatewayStatusPayload);
      } else {
        await fetchGatewayStatus();
      }
      setGatewayConfigError(null);
      return data;
    } catch (err) {
      showToast((err as Error).message, 'error');
      return null;
    } finally {
      setGatewayActionBusy(false);
    }
  };

  const handleConnectQr = async (forceNew = false) => {
    setGatewayState((prev) => ({
      ...prev,
      status: 'INITIALIZING',
      lastError: null,
      qrDataUrl: null,
      pairingCode: null,
    }));
    const res = await callGatewayPost('/api/whatsapp/connect', { forceNew });
    if (res) {
      showToast('WhatsApp session initializing — QR code will appear shortly.', 'info');
    }
  };

  const handleRequestPairCode = async () => {
    const cleaned = pairPhone.trim();
    if (!cleaned) {
      showToast('Enter the shop WhatsApp phone number first.', 'error');
      return;
    }
    const res = await callGatewayPost('/api/whatsapp/pair-code', { phoneNumber: cleaned });
    if (res?.pairingCode) {
      showToast('8-character pairing code generated!', 'success');
    }
  };

  const handleDisconnect = async (wipeAuth: boolean) => {
    setConfirmWipeOpen(false);
    const res = await callGatewayPost('/api/whatsapp/disconnect', { wipeAuth });
    if (res) {
      showToast(
        wipeAuth ? 'WhatsApp unlinked and credentials cleared.' : 'WhatsApp disconnected.',
        'info'
      );
    }
  };

  const persistSettings = async (next: WhatsAppSettingsState) => {
    setSavingSettings(true);
    try {
      const payload = {
        is_active: next.is_active,
        google_review_url: next.google_review_url.trim() || null,
        notify_job_created: next.notify_job_created,
        notify_job_status_changed: next.notify_job_status_changed,
        notify_job_completed: next.notify_job_completed,
        notify_device_delivered: next.notify_device_delivered,
        notify_review_link: next.notify_review_link,
        notify_sale_created: next.notify_sale_created,
        notify_invoice_pdf: next.notify_invoice_pdf,
        notify_payment_pending: next.notify_payment_pending,
        updated_at: new Date().toISOString(),
      };

      let error: { message: string } | null = null;
      if (next.id) {
        const res = await supabase.from('whatsapp_settings').update(payload).eq('id', next.id);
        error = res.error;
      } else {
        const res = await supabase.from('whatsapp_settings').insert(payload).select('id').single();
        error = res.error;
        if (!res.error && res.data?.id) {
          setSettings((prev) => ({ ...prev, id: res.data.id }));
        }
      }

      if (error) {
        showToast(`Failed to save settings: ${error.message}`, 'error');
        return false;
      }
      showToast('WhatsApp settings saved', 'success');
      return true;
    } finally {
      setSavingSettings(false);
    }
  };

  const toggleSetting = async (key: keyof WhatsAppSettingsState) => {
    const prev = settings;
    const updated: WhatsAppSettingsState = { ...settings, [key]: !settings[key] };
    setSettings(updated);
    const ok = await persistSettings(updated);
    if (!ok) {
      setSettings(prev);
    }
  };

  const handleSendTest = async () => {
    if (!testPhone.trim()) {
      showToast('Please enter a test customer phone number.', 'error');
      return;
    }
    setSendingTest(true);
    try {
      const { data, error } = await supabase.functions.invoke('notify-on-finance-event', {
        body: {
          action: 'SEND_PENDING_REMINDER',
          phone: testPhone.trim(),
          customerName: 'Test Customer',
          reference: 'TEST-OUTBOX',
          totalAmount: 500,
          balanceDue: 0,
        },
      });
      if (error || !data?.success) {
        showToast(`Test queue failed: ${error?.message || data?.error || 'Unknown error'}`, 'error');
      } else {
        showToast(
          gatewayState.status === 'CONNECTED'
            ? 'Test message queued for delivery (sent within seconds).'
            : 'Test message queued in outbox (will send once WhatsApp is connected).',
          'success'
        );
        void fetchOutbox();
      }
    } catch (err) {
      showToast(`Test failed: ${(err as Error).message}`, 'error');
    } finally {
      setSendingTest(false);
    }
  };

  const handleRetryFailed = async (ids?: string[]) => {
    const targetIds = ids && ids.length > 0 ? ids : undefined;
    setRetryingIds(new Set(targetIds || ['__all__']));
    try {
      const { data, error } = await supabase.rpc('retry_failed_whatsapp_messages', {
        p_ids: targetIds ?? null,
      });
      if (error) {
        showToast(`Retry failed: ${error.message}`, 'error');
        return;
      }
      showToast(`Re-queued ${Number(data || 0)} failed message(s).`, 'success');
      void fetchOutbox();
    } finally {
      setRetryingIds(new Set());
    }
  };

  const handleOpenStoredPdf = async (row: OutboxLogRow) => {
    if (!row.storage_bucket || !row.storage_path) return;
    const { data, error } = await supabase.storage
      .from(row.storage_bucket)
      .createSignedUrl(row.storage_path, 120);
    if (error || !data?.signedUrl) {
      showToast(`Could not generate PDF link: ${error?.message || 'Unavailable'}`, 'error');
      return;
    }
    window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
  };

  if (role !== 'admin') {
    return (
      <div className="p-8">
        <EmptyState
          icon={<ShieldAlert size={48} className="text-admin-danger" />}
          heading="Access Denied"
          subtext="WhatsApp gateway linking and settings are restricted to administrators only."
        />
      </div>
    );
  }

  const badgeInfo = STATUS_BADGE_MAP[gatewayState.status] || STATUS_BADGE_MAP.DISCONNECTED;
  const failedCount = outboxRows.filter((r) => r.status === 'failed').length;

  const renderToggle = (
    label: string,
    description: string,
    key: keyof WhatsAppSettingsState
  ) => (
    <label className="flex items-center justify-between cursor-pointer py-3 border-b border-admin-border last:border-0">
      <div className="pr-4">
        <p className="text-sm font-medium text-admin-text-primary">{label}</p>
        <p className="text-xs text-admin-text-secondary mt-0.5">{description}</p>
      </div>
      <input
        type="checkbox"
        checked={Boolean(settings[key])}
        onChange={() => void toggleSetting(key)}
        disabled={loadingSettings}
        className="w-4 h-4 text-admin-accent rounded border-admin-border focus:ring-admin-accent"
      />
    </label>
  );

  return (
    <div className="space-y-6 h-full flex flex-col pb-12">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PageHeader
          title="WhatsApp Gateway & Notifications"
          description="Link your shop WhatsApp phone via QR code or pairing code and monitor customer outbox delivery."
        />
        <Button variant="outline" onClick={() => (window.location.href = '/settings')}>
          Back to Settings
        </Button>
      </div>

      {gatewayConfigError && (
        <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-4 flex items-start gap-3 text-sm text-amber-200">
          <AlertCircle className="h-5 w-5 text-amber-400 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Gateway Status Notice</p>
            <p className="text-xs opacity-90 mt-0.5">{gatewayConfigError}</p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* LEFT COLUMN: Gateway Connection + Google Review + Test */}
        <div className="space-y-6 flex flex-col">
          {/* 1. Baileys Gateway Link Card */}
          <Card>
            <CardHeader>
              <CardTitle className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-2">
                  {gatewayState.status === 'CONNECTED' ? (
                    <Wifi className="text-emerald-400" size={20} />
                  ) : (
                    <WifiOff className="text-amber-400" size={20} />
                  )}
                  Shop WhatsApp Session
                </span>
                <div className="flex items-center gap-2">
                  {socketLive && (
                    <span className="text-[11px] font-medium text-emerald-400 px-2 py-0.5 rounded-full border border-emerald-500/30 bg-emerald-500/10">
                      Live Socket
                    </span>
                  )}
                  <Badge variant={badgeInfo.variant}>{badgeInfo.label}</Badge>
                </div>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {gatewayLoading ? (
                <div className="py-8 text-center text-sm text-admin-text-secondary">
                  Checking WhatsApp gateway status...
                </div>
              ) : gatewayState.status === 'CONNECTED' ? (
                <div className="space-y-4">
                  <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-4 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <CheckCircle2 className="h-6 w-6 text-emerald-400 shrink-0" />
                      <div>
                        <p className="text-sm font-semibold text-admin-text-primary">
                          WhatsApp Linked & Active
                        </p>
                        <p className="text-xs text-admin-text-secondary mt-0.5">
                          Connected Number:{' '}
                          <span className="font-mono font-medium text-admin-text-primary">
                            {gatewayState.phoneNumber ? `+${gatewayState.phoneNumber}` : 'Linked'}
                          </span>
                        </p>
                      </div>
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => void fetchGatewayStatus()}
                      title="Refresh status"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                    </Button>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => void handleDisconnect(false)}
                      isLoading={gatewayActionBusy}
                    >
                      Disconnect (Keep Link)
                    </Button>
                    <Button
                      variant="danger"
                      size="sm"
                      onClick={() => setConfirmWipeOpen(true)}
                      isLoading={gatewayActionBusy}
                    >
                      <Link2Off className="h-3.5 w-3.5 mr-1.5" />
                      Unlink Device
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Method selector */}
                  <div className="flex gap-2 border-b border-admin-border pb-3">
                    <button
                      type="button"
                      onClick={() => setLinkMode('qr')}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                        linkMode === 'qr'
                          ? 'bg-admin-accent text-white'
                          : 'bg-admin-bg-subtle text-admin-text-secondary hover:text-admin-text-primary'
                      }`}
                    >
                      <QrCode className="h-3.5 w-3.5" />
                      Scan QR Code
                    </button>
                    <button
                      type="button"
                      onClick={() => setLinkMode('pair')}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                        linkMode === 'pair'
                          ? 'bg-admin-accent text-white'
                          : 'bg-admin-bg-subtle text-admin-text-secondary hover:text-admin-text-primary'
                      }`}
                    >
                      <KeyRound className="h-3.5 w-3.5" />
                      8-Char Pairing Code
                    </button>
                  </div>

                  {gatewayState.lastError && (
                    <div className="rounded border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300">
                      <strong>Last Error:</strong> {gatewayState.lastError}
                    </div>
                  )}

                  {linkMode === 'qr' ? (
                    <div className="space-y-4">
                      {gatewayState.qrDataUrl ? (
                        <div className="flex flex-col items-center gap-3 p-4 rounded-lg border border-admin-border bg-admin-bg-subtle/40">
                          <div className="bg-white p-3 rounded-xl shadow-sm">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={gatewayState.qrDataUrl}
                              alt="WhatsApp Link QR Code"
                              className="w-56 h-56 object-contain"
                            />
                          </div>
                          <p className="text-xs text-admin-text-secondary text-center max-w-xs">
                            Open <strong>WhatsApp</strong> on your shop phone &rarr;{' '}
                            <strong>Linked Devices</strong> &rarr; <strong>Link a Device</strong>{' '}
                            and scan this QR code.
                          </p>
                        </div>
                      ) : (
                        <p className="text-xs text-admin-text-secondary leading-relaxed">
                          Generate a WhatsApp Web QR code to link your shop number. Session keys
                          persist across gateway restarts once linked.
                        </p>
                      )}

                      <div className="flex flex-wrap gap-2">
                        <Button
                          onClick={() =>
                            void handleConnectQr(
                              gatewayState.status === 'FAILED' || Boolean(gatewayState.qrDataUrl)
                            )
                          }
                          isLoading={gatewayActionBusy}
                        >
                          <QrCode className="h-4 w-4 mr-1.5" />
                          {gatewayState.qrDataUrl ? 'Refresh QR Code' : 'Generate QR Code'}
                        </Button>
                        <Button
                          variant="outline"
                          onClick={() => void fetchGatewayStatus()}
                          disabled={gatewayActionBusy}
                        >
                          <RefreshCw className="h-4 w-4 mr-1.5" />
                          Refresh Status
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <p className="text-xs text-admin-text-secondary leading-relaxed">
                        Enter the shop WhatsApp phone number (e.g. <code>9876543210</code> or{' '}
                        <code>919876543210</code>) to get an 8-character pairing code.
                      </p>
                      <div className="flex gap-2">
                        <Input
                          type="tel"
                          placeholder="e.g. 9876543210"
                          value={pairPhone}
                          onChange={(e) => setPairPhone(e.target.value)}
                        />
                        <Button
                          onClick={() => void handleRequestPairCode()}
                          isLoading={gatewayActionBusy}
                        >
                          Get Code
                        </Button>
                      </div>

                      {gatewayState.pairingCode && (
                        <div className="rounded-lg border border-admin-accent/40 bg-admin-accent/10 p-4 flex items-center justify-between gap-3">
                          <div>
                            <p className="text-[11px] uppercase tracking-wider text-admin-text-secondary font-semibold">
                              Enter this code in WhatsApp &rarr; Link with phone number
                            </p>
                            <p className="text-2xl font-mono font-bold tracking-widest text-admin-text-primary mt-1">
                              {gatewayState.pairingCode}
                            </p>
                          </div>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              void navigator.clipboard.writeText(gatewayState.pairingCode || '');
                              showToast('Pairing code copied', 'info');
                            }}
                          >
                            <Copy className="h-3.5 w-3.5 mr-1" />
                            Copy
                          </Button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </CardContent>
          </Card>

          {/* 2. Google Review Link */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center justify-between">
                <span className="flex items-center gap-2">
                  <MessageCircle className="text-admin-accent" size={20} />
                  Google Review Link
                </span>
                <Button
                  onClick={() => void persistSettings(settings)}
                  isLoading={savingSettings}
                  size="sm"
                >
                  Save Settings
                </Button>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-xs text-admin-text-secondary leading-relaxed">
                Automatically sent after a device is marked <strong>Delivered</strong> (during
                daytime hours 7 AM–10 PM IST) or upon a <strong>Counter Sale</strong>.
              </p>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-admin-text-secondary mb-1">
                  Google Form / Review URL
                </label>
                <div className="flex gap-2">
                  <Input
                    type="url"
                    placeholder="https://forms.gle/..."
                    value={settings.google_review_url}
                    onChange={(e) =>
                      setSettings((prev) => ({ ...prev, google_review_url: e.target.value }))
                    }
                  />
                  {settings.google_review_url && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => window.open(settings.google_review_url, '_blank')}
                    >
                      Test Link
                    </Button>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>

          {/* 3. Test Delivery Card */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Send className="text-admin-accent" size={20} />
                Test Outbox Delivery
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-xs text-admin-text-secondary">
                Queues a test message into <code>whatsapp_messages</code> so the Baileys worker
                dispatches it immediately.
              </p>
              <div className="flex gap-2">
                <Input
                  type="tel"
                  placeholder="10-digit mobile e.g. 9876543210"
                  value={testPhone}
                  onChange={(e) => setTestPhone(e.target.value)}
                />
                <Button
                  onClick={() => void handleSendTest()}
                  isLoading={sendingTest}
                  disabled={!testPhone.trim()}
                >
                  Send Test
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* RIGHT COLUMN: Master Switch & Customer Lifecycle Toggles */}
        <Card className="flex-1">
          <CardHeader>
            <CardTitle className="flex items-center justify-between">
              <span className="flex items-center gap-2">
                <Smartphone className="text-admin-accent" size={20} />
                Customer Notification Triggers
              </span>
              <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.is_active}
                  onChange={() => void toggleSetting('is_active')}
                  disabled={loadingSettings}
                  className="w-4 h-4 text-admin-accent rounded"
                />
                <span>{settings.is_active ? 'Enabled' : 'Paused'}</span>
              </label>
            </CardTitle>
          </CardHeader>
          <CardContent className="divide-y divide-admin-border">
            {renderToggle(
              'Job Intake Confirmation',
              'Sent immediately when a new repair is registered (job code, device, issue).',
              'notify_job_created'
            )}
            {renderToggle(
              'Job Status Updates',
              'Sent when technician begins diagnostics (In Progress) or waits for parts.',
              'notify_job_status_changed'
            )}
            {renderToggle(
              'Ready for Pickup Alert',
              'Sent when repair is marked Completed.',
              'notify_job_completed'
            )}
            {renderToggle(
              'Google Form Review Request',
              'Sent when device is Delivered (scheduled for 7 AM IST if triggered after 10 PM).',
              'notify_review_link'
            )}
            {renderToggle(
              'New Counter Sale Receipt',
              'Sent immediately upon completing a direct POS counter sale.',
              'notify_sale_created'
            )}
            {renderToggle(
              'Invoice PDF Delivery',
              'Renders real A4 Invoice PDF and sends directly via WhatsApp when bill is paid or triggered manually.',
              'notify_invoice_pdf'
            )}
            {renderToggle(
              'Pending Payment Reminders',
              'Enables outstanding balance reminders (respects 10 PM–7 AM IST quiet hours).',
              'notify_payment_pending'
            )}
          </CardContent>
        </Card>
      </div>

      {/* 4. Outbox Queue & Delivery Log */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <CardTitle>WhatsApp Outbox &amp; Delivery Log</CardTitle>
            <div className="flex flex-wrap items-center gap-2">
              {failedCount > 0 && (
                <Button
                  size="sm"
                  variant="danger"
                  onClick={() => void handleRetryFailed()}
                  isLoading={retryingIds.has('__all__')}
                >
                  <RotateCcw className="h-3.5 w-3.5 mr-1.5" />
                  Retry All Failed ({failedCount})
                </Button>
              )}
              <Button
                size="sm"
                variant="outline"
                onClick={() => void fetchOutbox()}
                isLoading={loadingOutbox}
              >
                <RefreshCw className="h-3.5 w-3.5 mr-1.5" />
                Refresh Log
              </Button>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5 mt-3">
            {['all', 'queued', 'sending', 'sent', 'delivered', 'read', 'failed'].map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setOutboxFilter(st)}
                className={`px-2.5 py-1 rounded text-xs font-medium capitalize cursor-pointer transition-colors ${
                  outboxFilter === st
                    ? 'bg-admin-accent text-white'
                    : 'bg-admin-bg-subtle text-admin-text-secondary hover:text-admin-text-primary'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </CardHeader>
        <CardContent>
          {outboxRows.length === 0 ? (
            <div className="py-10 text-center text-sm text-admin-text-secondary">
              {loadingOutbox ? 'Loading outbox messages...' : 'No WhatsApp messages in this filter.'}
            </div>
          ) : (
            <div className="w-full min-w-0">
              <table className="w-full table-fixed text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-admin-border text-admin-text-secondary uppercase tracking-wider text-[11px]">
                    <th className="py-2.5 px-2.5 w-[22%]">Customer</th>
                    <th className="py-2.5 px-2.5 w-[18%]">Event</th>
                    <th className="py-2.5 px-2.5 w-[12%]">Status</th>
                    <th className="py-2.5 px-2.5 w-[10%] hidden lg:table-cell">Tries</th>
                    <th className="py-2.5 px-2.5 w-[16%] hidden xl:table-cell">Time</th>
                    <th className="py-2.5 px-2.5 w-[22%]">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-admin-border">
                  {outboxRows.map((row) => {
                    const displayKind = row.kind || row.event_type || 'MESSAGE';
                    const badgeVar = OUTBOX_STATUS_BADGE[row.status] || 'default';
                    const errMsg = row.last_error || row.error_detail;
                    const timeIso = row.sent_at || row.scheduled_at || row.created_at;

                    return (
                      <tr key={row.id} className="hover:bg-admin-bg-subtle/30">
                        <td className="py-2.5 px-2.5 min-w-0">
                          <div className="font-medium text-admin-text-primary truncate" title={row.customer_name || 'Customer'}>
                            {row.customer_name || 'Customer'}
                          </div>
                          <div className="font-mono text-[11px] text-admin-text-secondary truncate">
                            {row.to_number}
                          </div>
                        </td>
                        <td className="py-2.5 px-2.5 font-medium text-admin-text-primary truncate" title={displayKind}>
                          {displayKind}
                        </td>
                        <td className="py-2.5 px-2.5">
                          <Badge variant={badgeVar}>{row.status}</Badge>
                        </td>
                        <td className="py-2.5 px-2.5 font-mono text-admin-text-secondary hidden lg:table-cell">
                          {row.attempts ?? 0}/{row.max_attempts ?? 5}
                        </td>
                        <td className="py-2.5 px-2.5 text-admin-text-secondary hidden xl:table-cell truncate">
                          {timeIso
                            ? new Date(timeIso).toLocaleString('en-IN', {
                                dateStyle: 'short',
                                timeStyle: 'short',
                              })
                            : '—'}
                        </td>
                        <td className="py-2.5 px-2.5 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            {row.storage_bucket && row.storage_path && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => void handleOpenStoredPdf(row)}
                              >
                                <FileText className="h-3 w-3 mr-1" />
                                {row.attachment_name || 'PDF'}
                              </Button>
                            )}
                            {row.status === 'failed' && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => void handleRetryFailed([row.id])}
                                isLoading={retryingIds.has(row.id)}
                              >
                                <RotateCcw className="h-3 w-3 mr-1" />
                                Retry
                              </Button>
                            )}
                            {errMsg && (
                              <span
                                className="text-red-400 max-w-xs truncate"
                                title={errMsg}
                              >
                                {errMsg}
                              </span>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {confirmWipeOpen && (
        <ConfirmationModal
          title="Unlink WhatsApp Device?"
          message="This disconnects WhatsApp and deletes saved authentication keys on the gateway server. You will need to re-scan the QR code or enter a pairing code before customer messages can resume."
          confirmText="Yes, Unlink Device"
          isDestructive
          onConfirm={() => void handleDisconnect(true)}
          onCancel={() => setConfirmWipeOpen(false)}
        />
      )}
    </div>
  );
}
