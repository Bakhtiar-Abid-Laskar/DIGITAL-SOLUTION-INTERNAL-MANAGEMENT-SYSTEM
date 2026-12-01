import { NextRequest, NextResponse } from 'next/server';
import { proxyWaGateway, verifyGatewayCaller } from '@/lib/waGatewayServer';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const auth = await verifyGatewayCaller(req, false);
  if (!auth.ok) return auth.response;

  const body = (await req.json().catch(() => ({}))) as { forceNew?: boolean };
  const result = await proxyWaGateway('/connect', 'POST', {
    forceNew: Boolean(body?.forceNew),
  });
  if (!result.ok) return result.response;

  return NextResponse.json(result.data, { status: result.status });
}
