import { NextRequest, NextResponse } from "next/server";
import { recordVisit } from "@/features/analytics/server";

const LONGEST_BODY = 2000;

// One report from a shop page (features/analytics/state/sendVisit.ts). Always 204: counting never disturbs a shopper.
export async function POST(request: NextRequest) {
  const tooLong = Number(request.headers.get("content-length") ?? 0) > LONGEST_BODY;
  await recordVisit({
    body: tooLong ? "" : await request.text().catch(() => ""),
    ip: request.headers.get("cf-connecting-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? null,
    userAgent: request.headers.get("user-agent"),
    host: request.headers.get("host"),
  });
  return new NextResponse(null, { status: 204 });
}
