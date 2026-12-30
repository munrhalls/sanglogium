import { validShippingCost } from "@/features/checkout/core/rules/shippingRate";
import { checkoutKey } from "@/features/checkout/core/rules/checkoutKey";
import "server-only";
import { redirect } from "next/navigation";
import type {
  Catalog,
  CheckoutSessions,
  CheckoutCatalog,
  Store,
} from "@/features/checkout/core/ports";
import { basketFault, combinedItems, goodsOf } from "@/features/checkout/core/rules/goods";
import type { CheckoutSession } from "@/features/checkout/core/types/checkoutTypes";
import { buildPaymentLineItems, computePaymentTotals } from "@/features/checkout/core/rules/paymentSummary";
import type { PaymentLineItem } from "@/features/checkout/core/rules/paymentSummary";
import { dedupeShippingLabel } from "@/features/shipping";

type PaymentPageData = {
  items: PaymentLineItem[];
  subtotal: number;
  grandTotal: number;
  vatAmount: number;
  shippingCost: number;
  shippingEstimatedDays?: number;
  shippingLabel: string;
  address: NonNullable<CheckoutSession["address"]>;
  email: string;
  requestKey: string;
};

export async function getPaymentPageData(ports: {
  sessions: CheckoutSessions;
  store: Pick<Store, "orderView">;
  catalogue: CheckoutCatalog;
  catalog: Catalog; // prices: the same fresh reader Pay uses
}): Promise<PaymentPageData> {
  const session = await ports.sessions.getCheckoutSession();

  if (!session.basket?.length) {
    redirect("/basket");
  }

  // A lost redirect can bring the buyer back after their purchase sold out.
  if (session.orderId) {
    const order = await ports.store.orderView(session.orderId);
    if (order?.state === "paid" && order.stripePi) {
      const bought = order.lines.map(({ offerId, qty }) => ({ productId: offerId, quantity: qty }));
      if (goodsOf(bought) === goodsOf(session.basket)) {
        redirect(`/checkout/success?payment_intent=${encodeURIComponent(order.stripePi)}`);
      }
    }
  }

  const fault = basketFault(session.basket);
  if (fault) redirect(`/basket?error=${fault}`);

  if (!session.address) {
    redirect("/checkout/address");
  }

  // No quote, or a quote for other goods.
  if (!session.shippingCode?.trim() || !validShippingCost(session.shippingCost) || session.shippingFor !== goodsOf(session.basket)) {
    redirect("/checkout/shipping");
  }

  const basket = combinedItems(session.basket);
  const ids = basket.map((i) => i.productId);

  const [found, priced] = await Promise.all([
    ports.catalogue.getPaymentProducts(ids),
    ports.catalog.prices(ids),
  ]);
  const sanityProducts = found.map((product) => {
    const unit = priced.find((p) => p.id === product._id)?.unitGrosz;
    return { ...product, price_data: typeof unit === "number" ? { unit_amount: unit } : null };
  });

  if (sanityProducts.length !== basket.length) {
    redirect("/basket?error=invalid_basket");
  }

  for (const line of basket) {
    if (!sanityProducts.some((product) => product._id === line.productId)) {
      redirect("/basket?error=invalid_basket");
    }
  }

  for (const product of sanityProducts) {
    if (!Number.isFinite(product.price_data?.unit_amount)) {
      redirect("/basket?error=invalid_total");
    }
    const requested = basket.find((line) => line.productId === product._id)?.quantity ?? 0;
    if (typeof product.stock === "number" && product.stock < requested) {
      redirect(`/basket?error=out_of_stock&id=${encodeURIComponent(product._id)}`);
    }
  }

  const items = buildPaymentLineItems(basket, sanityProducts);
  const { subtotal, grandTotal, vatAmount } = computePaymentTotals(items, session.shippingCost);

  if (grandTotal < 1) {
    redirect("/basket?error=invalid_total");
  }

  let exact = 0
  for (const item of basket) {
    const unit = sanityProducts.find((p) => p._id === item.productId)?.price_data?.unit_amount
    const line = typeof unit === 'number' ? unit * item.quantity : Number.NaN
    if (
      typeof item.productId !== 'string' || item.productId === '' ||
      item.productId.includes(',') || item.productId.includes(':') ||
      typeof unit !== 'number' || !Number.isSafeInteger(unit) || unit < 1 ||
      !Number.isSafeInteger(line)
    ) {
      redirect('/basket?error=invalid_total')
    }
    exact += line
  }
  exact += session.shippingCost
  if (!Number.isSafeInteger(exact) || exact < 1 || grandTotal !== exact) {
    redirect('/basket?error=invalid_total')
  }

  if (process.env.NODE_ENV !== "production") {
    console.log("[PAYMENT PAGE] subtotal:", subtotal, "grandTotal:", grandTotal);
  }

  const address = session.address!;
  const shippingLabel = dedupeShippingLabel(session.shippingCarrier, session.shippingMethodName);

  const email = session.email ?? "";

  const requestKey = await checkoutKey(session, grandTotal);

  return {
    items,
    subtotal,
    grandTotal,
    vatAmount,
    shippingCost: session.shippingCost,
    shippingEstimatedDays: session.shippingEstimatedDays,
    shippingLabel,
    address,
    email,
    requestKey,
  };
}
