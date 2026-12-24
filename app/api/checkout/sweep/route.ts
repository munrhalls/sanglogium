import { NextRequest, NextResponse } from 'next/server'
import { checkoutSweep } from '@/features/checkout/server'

// The Worker's daily cron calls this with Authorization: Bearer <CRON_SECRET>.
export const runtime = 'nodejs'

export async function GET(request: NextRequest) {
  const { status, findings } = await checkoutSweep(request.headers.get('authorization'))
  return NextResponse.json({ findings }, { status })
}
