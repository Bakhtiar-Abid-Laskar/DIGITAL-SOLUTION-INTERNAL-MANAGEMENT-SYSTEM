import { NextRequest, NextResponse } from 'next/server';
import { proxyWaGateway, verifyGatewayCaller } from '@/lib/waGatewayServer';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = await verifyGatewayCaller(req, true);
  if (!auth.ok) return auth.response;

  const result = await proxyWaGateway('/status', 'GET');
  if (!result.ok) return result.response;

  // Receptionists only see lightweight health status for the banner (no QR/pairing codes).
  if (auth.role !== 'admin') {
    return NextResponse.json(
      {
        status: result.data.status || 'DISCONNECTED',
        updatedAt: result.data.updatedAt || null,
        disconnectedSince: result.data.disconnectedSince || null,
        lastDisconnectCode: result.data.lastDisconnectCode ?? null,
      },
      { status: result.status }
    );
  }

  return NextResponse.json(result.data, { status: result.status });
}
