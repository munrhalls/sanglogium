"use client";

import { ShoppingCartIcon } from "@phosphor-icons/react";
import { NavActionItem } from "@/platform/design/ui/NavActionItem";
import useBasketStore, { selectTotalItemsCount, selectHasHydrated } from "@/features/basket/state/basketStore";

export function BasketButton() {
  const itemCount = useBasketStore(selectTotalItemsCount);
  const hasHydrated = useBasketStore(selectHasHydrated);

  const displayCount = hasHydrated ? itemCount : 0;

  return (
    <NavActionItem
      icon={<ShoppingCartIcon size={24} />}
      label="Basket"
      badgeCount={displayCount}
      href="/basket" prefetch={displayCount > 0 ? undefined : false}
    />
  );
}
