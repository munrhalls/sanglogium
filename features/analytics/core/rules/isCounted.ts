import type { VisitRequest } from "@/features/analytics/core/ports";

// Cubot is a phone maker, not a bot.
const NOT_A_PERSON =
  /(?<!cu)bot|crawl|spider|slurp|preview|headless|lighthouse|monitor|curl|wget|python|axios|node|java\/|go-http|php/i;

const OWN_COMPUTER = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;

export function isCounted(request: Pick<VisitRequest, "userAgent" | "host">, databaseUrl: string): boolean {
  if (!request.userAgent || NOT_A_PERSON.test(request.userAgent)) return false;

  let databaseHost = "";
  try {
    databaseHost = new URL(databaseUrl).host;
  } catch {
    databaseHost = "";
  }
  // A shop running on someone's own computer never counts into the live database.
  if (OWN_COMPUTER.test(request.host ?? "") && !OWN_COMPUTER.test(databaseHost)) return false;

  return true;
}
