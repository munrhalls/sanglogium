import type { VisitPorts, VisitRequest } from "@/features/analytics/core/ports";
import { isCounted } from "@/features/analytics/core/rules/isCounted";
import { factsOf, readVisit } from "@/features/analytics/core/rules/readVisit";
import { shopDay, addDays } from "@/features/analytics/core/rules/shopDay";
import { KEEP_DAYS } from "@/features/analytics/core/definitions/analyticsDefinitions";
import { hashIp, network } from "@/platform/utils/ipHash";

export async function recordVisit(ports: VisitPorts, request: VisitRequest): Promise<void> {
  // Without the secret the visitor code could be worked out from an address.
  if (ports.secret === "") return;
  if (!isCounted(request, ports.databaseUrl)) return;

  // One IPv6 network counts as one address, for the limit as for the visitor code.
  const address = network(request.ip ?? "unknown");
  if (!ports.limit.allow(address)) return;

  const report = readVisit(request.body);
  if (report === null) return;

  const day = shopDay(ports.clock.now());
  // One device on one day; tomorrow the code is another one.
  const visitor = (await hashIp([ports.secret, day, request.userAgent].join("|"), address)).slice(0, 32);

  try {
    if (report.did === "paid") {
      await ports.visits.addOrderSource(report.orderId, day, visitor);
    } else {
      await ports.visits.add(
        day,
        visitor,
        factsOf(report, request.host ?? ""),
        addDays(day, -KEEP_DAYS),
      );
    }
  } catch (error) {
    // A visit that cannot be counted never disturbs the shopper.
    console.error("visit not counted", error);
  }
}
