import { Suspense, type ReactNode } from "react";
import { ProductGridSkeleton, ProductTotalRegion, ShopHeaderSkeleton } from "@/features/products";

// The plain list and a filtered one are two routes (docs/features/catalogue-architecture.md). This layout is above both and stays when a choice moves the shopper
// from one to the other, so its Suspense keeps the old list on screen until the new one is ready. The skeleton is only for arriving from elsewhere.
// Never add a loading.tsx below this file: a new route would bring its own and show it at once.
export default function ListsLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <ProductTotalRegion />
      <Suspense fallback={<ListSkeleton />}>{children}</Suspense>
    </>
  );
}

function ListSkeleton() {
  return (
    <div className="mx-auto w-full max-w-catalogue px-4 md:px-8 pb-12">
      <nav aria-label="Breadcrumb" className="flex items-center gap-2 mb-6" data-testid="breadcrumb-skeleton">
        <ol className="flex items-center gap-2">
          <li>
            <span className="type-caption bg-secondary-800 rounded w-10 h-3 animate-pulse inline-block" />
          </li>
          <li>
            <span className="type-caption text-caption select-none">/</span>
          </li>
          <li>
            <span className="type-caption bg-secondary-800 rounded w-16 h-3 animate-pulse inline-block" />
          </li>
        </ol>
      </nav>
      <ShopHeaderSkeleton />
      {/* The loaded list's row and sidebar width, so the grid does not move when the products arrive. */}
      <div className="flex flex-col lg-touch:flex-row lg-desktop:flex-row gap-8">
        <div aria-hidden="true" className="hidden lg-touch:block lg-desktop:block w-96 shrink-0" />
        <div className="min-w-0 flex-1">
          <ProductGridSkeleton />
        </div>
      </div>
    </div>
  );
}
