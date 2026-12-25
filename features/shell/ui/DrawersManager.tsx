"use client";

import { useEffect } from "react";
import { Drawer } from "vaul";
import { useDrawer } from "@/features/shell/state/useDrawer";
import { CatalogueCarousel as CarouselCatalogue } from "@/features/catalogue";
import { cn } from "@/platform/utils/tailwind";

interface DrawerManagerProps {
  catalogueDataRaw: { catalogue: any[] };
}

export default function DrawerManager({ catalogueDataRaw }: DrawerManagerProps) {
  const { drawer, isOpen, closeDrawer } = useDrawer();

  // From 1024px the header has its own category menu, so this one closes instead of covering the page
  // (a rotated tablet, a resized window, a shared link opened on a computer).
  useEffect(() => {
    if (!isOpen) return;
    const desktop = window.matchMedia("(min-width: 1024px)");
    const closeOnDesktop = () => {
      if (desktop.matches) closeDrawer();
    };
    closeOnDesktop();
    desktop.addEventListener("change", closeOnDesktop);
    return () => desktop.removeEventListener("change", closeOnDesktop);
  }, [isOpen, closeDrawer]);

  return (
    <Drawer.Root
      direction="right"
      open={isOpen}
      onOpenChange={(open) => !open && closeDrawer()}
    >
      <Drawer.Portal>
        <Drawer.Overlay
          className={cn(
            "fixed inset-0 z-50 bg-black/10",
            "bottom-[var(--mobile-menu-h)] top-[var(--mobile-header-h)]",
            "lg-touch:bottom-[var(--mobile-menu-h)] lg-touch:top-[var(--desktop-header-h)]",
            "lg-desktop:bottom-0 lg-desktop:top-[calc(var(--desktop-header-h)_+_var(--desktop-catalogue-nav-h))]"
          )}
        />

        <Drawer.Content
          className={cn(
            "fixed right-0 z-50 flex w-full outline-none",
            "bottom-[var(--mobile-menu-h)] top-[var(--mobile-header-h)]",
            "lg-touch:bottom-[var(--mobile-menu-h)] lg-touch:top-[var(--desktop-header-h)]",
            "lg-touch:w-full",
            "lg-desktop:bottom-0 lg-desktop:top-[calc(var(--desktop-header-h)_+_var(--desktop-catalogue-nav-h))]"
          )}
        >
          {/* A sideways swipe belongs to the categories inside, not to the drawer. */}
          <div
            data-vaul-no-drag
            className={cn(
              "flex w-full flex-col bg-brand-700 shadow-lg",
              "overflow-y-auto"
            )}
          >
            <Drawer.Title className="sr-only">Drawer Content</Drawer.Title>
            {drawer === "catalogue" && <CarouselCatalogue catalogueDataRaw={catalogueDataRaw} />}
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
