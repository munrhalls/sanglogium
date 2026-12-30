import { NextRequest, NextResponse } from 'next/server'
import { checkoutPay } from '@/features/checkout/server'

export const runtime = 'nodejs'

export async function POST(request: NextRequest) {
  // A body that is not JSON reaches checkoutPay as null, which answers 400 bad_request.
  const input: unknown = await request.json().catch(() => null)
  const ip =
    request.headers.get('cf-connecting-ip') ??
    request.headers.get('x-forwarded-for')?.split(',')[0].trim() ??
    null
  const { status, body } = await checkoutPay(input, ip)
  return NextResponse.json(body, { status })
}
