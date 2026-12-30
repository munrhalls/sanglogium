import "server-only";

import { headers } from "next/headers";

/**
 * Who is asking: the address Cloudflare saw (cf-connecting-ip), else the first one in x-forwarded-for, else x-real-ip,
 * else "unknown". x-forwarded-for comes second because a visitor can write its first address themselves.
 */
export async function visitorKey(): Promise<string> {
  const h = await headers();
  return h.get("cf-connecting-ip")?.trim() || h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip")?.trim() || "unknown";
}
