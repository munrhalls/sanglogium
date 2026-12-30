import "server-only";
import { isTestMode } from "@/features/checkout/core/definitions/stripeMode";
import type { PaidOrder } from "@/features/checkout/core/types/order";
import { courierName } from "@/features/shipping";
import { asText } from "@/platform/email/asText";
import { sendEmail } from "@/platform/email/send";
import { formatPrice } from "@/platform/utils/price";

const cell = "padding:8px 0;border-bottom:1px solid #ddd";

// The buyer's copy of a paid order. Throws when the email service did not take the email.
export async function orderPaidEmail(order: PaidOrder): Promise<void> {
  const number = order.id.slice(0, 8);
  const goods = order.lines.reduce((sum, line) => sum + line.qty * line.unitGrosz, 0);
  const courier = courierName(order.shipMethod);
  const { street, streetNumber, postalCode, city } = order.shipTo;
  const row = (what: string, grosz: number) =>
    `<tr><td style="${cell}">${what}</td><td style="${cell};text-align:right;white-space:nowrap">${formatPrice(grosz)}</td></tr>`;
  await sendEmail({
    type: "Order Paid",
    to: order.email,
    devLabel: order.id,
    subject: `${isTestMode ? "Test order" : "Order"} ${number} confirmed — Sang Logium`,
    html: `
      <div style="max-width:560px;font-family:Arial,sans-serif;font-size:16px;line-height:1.5;color:#1a1a1a">
        <p>Hi ${asText(order.name)},</p>
        <p>${
          isTestMode
            ? "Your test payment went through. No money was charged and no parcel will be sent."
            : "We have received your payment. We will write again when your parcel is on its way."
        }</p>
        <table role="presentation" width="100%" style="border-collapse:collapse">
          ${order.lines.map((line) => row(`${line.qty} × ${asText(line.title)}`, line.qty * line.unitGrosz)).join("")}
          ${row(`Shipping${courier ? ` · ${courier}` : ""}`, order.totalGrosz - goods)}
          ${row("<strong>Total</strong>", order.totalGrosz)}
        </table>
        <p>Going to: ${asText(`${street} ${streetNumber}, ${postalCode} ${city}`)}</p>
        <p style="color:#666;font-size:14px">Order reference: ${order.id}</p>
      </div>
    `,
  });
}
