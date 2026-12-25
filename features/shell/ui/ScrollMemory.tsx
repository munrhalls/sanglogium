"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { usePathname, useSearchParams } from "next/navigation";

// How long to keep aiming for the spot when a page has to load again and grows after it appears.
const SETTLE_MS = 2000;

const addressNow = () => window.location.pathname + window.location.search;

/** Scrolls to the spot, and again on every frame while the page is still too short for it. The shopper's own scrolling always wins. */
function scrollToSpot(main: HTMLElement, spot: number) {
  const until = performance.now() + SETTLE_MS;
  const listeners = new AbortController();
  let frame = 0;

  const stop = () => {
    cancelAnimationFrame(frame);
    listeners.abort();
  };
  const aim = () => {
    main.scrollTop = spot;
    if (main.scrollTop < spot - 1 && performance.now() < until) frame = requestAnimationFrame(aim);
    else stop();
  };

  for (const type of ["wheel", "touchstart", "keydown"]) {
    window.addEventListener(type, stop, { passive: true, signal: listeners.signal });
  }
  aim();
  return stop;
}

/**
 * The store scrolls inside <main>, not in the window, so the browser cannot do its usual part on Back.
 * Back and Forward return to the spot where a page was left, and a new page opens at its top.
 * A query change on the same page (a filter, an open menu) leaves the scroll alone.
 */
export default function ScrollMemory() {
  const pathname = usePathname();
  const query = useSearchParams().toString();
  const spots = useRef(new Map<string, number>());
  /** The page on screen: when it appeared, and the spot where it was left the time before. */
  const shown = useRef<{ address: string; pathname: string; since: number; leftAt: number } | null>(null);
  const returningTo = useRef<string | null>(null);
  const stopAiming = useRef<(() => void) | null>(null);

  useEffect(() => {
    const main = document.querySelector("main");
    if (!main) return;

    const remember = () => {
      if (shown.current) spots.current.set(shown.current.address, main.scrollTop);
    };
    // React usually shows the page during this very event, before this listener has its turn: then the return
    // is made here. If the page needs longer, the layout effect below makes it as soon as the page shows.
    const onPopState = (event: PopStateEvent) => {
      const page = shown.current;
      if (page && page.address === addressNow() && page.since >= event.timeStamp) {
        stopAiming.current = scrollToSpot(main, page.leftAt);
      } else {
        returningTo.current = addressNow();
      }
    };

    main.addEventListener("scroll", remember, { passive: true });
    window.addEventListener("popstate", onPopState);
    return () => {
      main.removeEventListener("scroll", remember);
      window.removeEventListener("popstate", onPopState);
      stopAiming.current?.();
    };
  }, []);

  useLayoutEffect(() => {
    const main = document.querySelector("main");
    const address = addressNow();
    const previous = shown.current;
    const isReturn = returningTo.current === address;
    returningTo.current = null;
    if (!main || previous?.address === address) return;

    const leftAt = spots.current.get(address) ?? 0;
    shown.current = { address, pathname, since: performance.now(), leftAt };
    if (!previous) return;

    stopAiming.current?.();
    if (isReturn) {
      stopAiming.current = scrollToSpot(main, leftAt);
      return;
    }
    if (previous.pathname !== pathname) main.scrollTop = 0;
    spots.current.set(address, main.scrollTop);
  }, [pathname, query]);

  return null;
}
