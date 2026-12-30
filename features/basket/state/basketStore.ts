import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { z } from "zod";

// Zod schema for validation
const BasketItemSchema = z.object({
  productId: z.string().min(1),
  quantity: z.number().int().positive(),
});

// Infer TypeScript types from Zod schema
type BasketItem = z.infer<typeof BasketItemSchema>;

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
        // Input validation using Zod schema
        const result = BasketItemSchema.safeParse({
          productId,
          quantity: 1,
        });
        if (!result.success) {
          console.error("Invalid input:", result.error);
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
          set({ items: [...items, result.data] });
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
        const result = BasketItemSchema.safeParse({ productId, quantity });
        if (!result.success) {
          console.error("Invalid quantity:", result.error);
          return;
        }
        const items = get().items;
        const existing = items.find((item) => item.productId === productId);
        if (existing) {
          set({
            items: items.map((item) =>
              item.productId === productId
                ? { ...item, quantity: result.data.quantity }
                : item,
            ),
          });
        } else {
          set({ items: [...items, result.data] });
        }
      },
      clearIfPurchased: (paid) => {
        if (!paid.length || !matchesPurchase(get().items, paid)) return;
        // Another tab may have changed storage while the receipt was loading.
        // Rehydrating here would itself write the basket back to storage.
        const raw = basketStorage.getItem(storageKey);
        if (!raw) return;
        try {
          const saved = z.array(BasketItemSchema).safeParse(JSON.parse(raw)?.state?.items);
          if (!saved.success || !matchesPurchase(saved.data, paid)) return;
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
      storage: createJSONStorage(() => basketStorage),
      onRehydrateStorage: () => (state) => {
        // Set hydration flag to prevent hydration errors in Next.js SSR
        state?.setHasHydrated(true);
        // Hydration validation using Zod schema
        if (state) {
          const result = z.array(BasketItemSchema).safeParse(state.items);
          if (!result.success) {
            console.error(
              "Invalid basket state from storage, resetting to empty:",
              result.error,
            );
            state.items = [];
          }
        }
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
