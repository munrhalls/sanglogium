import { NextRequest, NextResponse } from 'next/server'
import { checkoutStripeEvent } from '@/features/checkout/server'

// Stripe requires the raw request body for signature verification —
// Next.js App Router does NOT automatically parse it, so we read it as text.
export const runtime = 'nodejs'

export async function POST(request: NextRequest) {
  const status = await checkoutStripeEvent(await request.text(), request.headers.get('stripe-signature'))
  return NextResponse.json({ received: status === 200 }, { status })
}
