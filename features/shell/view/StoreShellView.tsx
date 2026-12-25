import { NuqsAdapter } from "nuqs/adapters/next/app";
import { cn } from "@/platform/utils/tailwind";
import HeaderView from "@/features/shell/view/HeaderView";
import { CatalogueNavbarView } from "@/features/catalogue/server";
import DrawersManager from "@/features/shell/ui/DrawersManager";
import ActionBar from "@/features/shell/ui/ActionBar";
import Footer from "@/features/shell/ui/Footer";
import ScrollMemory from "@/features/shell/ui/ScrollMemory";
import { WebVitals } from "@/platform/analytics/WebVitals";
import { AuthHintSync } from "@/features/auth";
import { Suspense } from "react";
import type { ComponentProps, ReactNode } from "react";

interface StoreShellProps {
  children: ReactNode;
  catalogueDataRaw: ComponentProps<typeof CatalogueNavbarView>["catalogueDataRaw"];
}

export default function StoreShellView({ children, catalogueDataRaw }: StoreShellProps) {
  return (
    <NuqsAdapter>
      <div
        className={cn(
          "relative flex flex-1 flex-col overflow-hidden",
          "bg-brand-800",
          "h-full w-full flex-1",
          "shadow-[0_0_40px_rgba(246,227,213,0.015)]"
        )}
      >
        {/* The first Tab stop, seen only while it has the focus: it jumps over the header. */}
        <a
          href="#main"
          className={cn(
            "sr-only focus:not-sr-only",
            "focus:absolute focus:left-4 focus:top-2 focus:z-[60] focus:px-4 focus:py-3",
            "focus:bg-secondary-100 focus:text-sm focus:text-brand-400 focus:shadow-lg"
          )}
        >
          Skip to content
        </a>
        <HeaderView />
        <CatalogueNavbarView catalogueDataRaw={catalogueDataRaw} />
        <main
          id="main"
          tabIndex={-1}
          className={cn(
            "relative flex h-full w-full flex-1 flex-col focus:outline-none",
            "overflow-y-auto overflow-x-hidden",
            "scrollbar-none",
            "pb-[var(--mobile-menu-h)]",
            "shadow-[0_0_100px_rgba(0,0,0,0.5)]"
          )}
        >
          {children}
          <Footer />
        </main>

        <Suspense fallback={null}>
          <DrawersManager catalogueDataRaw={catalogueDataRaw} />
          <ActionBar />
          <ScrollMemory />
          <AuthHintSync />
          <WebVitals />
        </Suspense>
      </div>
    </NuqsAdapter>
  );
}
