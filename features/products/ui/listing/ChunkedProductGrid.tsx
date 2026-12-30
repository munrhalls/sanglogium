import React from "react";
import { cn } from "@/platform/utils/tailwind";
import { productGridClass } from "@/features/products/core/definitions/gridLayout";
import { ImageRevealScript } from "@/features/products/ui/card/ImageRevealScript";
import { ImageReveal } from "@/features/products/ui/card/ImageReveal";

interface ChunkedProductGridProps {
  // One rendered <ProductChunkView /> element per chunk promise: the caller (a view) maps promises to elements, so ui/ never imports view/.
  chunks: React.ReactNode[];
  className?: string;
}

// One grid for all chunks. A chunk that is not there yet holds back the whole list (the Suspense in app/(store)/(lists)/layout.tsx),
// so a choice never swaps the old products for grey boxes.
export function ChunkedProductGrid({ chunks, className }: ChunkedProductGridProps) {
  return (
    <>
      <ImageRevealScript />
      <ImageReveal />
      <div data-testid="product-grid" className={cn(productGridClass, className)}>
        {chunks}
      </div>
    </>
  );
}
