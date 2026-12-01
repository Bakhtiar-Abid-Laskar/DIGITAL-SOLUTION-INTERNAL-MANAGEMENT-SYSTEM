import type { Server as HttpServer } from 'node:http';
import type { SupabaseClient } from '@supabase/supabase-js';
import { Server as SocketIOServer } from 'socket.io';
import { DEFAULT_TENANT_ID } from './helpers.js';
import type { SessionEventsEmitter, SessionStatusPayload, WhatsAppService } from './session.js';

export interface SocketConfig {
  httpServer: HttpServer;
  allowedOrigins: string[];
  supabase: SupabaseClient;
  whatsappService: WhatsAppService;
}

/**
 * Verifies a short-lived Supabase access token and checks active admin membership.
 */
async function verifyAdminToken(supabase: SupabaseClient, token?: string): Promise<boolean> {
  if (!token || typeof token !== 'string' || token.trim().length < 20) {
    return false;
  }
  const { data: authData, error: authErr } = await supabase.auth.getUser(token.trim());
  if (authErr || !authData?.user) {
    return false;
  }
  const { data: profile, error: profErr } = await supabase
    .from('users')
    .select('role, is_active')
    .eq('id', authData.user.id)
    .single();

  if (profErr || !profile) return false;
  return profile.role === 'admin' && profile.is_active === true;
}

export function attachSocketServer(config: SocketConfig): SocketIOServer {
  const { httpServer, allowedOrigins, supabase, whatsappService } = config;

  const io = new SocketIOServer(httpServer, {
    cors: {
      origin: (origin, callback) => {
        if (!origin || allowedOrigins.includes(origin)) {
          callback(null, true);
        } else {
          callback(new Error('Origin not allowed by CORS'));
        }
      },
      methods: ['GET', 'POST'],
      credentials: true,
    },
  });

  const emitter: SessionEventsEmitter = {
    emitStatus(tenantId: string, payload: SessionStatusPayload) {
      io.to(`tenant:${tenantId}`).emit('whatsapp:status', payload);
    },
    emitQr(tenantId: string, qrDataUrl: string) {
      io.to(`tenant:${tenantId}`).emit('whatsapp:qr', { tenantId, qrDataUrl });
    },
    emitAuthenticated(tenantId: string, phoneNumber: string | null) {
      io.to(`tenant:${tenantId}`).emit('whatsapp:authenticated', { tenantId, phoneNumber });
    },
    emitReady(tenantId: string, phoneNumber: string | null) {
      io.to(`tenant:${tenantId}`).emit('whatsapp:ready', { tenantId, phoneNumber });
    },
    emitDisconnected(tenantId: string, reason: string) {
      io.to(`tenant:${tenantId}`).emit('whatsapp:disconnected', { tenantId, reason });
    },
  };

  whatsappService.setEmitter(emitter);

  io.on('connection', (socket) => {
    socket.on(
      'join:tenant',
      async (
        payload: { token?: string; tenantId?: string } | undefined,
        ack?: (res: { ok: boolean; tenantId?: string; error?: string }) => void
      ) => {
        try {
          const token =
            payload?.token ||
            (typeof socket.handshake.auth?.token === 'string' ? socket.handshake.auth.token : undefined);

          const isAdmin = await verifyAdminToken(supabase, token);
          if (!isAdmin) {
            if (typeof ack === 'function') ack({ ok: false, error: 'Unauthorized' });
            socket.emit('whatsapp:disconnected', { tenantId: DEFAULT_TENANT_ID, reason: 'unauthorized' });
            return;
          }

          // Never trust client-supplied tenantId in single-shop mode.
          const resolvedTenantId = DEFAULT_TENANT_ID;
          await socket.join(`tenant:${resolvedTenantId}`);

          const status = whatsappService.getStatus(resolvedTenantId);
          socket.emit('whatsapp:status', status);
          if (status.status === 'QR_READY' && status.qrDataUrl) {
            socket.emit('whatsapp:qr', { tenantId: resolvedTenantId, qrDataUrl: status.qrDataUrl });
          }

          if (typeof ack === 'function') ack({ ok: true, tenantId: resolvedTenantId });
        } catch {
          if (typeof ack === 'function') ack({ ok: false, error: 'Authorization failed' });
        }
      }
    );
  });

  return io;
}
