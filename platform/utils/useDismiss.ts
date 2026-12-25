"use client";

import { useCallback, useEffect, type RefObject } from "react";

/**
 * Closes an open menu as soon as the person moves on from it: a press or a focus outside `ref`,
 * browser Back or Forward, or Escape. Returns the close that Escape uses, for a close button too:
 * it also puts the focus back on the button that opened the menu (the one with aria-expanded).
 */
export function useDismiss(ref: RefObject<HTMLElement | null>, isOpen: boolean, close: () => void) {
  const dismiss = useCallback(() => {
    ref.current?.querySelector<HTMLElement>('[aria-expanded="true"]')?.focus();
    close();
  }, [ref, close]);

  useEffect(() => {
    if (!isOpen) return;

    const onOutside = (event: Event) => {
      if (!ref.current?.contains(event.target as Node)) close();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") dismiss();
    };

    document.addEventListener("pointerdown", onOutside);
    document.addEventListener("focusin", onOutside);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("popstate", close);
    return () => {
      document.removeEventListener("pointerdown", onOutside);
      document.removeEventListener("focusin", onOutside);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("popstate", close);
    };
  }, [ref, isOpen, close, dismiss]);

  return dismiss;
}
