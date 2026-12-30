import { useCallback, useEffect } from "react";
import { useQueryState } from "nuqs";
import { drawerParam } from "@/features/shell/url/drawerParam";

// True only while the menu is open AND was opened by an in-app push, i.e. the
// previous history entry is the page the shopper came from.
let openedByPush = false;

// History contract, the same as the search sheet's (useSearchOverlay): opening pushes one entry and closing
// pops it. Closing must never push, otherwise Back would reopen the menu the shopper just closed.
export function useDrawer() {
  const [drawer, setDrawer] = useQueryState(
    "drawer",
    drawerParam
  );
  const isOpen = !!drawer;

  useEffect(() => {
    if (!isOpen) openedByPush = false;
  }, [isOpen]);

  const openDrawer = useCallback((value: string) => {
    openedByPush = true;
    void setDrawer(value);
  }, [setDrawer]);

  const closeDrawer = useCallback(() => {
    if (openedByPush) {
      openedByPush = false;
      window.history.back();
      return;
    }
    // Arrived on an address that already carried ?drawer= (reload, shared link):
    // there is no entry of ours to pop, so drop the param in place.
    void setDrawer(null, { history: "replace" });
  }, [setDrawer]);

  return { drawer, isOpen, openDrawer, closeDrawer };
}
