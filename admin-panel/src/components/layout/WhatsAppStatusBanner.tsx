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
      className={`border-b px-4 sm:px-6 py-2.5 flex items-center justify-between gap-3 text-xs sm:text-sm ${
        isFailed
          ? 'bg-amber-500/10 border-amber-500/30 text-amber-200'
          : 'bg-sky-500/10 border-sky-500/30 text-sky-200'
      }`}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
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
          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-current/25 hover:bg-white/10 text-xs font-medium cursor-pointer"
          title="Recheck WhatsApp gateway status"
        >
          <RefreshCw className="h-3 w-3" />
          Check
        </button>
        {role === 'admin' && (
          <Link
            href="/settings/whatsapp"
            className="inline-flex items-center px-2.5 py-1 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold transition-colors"
          >
            Reconnect WhatsApp
          </Link>
        )}
        <button
          type="button"
          onClick={() => setDismissed(true)}
          className="p-1 rounded hover:bg-white/10 cursor-pointer"
          aria-label="Dismiss WhatsApp status banner"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
