import { NextRequest, NextResponse } from 'next/server';
import { proxyWaGateway, verifyGatewayCaller } from '@/lib/waGatewayServer';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const auth = await verifyGatewayCaller(req, false);
  if (!auth.ok) return auth.response;

  const body = (await req.json().catch(() => ({}))) as { phoneNumber?: string };
  if (!body?.phoneNumber || !String(body.phoneNumber).trim()) {
    return NextResponse.json({ error: 'phoneNumber is required' }, { status: 400 });
  }

  const result = await proxyWaGateway('/pair-code', 'POST', {
    phoneNumber: String(body.phoneNumber).trim(),
  });
  if (!result.ok) return result.response;

  return NextResponse.json(result.data, { status: result.status });
}
