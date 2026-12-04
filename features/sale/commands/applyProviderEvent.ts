import type { SalePorts } from "@/features/sale/core/ports";
import { eventFromPayload, providerFromEvent } from "@/features/sale/core/rules/providerEvent";
import { signatureMatches } from "@/features/sale/core/rules/signature";
import { applyProviderRecord } from "@/features/sale/commands/reconcile";

export type ApplyResult = { ok: true; applied: boolean } | { ok: false; error: "signature" | "body" | "missing" };

export async function applyProviderEvent(
  ports: SalePorts,
  input: { payload: string; signature: string },
): Promise<ApplyResult> {
  if (!signatureMatches(ports.webhookSecret, input.payload, input.signature)) {
    return { ok: false, error: "signature" };
  }
  const event = eventFromPayload(input.payload);
  if (!event) return { ok: false, error: "body" };
  const seen = await ports.store.transaction(async (tx) => tx.seenEvent(event.eventId));
  if (seen) return { ok: true, applied: false };
  const result = await applyProviderRecord(ports, event.paymentId, providerFromEvent(event));
  if (result === "missing") return { ok: false, error: "missing" };
  await ports.store.transaction(async (tx) => {
    await tx.markEvent(event.eventId);
  });
  return { ok: true, applied: true };
}
