import "server-only";
import type { PaidOrder } from "@/features/checkout";
import { courierName, trackingUrl } from "@/features/shipping";
import { sendEmail } from "@/platform/email/send";
import { formatPrice } from "@/platform/utils/price";

// Buyers type their own name and address, so these go in as text, never as HTML.
const asText = (value: string) => value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// Tells the buyer their parcel is on its way. Throws when the email service did not take the email.
export async function orderSentEmail(order: PaidOrder, tracking: string): Promise<void> {
  const number = order.id.slice(0, 8);
  const courier = courierName(order.shipMethod);
  const link = trackingUrl(order.shipMethod, tracking);
  const { street, streetNumber, postalCode, city } = order.shipTo;
  await sendEmail({
    type: "Order Sent",
    to: order.email,
    devLabel: link ?? tracking,
    subject: `Your order ${number} is on its way — Sang Logium`,
    html: `
      <p>Hi ${asText(order.name)},</p>
      <p>Your order <strong>${number}</strong> is on its way${courier ? ` with ${courier}` : ""}.</p>
      <p>Tracking number: <strong>${asText(tracking)}</strong></p>
      ${link ? `<p><a href="${asText(link)}">Follow your parcel</a></p>` : ""}
      <p>It can take up to 24 hours until the courier shows it.</p>
      <p>Your order:</p>
      <ul>${order.lines.map((line) => `<li>${line.qty} × ${asText(line.title)}</li>`).join("")}</ul>
      ${order.refundedGrosz > 0 ? `<p>Already refunded: ${formatPrice(order.refundedGrosz)}. A refunded item is not in the parcel.</p>` : ""}
      <p>Going to: ${asText(`${street} ${streetNumber}, ${postalCode} ${city}`)}</p>
    `,
  });
}
