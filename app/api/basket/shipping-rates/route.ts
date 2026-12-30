import { NextRequest, NextResponse } from 'next/server';
import { getCheapestShippingRate } from '@/features/shipping/server';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  if (typeof body !== 'object' || body === null) {
    return NextResponse.json({ error: 'bad_request' }, { status: 400 });
  }

  const rate = await getCheapestShippingRate({ parcelData: body.parcelData });

  return NextResponse.json({ rate });
}
