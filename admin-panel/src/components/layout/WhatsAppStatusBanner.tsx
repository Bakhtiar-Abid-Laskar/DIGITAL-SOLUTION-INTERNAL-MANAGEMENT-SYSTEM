"use client";

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { AlertTriangle, X, RefreshCw } from 'lucide-react';
import { fetchWithFreshAuth } from '@/lib/authFetch';
import { useAuth } from '@/context/AuthContext';

type GatewayStatus =
  | 'DISCONNECTED'
  | 'INITIALIZING'
  | 'QR_READY'
  | 'CODE_READY'
  | 'AUTHENTICATING'
  | 'CONNECTED'
  | 'FAILED';

const OFFLINE_ESCALATION_MS = 3 * 60 * 1000;

export function WhatsAppStatusBanner() {
  const { role, isActive } = useAuth();
  const pathname = usePathname();
  const [status, setStatus] = useState<GatewayStatus | null>(null);
  const [reason, setReason] = useState<string | null>(null);
  const [disconnectedSince, setDisconnectedSince] = useState<string | null>(null);
  const [lastDisconnectCode, setLastDisconnectCode] = useState<string | number | null>(null);
  const [dismissed, setDismissed] = useState(false);

  const checkStatus = useCallback(async () => {
    if (!isActive || (role !== 'admin' && role !== 'receptionist')) return;

    try {
      const res = await fetchWithFreshAuth('/api/whatsapp/status', {
        cache: 'no-store',
      });
      if (!res) return;

      if (res.status === 401) {
        // Session could not be refreshed yet; avoid false "WhatsApp disconnected" alarm
        setStatus(null);
        return;
      }

      const data = await res.json().catch(() => ({}));
      if (res.status === 503 && data?.notConfigured) {
        // Gateway env not set yet; do not spam unconfigured environments
        setStatus(null);
        return;
      }

      if (!res.ok) {
        setStatus('DISCONNECTED');
        setReason(data?.error || 'WhatsApp gateway unreachable');
        setDisconnectedSince((prev) => prev || new Date().toISOString());
        return;
      }

      const nextStatus = (data?.status as GatewayStatus) || 'DISCONNECTED';
      setStatus(nextStatus);
      setReason(data?.lastError || null);
      setLastDisconnectCode(data?.lastDisconnectCode ?? null);
      if (nextStatus === 'CONNECTED') {
        setDismissed(false);
        setDisconnectedSince(null);
      } else {
        const nextSince =
          typeof data?.disconnectedSince === 'string' && data.disconnectedSince
            ? data.disconnectedSince
            : null;
        setDisconnectedSince((prev) => nextSince || prev || new Date().toISOString());
      }
    } catch {
      // Non-fatal; skip noise on transient browser network blips
    }
  }, [isActive, role]);

  useEffect(() => {
    void checkStatus();
    const timer = setInterval(() => {
      void checkStatus();
    }, 45_000);
    return () => clearInterval(timer);
  }, [checkStatus]);

  if (pathname === '/settings/whatsapp') return null;
  if (!status || status === 'CONNECTED') return null;

  const sinceMs = disconnectedSince ? Date.parse(disconnectedSince) : NaN;
  const offlineMs = Number.isFinite(sinceMs) ? Math.max(0, Date.now() - sinceMs) : 0;
  const offlineMinutes = Math.floor(offlineMs / 60_000);
  const isProlongedOutage = offlineMs >= OFFLINE_ESCALATION_MS || status === 'FAILED';
  if (dismissed && !isProlongedOutage) return null;

  const isFailed = status === 'FAILED' || status === 'DISCONNECTED';

  return (
    <div
      role="alert"
      className={`border-b px-4 sm:px-6 py-2 flex items-center justify-between gap-3 text-xs sm:text-sm ${
        isProlongedOutage
          ? 'bg-admin-urgent-bg border-admin-urgent-border text-admin-urgent-fg'
          : isFailed
            ? 'bg-admin-waiting-bg border-admin-waiting-border text-admin-waiting-text'
            : 'bg-admin-progress-bg border-admin-progress-border text-admin-progress-text'
      }`}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <AlertTriangle className="h-4 w-4 shrink-0" />
        <span className="truncate">
          <strong>
            {isProlongedOutage && offlineMinutes >= 3
              ? `Alert — WhatsApp ${status} (${offlineMinutes}m):`
              : `WhatsApp ${status}:`}
          </strong>{' '}
          {role === 'admin'
            ? 'Customer notifications are queued in the outbox until WhatsApp is connected.'
            : 'Shop WhatsApp is offline. Customer messages are queued; notify an admin to reconnect.'}
          {role === 'admin' && lastDisconnectCode ? ` [code=${lastDisconnectCode}]` : ''}
          {reason && role === 'admin' ? ` (${reason})` : ''}
        </span>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={() => void checkStatus()}
          className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[34px] px-2.5 rounded-md border border-current/30 bg-admin-bg-surface/80 hover:bg-admin-bg-surface text-xs font-medium cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-admin-accent"
          title="Recheck WhatsApp gateway status"
        >
          <RefreshCw className="h-3 w-3" />
          Check
        </button>
        {role === 'admin' && (
          <Link
            href="/settings/whatsapp"
            className="inline-flex items-center min-h-[44px] sm:min-h-[34px] px-3 rounded-md bg-admin-accent hover:bg-admin-accent-hover text-white text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-admin-accent"
          >
            Reconnect WhatsApp
          </Link>
        )}
        <button
          type="button"
          onClick={() => setDismissed(true)}
          className="min-w-[44px] min-h-[44px] sm:min-w-[34px] sm:min-h-[34px] flex items-center justify-center rounded-md hover:bg-black/5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-admin-accent"
          aria-label="Dismiss WhatsApp status banner"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
