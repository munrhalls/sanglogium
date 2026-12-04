import type { ProviderRecord } from "@/features/sale/core/rules/machines";
import type { ProviderEvent, ProviderEventName } from "@/features/sale/core/types/saleTypes";

const names: readonly ProviderEventName[] = ["authorized", "declined", "captured", "voided"];

export function eventFromPayload(payload: string): ProviderEvent | null {
  let raw: unknown;
  try {
    raw = JSON.parse(payload);
  } catch {
    return null;
  }
  if (!raw || typeof raw !== "object") return null;
  const body = raw as Record<string, unknown>;
  if (typeof body.eventId !== "string" || body.eventId.length === 0) return null;
  if (typeof body.paymentId !== "string" || body.paymentId.length === 0) return null;
  if (typeof body.name !== "string" || !names.includes(body.name as ProviderEventName)) return null;
  if (body.providerRef != null && typeof body.providerRef !== "string") return null;
  const amountGrosz = body.name === "captured" ? body.amountGrosz : null;
  if (body.name === "captured" && !Number.isInteger(amountGrosz)) return null;
  return {
    eventId: body.eventId,
    paymentId: body.paymentId,
    name: body.name as ProviderEventName,
    providerRef: body.providerRef == null ? null : body.providerRef,
    amountGrosz: body.name === "captured" ? (amountGrosz as number) : null,
  };
}

export function providerFromEvent(event: ProviderEvent): ProviderRecord {
  if (event.name === "captured") return { state: "captured", amountGrosz: event.amountGrosz as number };
  if (event.name === "authorized") return { state: "authorized" };
  if (event.name === "declined") return { state: "declined" };
  return { state: "voided" };
}
