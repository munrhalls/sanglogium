"use client";

// The address of a list, as every part of the filter UI (the panel, the chips, the sort menu) reads and writes it.
// Read: `state` is what the address says and, from the click on, what it is about to say, so a choice shows at once; the server's answer then takes its place.
// Write: a change becomes the address it leads to and the address is pushed: in a transition, so the old page stays visible while the new one renders; without scrolling;
// as one history entry per change, so Back undoes it.
// A push commits later than the click. Until the page shows the address last written, the next change starts from it and not from the page's older address,
// so quick changes add up instead of undoing each other. That address is one fact about the one URL, so it is kept once for the page, not once per hook:
// a chip clicked right after a panel click still starts from the panel's address.

import { startTransition, useCallback, useEffect, useMemo, useOptimistic } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { buildUrlContract } from "@/features/product-filtering/url/controlUrl";
import type { ControlModel } from "@/features/product-filtering/core/types/controlModel";
import type { UrlContract, UrlState } from "@/features/product-filtering/core/types/urlState";

/** A change: the address it leads to, from the address it starts at. */
export type AddressChange = (contract: UrlContract, address: string) => string;

let lastWritten: string | null = null;

export function useAddress(model: ControlModel): { state: UrlState; write: (change: AddressChange) => void } {
  const router = useRouter();
  const pathname = usePathname();
  const query = useSearchParams().toString();
  const current = query ? `?${query}` : "";
  const contract = useMemo(() => buildUrlContract(model), [model]);
  const [address, showAddress] = useOptimistic(current);
  const state = useMemo(() => contract.decode(address), [contract, address]);

  useEffect(() => {
    lastWritten = null;
  }, [current]);

  const write = useCallback(
    (change: AddressChange) => {
      const next = change(contract, lastWritten ?? current);
      lastWritten = next;
      const href = `${pathname}${next}`;
      startTransition(() => {
        showAddress(next);
        // Next.js 15.5 forgets `scroll: false` when it answers a push from its copy of the bare path, and the page jumps to its top.
        // Asking for the exact address first gives the push its own answer; it is the same one request.
        router.prefetch(href);
        router.push(href, { scroll: false });
      });
    },
    [contract, current, pathname, router, showAddress],
  );

  return { state, write };
}
