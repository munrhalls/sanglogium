import type { Ports } from "@/features/checkout/core/ports";
import { releaseOrder } from "@/features/checkout/commands/releaseOrder";
import { syncOrder } from "@/features/checkout/commands/syncOrder";
import { hasMatchingCharge, matchesOrder } from "@/features/checkout/core/rules/paymentMatch";

export async function runHousekeeping(
  ports: Ports & { cronSecret: string },
  authorization: string | null
): Promise<{ status: 200 | 401 | 500; findings: string[] }> {
  if (!ports.cronSecret || authorization !== "Bearer " + ports.cronSecret) {
    return { status: 401, findings: [] };
  }
  const now = ports.clock.now();
  const findings: string[] = [];
  const since = Math.floor(now / 1000) - 30 * 24 * 60 * 60;

  for (const id of await ports.store.endedHolds(now)) {
    try {
      await releaseOrder(ports, id);
    } catch {
      findings.push("failed " + id);
    }
  }

  for (const p of await ports.bank.succeededSince(since)) {
    if (!p.metadata.order_id) continue;
    try {
      const order =
        (await ports.store.orderByPi(p.id)) ??
        (await ports.store.orderView(p.metadata.order_id));
      if (order && !matchesOrder(p, order)) throw new Error("payment and order disagree " + p.id);
      if (!hasMatchingCharge(p, order?.totalGrosz ?? p.amount)) throw new Error("invalid charge " + p.id);
      if (!order) {
        if (
          !p.shipping ||
          !p.receiptEmail ||
          !p.metadata.lines ||
          !p.metadata.ship ||
          !p.metadata.ship_to
        ) {
          throw new Error("incomplete copy of " + p.id);
        }
        const parsed = p.metadata.lines.split(",").map((part) => {
          const f = part.split(":");
          const unitGrosz = Number(f.pop());
          const qty = Number(f.pop());
          return { offerId: f.join(":"), qty, unitGrosz };
        });
        const titles = new Map(
          (await ports.catalog.prices(parsed.map((l) => l.offerId))).map(
            (x): [string, string] => [x.id, x.title]
          )
        );
        const lines = parsed.map((l) => ({
          ...l,
          title: titles.get(l.offerId) ?? l.offerId,
        }));
        const ship = p.metadata.ship;
        const i = ship.lastIndexOf(":");
        const { short } = await ports.store.rebuildPaid({
          orderId: p.metadata.order_id,
          stripePi: p.id,
          chargeId: p.charge.id,
          amount: p.charge.amount,
          lines,
          email: p.receiptEmail,
          name: p.shipping.name,
          phone: p.shipping.phone,
          shipTo: JSON.parse(p.metadata.ship_to),
          shipMethod: ship.slice(0, i),
          shipGrosz: Number(ship.slice(i + 1)),
          created: p.created * 1000,
          now,
        });
        findings.push("rebuilt " + p.metadata.order_id);
        for (const s of short) findings.push("short " + s.offerId + " " + s.units);
      } else if (order.state !== "paid") {
        await syncOrder(ports, p.id);
      }
    } catch {
      findings.push("failed " + p.id);
    }
  }

  const paymentIds = [
    ...new Set((await ports.bank.moneyMovesSince(since)).map((m) => m.paymentId)),
  ];
  for (const paymentId of paymentIds) {
    try {
      await syncOrder(ports, paymentId);
    } catch {
      findings.push("failed " + paymentId);
    }
  }

  for (const line of await ports.store.checks()) findings.push(line);

  return { status: findings.length > 0 ? 500 : 200, findings };
}
