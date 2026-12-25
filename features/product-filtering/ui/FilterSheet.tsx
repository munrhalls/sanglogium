"use client";

import { useEffect, useRef, useState } from "react";
import { Drawer } from "vaul";
import { FunnelSimple as FunnelIcon, X as XIcon } from "@phosphor-icons/react";
import { FilterPanel } from "./FilterPanel";
import { useKeptFlag } from "@/features/product-filtering/state/keptPlace";
import type { ControlModel } from "@/features/product-filtering/core/types/controlModel";
import type { Panel } from "@/features/product-filtering/core/types/panel";
import { cn } from "@/platform/utils/tailwind";

// The mobile and tablet host of the panel (below the lg-touch and lg-desktop pair, where the sidebar is hidden): a trigger button and a bottom sheet around the same FilterPanel.
// It owns its trigger and its open state; the host only places it. Each click writes the address as in the sidebar, so there is no "show results" button to press.
// The open state survives the first choice, which builds the page anew (state/keptPlace.ts). A sheet taken over like that is already on screen, so it does not slide in.
// Never the library's `defaultOpen` for that: it lets go at the next touch, the slide starts then, and the library reads it as a swipe that closes the sheet.
// The focus goes into the sheet when it opens (`autoFocus`), stays in it, and returns to the button when it closes.
// The button is never the library's Drawer.Trigger: a sheet opened by that one freezes the body on an iPhone, and as this shop's body is one screen high, the sheet lands off screen.

type CloseWatcherClass = new () => { onclose: (() => void) | null; destroy: () => void };

export function FilterSheet({ model, panel }: { model: ControlModel; panel: Panel }) {
  const [open, setOpen] = useKeptFlag("sheet");
  const button = useRef<HTMLButtonElement>(null);
  const [takenOver, setTakenOver] = useState(open);
  if (takenOver && !open) setTakenOver(false);

  // Android's Back closes the open sheet instead of leaving the list. A browser without CloseWatcher keeps its own Back.
  useEffect(() => {
    const CloseWatcher = (window as unknown as { CloseWatcher?: CloseWatcherClass }).CloseWatcher;
    if (!open || !CloseWatcher) return;
    const watcher = new CloseWatcher();
    watcher.onclose = () => setOpen(false);
    return () => watcher.destroy();
  }, [open, setOpen]);

  return (
    <>
      <button
        ref={button}
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Open filters"
        className={cn(
          "flex min-h-11 items-center gap-2 rounded-md border border-border-secondary bg-surface-elevated px-4 py-2.5",
          "type-caption text-text-primary",
          "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-500",
          "flex lg-touch:hidden lg-desktop:hidden",
        )}
      >
        <FunnelIcon className="h-4 w-4" aria-hidden="true" />
        Filters
      </button>

      <Drawer.Root open={open} onOpenChange={setOpen} autoFocus direction="bottom">
        <Drawer.Portal>
          <Drawer.Overlay className={cn("fixed inset-0 z-50 bg-black/40", takenOver && "!animate-none")} />
          <Drawer.Content
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              button.current?.focus({ preventScroll: true });
            }}
            className={cn(
              "fixed inset-x-0 bottom-0 z-50 flex flex-col outline-none relative",
              "max-h-[85dvh] rounded-t-lg border-t border-border-secondary bg-surface-elevated",
              "bottom-[var(--mobile-menu-h)]",
              takenOver && "!animate-none",
            )}
          >
            <div className="mx-auto mt-3 h-1.5 w-10 shrink-0 rounded-full bg-border-secondary" aria-hidden="true" />
            <Drawer.Title className="sr-only">Filters</Drawer.Title>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close filters"
              className="absolute right-4 top-4 z-10 rounded-md p-1.5 text-text-caption hover:text-text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-500"
            >
              <XIcon className="h-5 w-5" aria-hidden="true" />
            </button>
            <div className="flex min-h-0 flex-1 flex-col px-2 pb-2">
              <FilterPanel model={model} panel={panel} />
            </div>
          </Drawer.Content>
        </Drawer.Portal>
      </Drawer.Root>
    </>
  );
}
