import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
type BasketItem = { productId: string; quantity: number };

// Same rules the zod schema enforced: a non-empty string id and a positive whole-number quantity.
function isBasketItem(value: unknown): value is BasketItem {
  if (typeof value !== "object" || value === null) return false;
  const { productId, quantity } = value as Record<string, unknown>;
  return (
    typeof productId === "string" &&
    productId.length >= 1 &&
    typeof quantity === "number" &&
    Number.isSafeInteger(quantity) &&
    quantity > 0
  );
}

interface BasketState {
  items: BasketItem[];
  _hasHydrated: boolean;
}

interface BasketActions {
  addProduct: (productId: string) => void;
  removeProduct: (productId: string) => void;
  incrementQuantity: (productId: string) => void;
  decrementQuantity: (productId: string) => void;
  setQuantity: (productId: string, quantity: number) => void;
  clearIfPurchased: (paid: BasketItem[]) => void;
  setHasHydrated: (state: boolean) => void;
}

type BasketStore = BasketState & BasketActions;

// Custom storage with fallback to sessionStorage
const createFallbackStorage = () => {
  const storage = {
    getItem: (name: string) => {
      try {
        if (typeof localStorage !== "undefined") {
          return localStorage.getItem(name);
        }
      } catch (e) {
        console.warn("localStorage getItem failed, trying sessionStorage", e);
      }
      try {
        if (typeof sessionStorage !== "undefined") {
          return sessionStorage.getItem(name);
        }
      } catch (e2) {
        console.warn("sessionStorage getItem failed", e2);
      }
      return null;
    },
    setItem: (name: string, value: string) => {
      try {
        if (typeof localStorage !== "undefined") {
          localStorage.setItem(name, value);
        }
      } catch (e) {
        console.warn("localStorage setItem failed, trying sessionStorage", e);
      }
      try {
        if (typeof sessionStorage !== "undefined") {
          sessionStorage.setItem(name, value);
        }
      } catch (e2) {
        console.warn("sessionStorage setItem failed, graceful degradation", e2);
      }
    },
    removeItem: (name: string) => {
      try {
        if (typeof localStorage !== "undefined") {
          localStorage.removeItem(name);
        }
      } catch (e) {
        console.warn(
          "localStorage removeItem failed, trying sessionStorage",
          e,
        );
      }
      try {
        if (typeof sessionStorage !== "undefined") {
          sessionStorage.removeItem(name);
        }
      } catch (e2) {
        console.warn("sessionStorage removeItem failed", e2);
      }
    },
  };
  return storage;
};

const storageKey = "basket-storage";
const basketStorage = createFallbackStorage();

// A save that is not JSON counts as no save; otherwise the basket page would load forever.
function readableBasket(name: string) {
  const raw = basketStorage.getItem(name);
  try {
    JSON.parse(raw ?? "null");
    return raw;
  } catch {
    return null;
  }
}

function matchesPurchase(items: BasketItem[], paid: BasketItem[]) {
  const remaining = new Map<string, number>();
  for (const { productId, quantity } of paid) {
    remaining.set(productId, (remaining.get(productId) ?? 0) + quantity);
  }
  for (const { productId, quantity } of items) {
    remaining.set(productId, (remaining.get(productId) ?? 0) - quantity);
  }
  return [...remaining.values()].every((quantity) => quantity === 0);
}

const useBasketStore = create<BasketStore>()(
  persist(
    (set, get): BasketStore => ({
      items: [] as BasketItem[],
      _hasHydrated: false,
      addProduct: (productId) => {
        if (!isBasketItem({ productId, quantity: 1 })) {
          console.error("Invalid input:", productId);
          return;
        }
        const items = get().items;
        const existing = items.find((item) => item.productId === productId);
        if (existing) {
          set({
            items: items.map((item) =>
              item.productId === productId
                ? { ...item, quantity: item.quantity + 1 }
                : item,
            ),
          });
        } else {
          set({ items: [...items, { productId, quantity: 1 }] });
        }
      },
      removeProduct: (productId) => {
        set({ items: get().items.filter((item) => item.productId !== productId) });
      },
      incrementQuantity: (productId) => {
        set({
          items: get().items.map((item) => {
            if (item.productId === productId) {
              return { ...item, quantity: item.quantity + 1 };
            }
            return item;
          }),
        });
      },
      decrementQuantity: (productId) => {
        set({
          items: get()
            .items.map((item) => {
              if (item.productId === productId) {
                return { ...item, quantity: item.quantity - 1 };
              }
              return item;
            })
            .filter((item) => item.quantity > 0),
        });
      },
      setQuantity: (productId, quantity) => {
        if (quantity <= 0) {
          set({ items: get().items.filter((item) => item.productId !== productId) });
          return;
        }
        if (!isBasketItem({ productId, quantity })) {
          console.error("Invalid quantity:", productId, quantity);
          return;
        }
        const items = get().items;
        const existing = items.find((item) => item.productId === productId);
        if (existing) {
          set({
            items: items.map((item) =>
              item.productId === productId
                ? { ...item, quantity }
                : item,
            ),
          });
        } else {
          set({ items: [...items, { productId, quantity }] });
        }
      },
      clearIfPurchased: (paid) => {
        if (!paid.length || !matchesPurchase(get().items, paid)) return;
        // Another tab may have changed storage while the receipt was loading.
        // Rehydrating here would itself write the basket back to storage.
        const raw = basketStorage.getItem(storageKey);
        if (!raw) return;
        try {
          const saved: unknown = JSON.parse(raw)?.state?.items;
          if (!Array.isArray(saved) || !saved.every(isBasketItem) || !matchesPurchase(saved, paid)) return;
        } catch {
          return;
        }
        set({ items: [] });
      },
      setHasHydrated: (state) => {
        set({ _hasHydrated: state });
      },
    }),
    {
      name: storageKey,
      storage: createJSONStorage(() => ({ ...basketStorage, getItem: readableBasket })),
      // Checked before any page sees it: damaged lines are dropped, good ones stay.
      merge: (saved, current) => {
        const items: unknown = (saved as Partial<BasketState> | undefined)?.items;
        return { ...current, items: Array.isArray(items) ? items.filter(isBasketItem) : [] };
      },
      onRehydrateStorage: () => (state) => {
        // Set hydration flag to prevent hydration errors in Next.js SSR
        state?.setHasHydrated(true);
      },
      partialize: (state) => ({
        items: state.items,
      }),
    },
  ),
);

export const selectTotalItemsCount = (state: BasketState) =>
  state.items.reduce((sum, item) => sum + item.quantity, 0);

export const selectHasHydrated = (state: BasketState) => state._hasHydrated;

export default useBasketStore;
