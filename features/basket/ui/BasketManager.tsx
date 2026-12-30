"use client";
import { useShallow } from "zustand/shallow";
import { useMemo, useState, useEffect } from "react";
import useSWR from "swr";
import useBasketStore from "@/features/basket/state/basketStore";
import { DEFAULT_PARCEL } from "@/features/shipping";
import BasketSkeleton from "./BasketSkeleton";
import EmptyBasket from "./EmptyBasket";
import BasketItem from "./BasketItem";
import BasketSummary, { type RenderCheckout, type ShippingEstimate } from "./BasketSummary";

interface CmsProduct {
  _id: string;
  name: string;
  image: string;
  stock: number;
  reservedStock: number;
  price_data: {
    unit_amount: number;
    currency: string;
  };
  parcel?: {
    length: number;
    width: number;
    height: number;
    weight: number;
    distance_unit: string;
    mass_unit: string;
  };
}

async function fetchBasketProducts(productIds: string[]) {
  if (productIds.length === 0) return [];
  
  const res = await fetch(`/api/basket/products?ids=${productIds.map(encodeURIComponent).join(",")}`);
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || "Unable to load products");
  }
  
  const result = await res.json();
  if (!result.success) {
    throw new Error(result.error || "Unable to load products");
  }
  
  return result.data || [];
}

export default function BasketManager({ renderCheckout }: { renderCheckout: RenderCheckout }) {
  const { items: basket, _hasHydrated, removeProduct, setQuantity } = useBasketStore(
    useShallow((state) => ({
      items: state.items,
      _hasHydrated: state._hasHydrated,
      removeProduct: state.removeProduct,
      setQuantity: state.setQuantity,
    }))
  );

  const [shippingCost, setShippingCost] = useState<ShippingEstimate>("loading");

  const currentProductIds = useMemo(
    () => basket.map((item) => item.productId),
    [basket]
  );

  const [trackedIds, setTrackedIds] = useState<string[]>([]);

  useEffect(() => {
    if (!_hasHydrated) return;
    setTrackedIds((prev) => {
      const prevSet = new Set(prev);
      const newIds = currentProductIds.filter((id) => !prevSet.has(id));
      return newIds.length > 0 ? [...prev, ...newIds] : prev;
    });
  }, [currentProductIds, _hasHydrated]);

  // SWR relies ONLY on trackedIds, never currentProductIds
  const swrKey = _hasHydrated && trackedIds.length > 0
    ? `basket-products:${[...trackedIds].sort().join(",")}`
    : null;

  const { data, error, isValidating, mutate } = useSWR<CmsProduct[]>(
    swrKey,
    () => fetchBasketProducts(trackedIds),
    {
      revalidateOnFocus: false,
      revalidateOnReconnect: false,
    }
  );

  
  const cmsProducts = useMemo(() => data ?? [], [data]);

  // In the basket, but no longer in the shop.
  const goneIds = useMemo(
    () => (data ? basket.map((item) => item.productId).filter((id) => !data.some((p) => p._id === id)) : []),
    [basket, data]
  );

  const enrichedItems = useMemo(() => {
    return basket
      .map((item) => {
        const product = cmsProducts.find((p) => p._id === item.productId);
        if (!product) return null;

        const displayPrice = product.price_data.unit_amount / 100; // cents to dollars
        const availableStock = Math.max(0, product.stock - product.reservedStock);

        const cappedQuantity = Math.min(item.quantity, availableStock);
        return {
          productId: item.productId,
          quantity: cappedQuantity,
          originalQuantity: item.quantity,
          name: product.name,
          displayPrice,
          image: product.image,
          price_data: product.price_data,
          availableStock,
          parcel: product.parcel,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null)
      .sort((a, b) => {
        const aAvailable = a.availableStock > 0;
        const bAvailable = b.availableStock > 0;
        if (aAvailable === bAvailable) return 0;
        return aAvailable ? -1 : 1;
      });
  }, [basket, cmsProducts]);

  const { itemCount, subtotal, checkoutData, parcelData } = useMemo(() => {
    const count = enrichedItems.reduce((sum, item) => sum + item.quantity, 0);
    const total = enrichedItems.reduce(
      (sum, item) => sum + item.displayPrice * item.quantity,
      0
    );
    const checkoutItems = enrichedItems
      .filter((item) => item.quantity > 0)
      .map((item) => ({
        productId: item.productId,
        quantity: item.quantity,
        price_data: item.price_data,
        parcel: item.parcel,
        availableStock: item.availableStock,
      }));

    const parcels = enrichedItems
      .flatMap((item) => {
        const parcel = item.parcel ?? DEFAULT_PARCEL;
        const safeQty = Math.max(0, Number.isFinite(item.quantity) ? Math.floor(item.quantity) : 0);
        if (safeQty === 0) return [];
        return Array(safeQty).fill(parcel);
      });

    return {
      itemCount: count,
      subtotal: total,
      checkoutData: checkoutItems,
      parcelData: parcels,
    };
  }, [enrichedItems]);

  // The shipping estimate. Every way out of it leaves a price or "unknown", never "loading".
  useEffect(() => {
    if (parcelData.length === 0) {
      if (enrichedItems.length > 0) setShippingCost("unknown"); // everything in the basket is sold out
      return;
    }

    setShippingCost("loading");
    const request = new AbortController();
    const timeoutId = setTimeout(async () => {
      try {
        const res = await fetch('/api/basket/shipping-rates', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ parcelData }),
          signal: request.signal,
        });
        const { rate } = await res.json();
        setShippingCost(rate?.amount ?? "unknown");
      } catch (e) {
        if (request.signal.aborted) return; // the basket changed: a newer request is on its way
        console.error('Failed to fetch shipping rates:', e);
        setShippingCost("unknown");
      }
    }, 500); // 500ms debounce delay

    return () => {
      clearTimeout(timeoutId);
      request.abort();
    };
  }, [parcelData, enrichedItems]);

  if (!_hasHydrated) return <BasketSkeleton />;
  if (basket.length === 0) return <EmptyBasket />;
  if (!data && error) {
    return (
      <div role="alert" className="card-base flex flex-col items-start gap-4 p-6">
        <p className="type-body">We could not load your basket. Your items are saved.</p>
        <button
          type="button"
          onClick={() => void mutate()}
          disabled={isValidating}
          className="btn-primary px-6 py-3"
        >
          {isValidating ? "Loading…" : "Try again"}
        </button>
      </div>
    );
  }
  if (!data || currentProductIds.some(id => !trackedIds.includes(id))) return <BasketSkeleton />;

  const adjustments = enrichedItems.filter(item => item.quantity !== item.originalQuantity);
  const reviewCheckout: RenderCheckout = (items, disabled) => {
    if (!goneIds.length && !adjustments.length) return renderCheckout(items, disabled);
    return (
      <div className="space-y-2">
        <p role="status" className="type-caption">
          Stock changed. The summary includes only available quantities.
        </p>
        <button
          type="button"
          className="btn-secondary w-full py-3"
          onClick={() => {
            goneIds.forEach(id => removeProduct(id));
            adjustments.forEach(item => setQuantity(item.productId, item.quantity));
          }}
        >
          {itemCount ? "Update basket to available quantities" : "Remove unavailable items"}
        </button>
      </div>
    );
  };

  return (
    <div className="grid grid-cols-1 gap-8 lg-touch:grid-cols-[minmax(0,1fr)_minmax(22rem,34%)] lg-desktop:grid-cols-[minmax(0,1fr)_minmax(22rem,34%)]">
      <div className="card-base overflow-hidden pb-48 lg-touch:pb-0 lg-desktop:pb-0">
        {/* Header */}
        <div className="hidden border-b border-border-secondary px-6 py-3 lg-touch:grid lg-touch:grid-cols-[minmax(0,1fr)_auto_auto] lg-desktop:grid lg-desktop:grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-[2rem]">
          <div className="type-overline">
            Product
          </div>
          <div className="type-overline text-right">
            Quantity & Total
          </div>
          <div className="type-overline">
          </div>
        </div>

        {goneIds.length > 0 && (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-3 border-b border-border-secondary/60 px-4 py-4 lg-touch:px-6 lg-desktop:px-6"
          >
            <p className="type-body">
              {goneIds.length === 1
                ? "A product in your basket is no longer sold."
                : `${goneIds.length} products in your basket are no longer sold.`}
            </p>
            <button
              type="button"
              onClick={() => goneIds.forEach((id) => removeProduct(id))}
              className="btn-secondary px-4 py-2"
            >
              Remove from basket
            </button>
          </div>
        )}

        {enrichedItems.map((item) => (
          <BasketItem
            key={item.productId}
            productId={item.productId}
            name={item.name}
            quantity={item.quantity}
            displayPrice={item.displayPrice}
            image={item.image}
            availableStock={item.availableStock}
            originalQuantity={item.originalQuantity}
          />
        ))}
      </div>

      {/* Desktop sticky summary */}
      <div className="hidden lg-touch:block lg-desktop:block lg-touch:sticky lg-touch:top-4 lg-desktop:sticky lg-desktop:top-4 self-start">
        <div className="card-product-dark shadow-cardDark">
          <BasketSummary
            itemCount={itemCount}
            subtotal={subtotal}
            basketData={checkoutData}
            shippingCost={shippingCost}
            renderCheckout={reviewCheckout}
          />
        </div>
      </div>

      {/* Mobile fixed bottom bar */}
      <div className="lg-touch:hidden lg-desktop:hidden fixed bottom-[var(--mobile-menu-h)] left-0 w-full z-40 bg-surface-card border-t border-border-secondary px-4 py-4">
        <BasketSummary
          itemCount={itemCount}
          subtotal={subtotal}
          basketData={checkoutData}
          shippingCost={shippingCost}
          renderCheckout={reviewCheckout}
        />
      </div>
    </div>
  );
}
