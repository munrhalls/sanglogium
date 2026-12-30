import { readPaymentCopy } from "@/features/checkout/core/rules/paymentCopy";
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
  const failedPi = new Set<string>();
  const failPi = (id: string) => {
    if (failedPi.has(id)) return;
    failedPi.add(id);
    findings.push("failed " + id);
  };
  const since = Math.floor(now / 1000) - 30 * 24 * 60 * 60;

  const scan = async <T>(label: string, read: () => Promise<T[]>): Promise<T[]> => {
    try {
      return await read();
    } catch {
      findings.push("failed " + label);
      return [];
    }
  };

  const held: string[] = [];
  for (const id of await scan("endedHolds", () => ports.store.endedHolds(now))) {
    try {
      if ((await releaseOrder(ports, id)) === "held") held.push(id);
    } catch {
      findings.push("failed " + id);
    }
  }

  const paidCharges = new Map<string, string>();
  for (const p of await scan("succeededSince", () => ports.bank.succeededSince(since))) {
    try {
      const linked = await ports.store.orderByPi(p.id);
      if (!p.metadata.order_id) {
        if (linked) throw new Error("payment missing order reference " + p.id);
        continue;
      }
      const order = linked ?? (await ports.store.orderView(p.metadata.order_id));
      if (order && !matchesOrder(p, order)) throw new Error("payment and order disagree " + p.id);
      if (!hasMatchingCharge(p, order?.totalGrosz ?? p.amount)) throw new Error("invalid charge " + p.id);
      if (order?.state === "paid") paidCharges.set(order.id, p.charge.id);
      if (!order) {
        const copy = readPaymentCopy(p.metadata);
        if (!p.shipping || !p.receiptEmail || !copy || copy.total !== p.amount) {
          throw new Error("invalid copy of " + p.id);
        }
        let titles = new Map<string, string>();
        let catalogDown = false;
        try {
          titles = new Map(
            (await ports.catalog.prices(copy.lines.map((l) => l.offerId))).map(
              (x): [string, string] => [x.id, x.title]
            )
          );
        } catch {
          catalogDown = true;
        }
        const lines = copy.lines.map((l) => ({
          ...l,
          title: titles.get(l.offerId) || l.offerId,
        }));
        const { short } = await ports.store.rebuildPaid({
          orderId: p.metadata.order_id,
          stripePi: p.id,
          chargeId: p.charge.id,
          amount: p.charge.amount,
          lines,
          email: p.receiptEmail,
          name: p.shipping.name,
          phone: p.shipping.phone,
          shipTo: copy.shipTo,
          shipMethod: copy.shipMethod,
          shipGrosz: copy.shipGrosz,
          created: p.created * 1000,
          now,
        });
        findings.push("rebuilt " + p.metadata.order_id);
        if (catalogDown) findings.push("catalog unavailable " + p.id);
        for (const s of short) findings.push("short " + s.offerId + " " + s.units);
      } else if (order.state !== "paid") {
        if (!(await syncOrder(ports, p.id))) failPi(p.id);
      }
    } catch {
      failPi(p.id);
    }
  }

  const paymentIds = [
    ...new Set((await scan("moneyMovesSince", () => ports.bank.moneyMovesSince(since))).map((m) => m.paymentId)),
  ];
  for (const paymentId of paymentIds) {
    try {
      if (!(await syncOrder(ports, paymentId)) && (await ports.store.orderByPi(paymentId))) failPi(paymentId);
    } catch {
      failPi(paymentId);
    }
  }

  if (held.length > 0) {
    const overdue = new Set(await scan("endedHolds", () => ports.store.endedHolds(now)));
    for (const id of held) if (overdue.has(id)) findings.push("held " + id);
  }

  for (const line of await scan("checks", () => ports.store.checks(paidCharges))) findings.push(line);

  return { status: findings.length > 0 ? 500 : 200, findings };
}
