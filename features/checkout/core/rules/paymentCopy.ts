import { MAX_UNITS_PER_ORDER } from "@/features/checkout/core/definitions/orderLimits";
import type { Line, Payment, ShipTo } from "@/features/checkout/core/types/order";

function isShipTo(value: unknown): value is ShipTo {
  if (!value || typeof value !== "object") return false;
  const address = value as Record<string, unknown>;
  return ["regionCode", "postalCode", "street", "streetNumber", "city"].every((key) => {
    const field = address[key];
    return typeof field === "string" && field.trim() !== "";
  });
}

// Read the order copy written by pay(). A damaged copy cannot establish a total.
export function readPaymentCopy({ lines: raw, ship, ship_to }: Payment["metadata"]) {
  if (!raw || !ship || !ship_to) return null;
  const lines: Omit<Line, "title">[] = [];
  let units = 0;
  let total = 0;
  for (const part of raw.split(",")) {
    const fields = part.split(":");
    const [offerId, quantity, price] = fields;
    if (fields.length !== 3 || !offerId.trim() || !/^\d+$/.test(quantity) || !/^\d+$/.test(price)) return null;
    const qty = Number(quantity);
    const unitGrosz = Number(price);
    units += qty;
    if (qty < 1 || units > MAX_UNITS_PER_ORDER || unitGrosz < 1 || lines.some(l => l.offerId === offerId)) return null;
    lines.push({ offerId, qty, unitGrosz });
    total += qty * unitGrosz;
  }

  const separator = ship.lastIndexOf(":");
  const shipMethod = ship.slice(0, separator);
  const cost = ship.slice(separator + 1);
  if (separator < 1 || !shipMethod.trim() || !/^\d+$/.test(cost)) return null;
  const shipGrosz = Number(cost);
  total += shipGrosz;
  if (!Number.isSafeInteger(total)) return null;

  let shipTo: unknown;
  try {
    shipTo = JSON.parse(ship_to);
  } catch {
    return null;
  }
  if (!isShipTo(shipTo)) return null;
  return { lines, shipMethod, shipGrosz, shipTo, total };
}
