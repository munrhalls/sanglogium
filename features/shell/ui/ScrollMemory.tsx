"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { usePathname, useSearchParams } from "next/navigation";

// How long to keep aiming for the spot when a page has to load again and grows after it appears.
const SETTLE_MS = 2000;

const addressNow = () => window.location.pathname + window.location.search;

/**
 * The store scrolls inside <main>, not in the window, so the browser cannot do its usual part on Back.
 * Back and Forward return to the spot where a page was left, and a new page opens at its top.
 * A query change on the same page (a filter, an open menu) leaves the scroll alone.
 */
export default function ScrollMemory() {
  const pathname = usePathname();
  const query = useSearchParams().toString();
  const spots = useRef(new Map<string, number>());
  const shown = useRef<{ address: string; pathname: string } | null>(null);
  const returningTo = useRef<string | null>(null);

  useEffect(() => {
    const main = document.querySelector("main");
    if (!main) return;

    const remember = () => {
      if (shown.current) spots.current.set(shown.current.address, main.scrollTop);
    };
    const onPopState = () => {
      returningTo.current = addressNow();
    };

    main.addEventListener("scroll", remember, { passive: true });
    window.addEventListener("popstate", onPopState);
    return () => {
      main.removeEventListener("scroll", remember);
      window.removeEventListener("popstate", onPopState);
    };
  }, []);

  useLayoutEffect(() => {
    const main = document.querySelector("main");
    const address = addressNow();
    const previous = shown.current;
    const isReturn = returningTo.current === address;
    shown.current = { address, pathname };
    returningTo.current = null;
    if (!main || !previous || previous.address === address) return;

    if (!isReturn) {
      if (previous.pathname !== pathname) main.scrollTop = 0;
      spots.current.set(address, main.scrollTop);
      return;
    }

    const spot = spots.current.get(address) ?? 0;
    const until = performance.now() + SETTLE_MS;
    let frame = 0;
    const aim = () => {
      main.scrollTop = spot;
      if (main.scrollTop < spot - 1 && performance.now() < until) frame = requestAnimationFrame(aim);
    };
    const stop = () => cancelAnimationFrame(frame);

    // The shopper's own scrolling always wins.
    const listeners = new AbortController();
    for (const type of ["wheel", "touchstart", "keydown"]) {
      window.addEventListener(type, stop, { passive: true, signal: listeners.signal });
    }
    aim();

    return () => {
      stop();
      listeners.abort();
    };
  }, [pathname, query]);

  return null;
}
