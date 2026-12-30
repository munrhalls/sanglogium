import { validShippingCost } from "@/features/checkout/core/rules/shippingRate";
import { checkoutKey } from "@/features/checkout/core/rules/checkoutKey";
import type { BotCheck, CheckoutSessions, Ports } from "@/features/checkout/core/ports";
import type { PayResponse } from "@/features/checkout/core/types/checkoutTypes";
import { pay } from "@/features/checkout/commands/pay";
import { readPayRequest } from "@/features/checkout/core/rules/payRequest";
import { hashIp } from "@/platform/utils/ipHash";
import { readCheckoutAddress, shipToOf } from "@/features/checkout/core/rules/address";
import { isEmail } from "@/features/checkout/core/rules/email";
import { basketFault, combinedItems, goodsOf } from "@/features/checkout/core/rules/goods";

type Answer = { status: number; body: PayResponse };

const BAD_REQUEST: Answer = { status: 400, body: { ok: false, reason: "bad_request" } };
const FAILED: Answer = { status: 500, body: { ok: false, reason: "error" } };

// A Pay from the browser's request and the signed session. The request and the session are
// checked before the database, Stripe or Turnstile is touched.
export async function checkoutPay(
  ports: Ports & { botCheck: BotCheck; sessions: CheckoutSessions; ipSecret: string },
  input: { body: unknown; ip: string | null }
): Promise<Answer> {
  try {
    const request = readPayRequest(input.body);
    if (!request) return BAD_REQUEST;

    const session = await ports.sessions.getCheckoutSession();
    const { basket, address, email, shippingCode, shippingCost, shippingFor } = session;
    if (
      !basket?.length ||
      basketFault(basket) ||
      !address ||
      !readCheckoutAddress(address).ok ||
      !isEmail(email) ||
      !shippingCode?.trim() ||
      !validShippingCost(shippingCost) ||
      shippingFor !== goodsOf(basket)
    ) {
      return BAD_REQUEST;
    }
    if (request.requestKey !== await checkoutKey(session, request.expectedTotal)) {
      return { status: 409, body: { ok: false, reason: "checkout_changed" } };
    }
    if (!ports.ipSecret) return FAILED;

    const result = await pay(ports, {
      idemKey: request.idemKey,
      botToken: request.botToken,
      ipHash: await hashIp(ports.ipSecret, input.ip ?? "unknown"),
      lines: combinedItems(basket).map((item) => ({ offerId: item.productId, qty: item.quantity })),
      email,
      name: `${address.firstName} ${address.lastName}`,
      phone: address.phone,
      shipTo: shipToOf(address),
      ship: { method: shippingCode, grosz: shippingCost },
      expectedTotal: request.expectedTotal,
      sessionOrderId: session.orderId ?? null,
    });
    if (!result.ok) return { status: 200, body: result };

    session.orderId = result.orderId;
    session.orderPaymentId = result.paymentId;
    session.orderRequestKey = request.requestKey;
    session.orderTotal = result.total;
    session.orderIdemKey = request.idemKey;
    await session.save();
    const { total, clientSecret, holdUntil } = result;
    return { status: 200, body: { ok: true, total, clientSecret, holdUntil } };
  } catch (error) {
    console.error("checkout pay", error);
    return FAILED;
  }
}
