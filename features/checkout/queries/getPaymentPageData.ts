import "server-only";
import { redirect } from "next/navigation";
import type {
  Catalog,
  CheckoutSessions,
  CheckoutCatalog,
  Store,
} from "@/features/checkout/core/ports";
import { goodsOf } from "@/features/checkout/core/rules/goods";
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

  if (session.basket.some((i) => !Number.isInteger(i.quantity) || i.quantity < 1)) {
    redirect("/basket?error=invalid_basket");
  }

  if (!session.address) {
    redirect("/checkout/address");
  }

  // No quote, or a quote for other goods.
  if (session.shippingCost === undefined || session.shippingCost === null || session.shippingFor !== goodsOf(session.basket)) {
    redirect("/checkout/shipping");
  }

  // Quantity sanity check — prevent unreasonably high orders
  const MAX_QUANTITY_PER_ITEM = 10;
  for (const item of session.basket) {
    if (item.quantity > MAX_QUANTITY_PER_ITEM) {
      redirect(`/basket?error=excessive_quantity&id=${item.productId}`);
    }
  }

  const ids = session.basket.map((i) => i.productId);

  const [found, priced] = await Promise.all([
    ports.catalogue.getPaymentProducts(ids),
    ports.catalog.prices(ids),
  ]);
  const sanityProducts = found.map((product) => {
    const unit = priced.find((p) => p.id === product._id)?.unitGrosz;
    return { ...product, price_data: typeof unit === "number" ? { unit_amount: unit } : null };
  });

  if (sanityProducts.length !== session.basket.length) {
    redirect("/basket?error=invalid_basket");
  }

  for (const product of sanityProducts) {
    if (!Number.isFinite(product.price_data?.unit_amount)) {
      redirect("/basket?error=invalid_total");
    }
    if (product.stock === 0) {
      redirect(`/basket?error=out_of_stock&id=${product._id}`);
    }
  }

  const items = buildPaymentLineItems(session.basket, sanityProducts);
  const { subtotal, grandTotal, vatAmount } = computePaymentTotals(items, session.shippingCost);

  if (grandTotal < 1) {
    redirect("/basket?error=invalid_total");
  }

  let exact = 0
  for (const item of session.basket) {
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
  if (!Number.isSafeInteger(session.shippingCost) || session.shippingCost < 0) {
    redirect('/basket?error=invalid_total')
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

  // Covers everything the Pay request's hash covers, so any change gets a new idemKey.
  const keyed = JSON.stringify({
    basket: session.basket
      .map(({ productId, quantity }) => ({ productId, quantity }))
      .sort((a, b) => (a.productId < b.productId ? -1 : a.productId > b.productId ? 1 : 0)),
    address,
    email,
    shippingCode: session.shippingCode,
    shippingCost: session.shippingCost,
    grandTotal,
  });
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(keyed));
  const requestKey = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");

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
