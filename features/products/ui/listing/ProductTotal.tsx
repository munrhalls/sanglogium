"use client";

import { useEffect } from "react";

// The number of products in the list, as shown and as said. A screen reader says a change only in a region that was already on the page, and the first choice
// builds the whole page anew, so the region belongs to the list layout and the number is written into it.

const REGION = "product-total";

export function ProductTotalRegion() {
  return <p id={REGION} aria-live="polite" className="sr-only" />;
}

export function ProductTotal({ count }: { count: number }) {
  const text = `${count} ${count === 1 ? "product" : "products"}`;
  useEffect(() => {
    const region = document.getElementById(REGION);
    if (region) region.textContent = text;
  }, [text]);
  return <span className="type-caption text-text-caption">{text}</span>;
}
