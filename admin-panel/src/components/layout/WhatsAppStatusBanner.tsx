"use client";

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { AlertTriangle, X, RefreshCw } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';

type GatewayStatus =
  | 'DISCONNECTED'
  | 'INITIALIZING'
  | 'QR_READY'
  | 'CODE_READY'
  | 'AUTHENTICATING'
  | 'CONNECTED'
  | 'FAILED';

export function WhatsAppStatusBanner() {
  const { role, isActive } = useAuth();
  const pathname = usePathname();
  const [status, setStatus] = useState<GatewayStatus | null>(null);
  const [reason, setReason] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState(false);

  const checkStatus = useCallback(async () => {
    if (!isActive || (role !== 'admin' && role !== 'receptionist')) return;

    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session?.access_token) return;

      const res = await fetch('/api/whatsapp/status', {
        headers: { Authorization: `Bearer ${session.access_token}` },
        cache: 'no-store',
      });

      const data = await res.json().catch(() => ({}));
      if (res.status === 503 && data?.notConfigured) {
        // Gateway env not set yet; do not spam unconfigured environments
        setStatus(null);
        return;
      }

      if (!res.ok) {
        setStatus('DISCONNECTED');
        setReason(data?.error || 'WhatsApp gateway unreachable');
        return;
      }

      const nextStatus = (data?.status as GatewayStatus) || 'DISCONNECTED';
      setStatus(nextStatus);
      setReason(data?.lastError || null);
      if (nextStatus === 'CONNECTED') {
        setDismissed(false);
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
  if (dismissed || !status || status === 'CONNECTED') return null;

  const isFailed = status === 'FAILED' || status === 'DISCONNECTED';

  return (
    <div
      role="alert"
      className={`border-b px-4 sm:px-6 py-2 flex items-center justify-between gap-3 text-xs sm:text-sm ${
        isFailed
          ? 'bg-admin-waiting-bg border-admin-waiting-border text-admin-waiting-text'
          : 'bg-admin-progress-bg border-admin-progress-border text-admin-progress-text'
      }`}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <AlertTriangle className="h-4 w-4 shrink-0" />
        <span className="truncate">
          <strong>WhatsApp {status}:</strong>{' '}
          {role === 'admin'
            ? 'Customer notifications are queued in the outbox until WhatsApp is linked.'
            : 'Shop WhatsApp is offline. Customer messages are queued; notify an admin to reconnect.'}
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
