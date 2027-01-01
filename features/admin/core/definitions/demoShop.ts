import type { PaidOrder } from "@/features/checkout";
import type { StockRow } from "@/features/admin/core/types/adminTypes";

// The public demo's shop. Every buyer, address, order and count is made up; the products are the shop's own.
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

type Row = {
  id: string;
  paid: number; // how long ago
  buyer: [name: string, email: string, street: string, streetNumber: string, postalCode: string, city: string];
  ship: [method: string, grosz: number];
  lines: [title: string, unitGrosz: number, qty: number][];
  refunded?: number;
  sent?: [ago: number, tracking: string];
};

const ROWS: Row[] = [
  {
    id: "7c41e9a2", paid: 2 * HOUR,
    buyer: ["Anna Przykładowa", "anna@example.com", "Kwiatowa", "12/4", "00-001", "Warszawa"],
    ship: ["inpost_paczkomat", 1590],
    lines: [["HarmonicDyne x Z Reviews Eris 50mm Dynamic Driver Headphones", 25900, 1]],
  },
  {
    id: "b83f06d1", paid: 9 * HOUR,
    buyer: ["Jan Testowy", "jan@example.com", "Długa", "7", "31-147", "Kraków"],
    ship: ["dpd_dpdclassic", 2310],
    lines: [["Sennheiser HD 800S Dynamic Open-back Headphones", 179995, 1], ["Dekoni Audio EPZ-HD800-ELVL Replacement Ear Pads for Sennheiser HD800 and HD800S Elite Velour", 5999, 1]],
  },
  {
    id: "2ae57b90", paid: 27 * HOUR,
    buyer: ["Zofia Wzorowa", "zofia@example.com", "Morska", "101", "81-222", "Gdynia"],
    ship: ["dpd_dpdclassic", 2310],
    lines: [["TOPPING L50 Headphone Amp", 16900, 1], ["FiiO K11 R2R Balanced Desktop DAC/Amp", 17599, 1]],
    refunded: 17599,
  },
  {
    id: "e6108c3f", paid: 2 * DAY,
    buyer: ["Piotr Przykład", "piotr@example.com", "Ogrodowa", "3", "61-820", "Poznań"],
    ship: ["inpost_paczkomat", 1590],
    lines: [["Dekoni Audio ETZ-TWS Premium Memory Foam Isolation Earphone Tips True Wireless", 2499, 2]],
    refunded: 6588,
  },
  {
    id: "91d4f7b6", paid: 4 * DAY,
    buyer: ["Ewa Próbna", "ewa@example.com", "Słoneczna", "18", "50-370", "Wrocław"],
    ship: ["ups_standard", 2790],
    lines: [["Audeze LCD-X Open Back Headphone", 119900, 1]],
    sent: [3 * DAY, "DEMO00000001"],
  },
  {
    id: "0f7be25d", paid: 8 * DAY,
    buyer: ["Marek Fikcyjny", "marek@example.com", "Leśna", "44", "40-009", "Katowice"],
    ship: ["dpd_dpdclassic", 2310],
    lines: [["Moondrop Blessing 3 In-Ear Monitor (IEM) Hybrid Earphones", 35999, 1], ["Dekoni Audio ETZ-MERCURY Premium Memory Foam Isolation Earphone Tips Mercury 4.9mm", 2499, 1]],
    sent: [7 * DAY, "DEMO00000002"],
  },
];

export function demoOrders(now: number): PaidOrder[] {
  return ROWS.map(({ id, paid, buyer, ship, lines, refunded = 0, sent }) => {
    const [name, email, street, streetNumber, postalCode, city] = buyer;
    return {
      id: `${id}-0000-4000-8000-000000000000`,
      paidAt: now - paid,
      totalGrosz: lines.reduce((sum, [, unitGrosz, qty]) => sum + unitGrosz * qty, ship[1]),
      email,
      name,
      phone: "+48 600 000 000",
      shipTo: { regionCode: "PL", postalCode, street, streetNumber, city },
      shipMethod: ship[0],
      lines: lines.map(([title, unitGrosz, qty]) => ({ offerId: title, title, unitGrosz, qty })),
      paymentId: null,
      refundedGrosz: refunded,
      disputedGrosz: 0,
      sent: sent ? { at: now - sent[0], tracking: sent[1], emailed: true } : null,
    };
  });
}

// The fewest for sale first, as the owner's page orders them. Reserved units match the orders to send.
export const DEMO_STOCK: StockRow[] = [
  { id: "demo-1", name: "Sennheiser HD 800S Dynamic Open-back Headphones", shelf: 1, reserved: 1 },
  { id: "demo-2", name: "TOPPING L50 Headphone Amp", shelf: 2, reserved: 1 },
  { id: "demo-3", name: "Audeze LCD-X Open Back Headphone", shelf: 3, reserved: 0 },
  { id: "demo-4", name: "FiiO K17 Desktop DAC/Amp", shelf: 4, reserved: 0 },
  { id: "demo-5", name: "Moondrop Blessing 3 In-Ear Monitor (IEM) Hybrid Earphones", shelf: 9, reserved: 0 },
  { id: "demo-6", name: "Sennheiser Momentum 5 Wireless Over-Ear ANC Headphones", shelf: 14, reserved: 0 },
  { id: "demo-7", name: "FiiO K11 R2R Balanced Desktop DAC/Amp", shelf: 17, reserved: 0 },
  { id: "demo-8", name: "HarmonicDyne x Z Reviews Eris 50mm Dynamic Driver Headphones", shelf: 41, reserved: 1 },
];
