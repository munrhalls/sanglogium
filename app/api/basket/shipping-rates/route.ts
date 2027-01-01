import { NextRequest, NextResponse } from 'next/server';
import { getCheapestShippingRate } from '@/features/shipping/server';
import { createVisitorLimit } from '@/platform/utils/visitorLimit';

export const runtime = 'nodejs';

// Every estimate asks the carrier on the shop's own account. The basket asks once per change, so a shopper stays far below this.
const ESTIMATES_PER_MINUTE = 30;
const limit = createVisitorLimit(ESTIMATES_PER_MINUTE);

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  if (typeof body !== 'object' || body === null) {
    return NextResponse.json({ error: 'bad_request' }, { status: 400 });
  }

  const visitor = req.headers.get('cf-connecting-ip') ?? 'unknown';
  // No rate: the basket says shipping is calculated at checkout.
  if (!limit.allow(visitor)) return NextResponse.json({ rate: null }, { status: 429 });

  const rate = await getCheapestShippingRate({ parcelData: body.parcelData });

  return NextResponse.json({ rate });
}
