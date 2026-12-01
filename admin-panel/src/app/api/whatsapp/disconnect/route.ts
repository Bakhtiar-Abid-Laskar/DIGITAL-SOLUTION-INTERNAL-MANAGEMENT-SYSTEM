import { NextRequest, NextResponse } from 'next/server';
import { proxyWaGateway, verifyGatewayCaller } from '@/lib/waGatewayServer';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const auth = await verifyGatewayCaller(req, false);
  if (!auth.ok) return auth.response;

  const body = (await req.json().catch(() => ({}))) as { wipeAuth?: boolean };
  const result = await proxyWaGateway('/disconnect', 'POST', {
    wipeAuth: Boolean(body?.wipeAuth),
  });
  if (!result.ok) return result.response;

  return NextResponse.json(result.data, { status: result.status });
}
