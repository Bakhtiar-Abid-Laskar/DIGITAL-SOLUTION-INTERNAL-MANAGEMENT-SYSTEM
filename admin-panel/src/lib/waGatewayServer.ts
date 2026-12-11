import { createClient } from '@supabase/supabase-js';
import { NextRequest, NextResponse } from 'next/server';

export interface VerifiedStaffResult {
  ok: true;
  userId: string;
  role: 'admin' | 'receptionist';
}

export interface VerifiedStaffError {
  ok: false;
  response: NextResponse;
}

export async function verifyGatewayCaller(
  req: NextRequest,
  allowReceptionist = false
): Promise<VerifiedStaffResult | VerifiedStaffError> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || '';
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() || '';

  if (!supabaseUrl || !supabaseAnonKey) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Supabase public configuration missing on server' },
        { status: 500 }
      ),
    };
  }

  const authHeader = req.headers.get('authorization') || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

  if (!token) {
    console.warn('[waGatewayServer] 401: missing Bearer token');
    return {
      ok: false,
      response: NextResponse.json({ error: 'Authentication required' }, { status: 401 }),
    };
  }

  const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });

  const { data: userData, error: userErr } = await supabase.auth.getUser(token);
  if (userErr || !userData?.user) {
    console.warn('[waGatewayServer] 401: invalid or expired Supabase session:', userErr?.message || 'no user');
    return {
      ok: false,
      response: NextResponse.json({ error: 'Invalid or expired session' }, { status: 401 }),
    };
  }

  const { data: profile, error: profileErr } = await supabase
    .from('users')
    .select('role, is_active')
    .eq('id', userData.user.id)
    .single();

  if (profileErr || !profile || !profile.is_active) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Account inactive or profile missing' }, { status: 403 }),
    };
  }

  const allowed =
    profile.role === 'admin' || (allowReceptionist && profile.role === 'receptionist');

  if (!allowed) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Administrator privileges required' }, { status: 403 }),
    };
  }

  return {
    ok: true,
    userId: userData.user.id,
    role: profile.role as 'admin' | 'receptionist',
  };
}

export async function proxyWaGateway(
  path: string,
  method: 'GET' | 'POST',
  body?: unknown
): Promise<{ ok: true; status: number; data: Record<string, unknown> } | { ok: false; response: NextResponse }> {
  const gatewayUrl = (
    process.env.WA_GATEWAY_URL ||
    process.env.NEXT_PUBLIC_WA_GATEWAY_URL ||
    ''
  )
    .trim()
    .replace(/\/+$/, '');
  const gatewaySecret = (process.env.WA_GATEWAY_SECRET || '').trim();

  if (!gatewayUrl || !gatewaySecret) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error:
            'WhatsApp gateway is not configured on the server (set WA_GATEWAY_URL and WA_GATEWAY_SECRET).',
          notConfigured: true,
        },
        { status: 503 }
      ),
    };
  }

  try {
    const res = await fetch(`${gatewayUrl}${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        'x-gateway-secret': gatewaySecret,
      },
      body: method === 'POST' ? JSON.stringify(body ?? {}) : undefined,
      cache: 'no-store',
      signal: AbortSignal.timeout(20_000),
    });

    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (res.status === 401 || res.status === 403) {
      console.error(`[waGatewayServer] Upstream gateway rejected WA_GATEWAY_SECRET (${res.status}) on ${method} ${path}`);
      return {
        ok: false,
        response: NextResponse.json(
          {
            error: 'WhatsApp gateway authentication failed (check WA_GATEWAY_SECRET on server).',
            gatewayAuthFailed: true,
          },
          { status: 502 }
        ),
      };
    }
    return { ok: true, status: res.status, data };
  } catch (err) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error: `Unable to reach WhatsApp gateway: ${(err as Error).message}`,
          unreachable: true,
        },
        { status: 502 }
      ),
    };
  }
}
