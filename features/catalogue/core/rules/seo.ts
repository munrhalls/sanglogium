type RawQuery = { [key: string]: string | string[] | undefined };

/** Canonical path for a category, ignoring all query facets. */
export function canonicalCategoryPath(slug: string[]): string {
  return `/products/${slug.join("/")}`;
}

/**
 * Each page of a listing is its own canonical (Google pagination guidance);
 * filtered and sorted variants point at the base.
 */
export function canonicalListingPath(basePath: string, query: RawQuery): string {
  const page = Number(Array.isArray(query.page) ? query.page[0] : query.page);
  const otherKeys = Object.keys(query).filter((key) => key !== "page" && key !== "_rsc");
  if (Number.isInteger(page) && page > 1 && otherKeys.length === 0) return `${basePath}?page=${page}`;
  return basePath;
}

// Search results past page 1 are not indexed.
export function isFacetedQuery(query: RawQuery): boolean {
  const page = Array.isArray(query.page) ? query.page[0] : query.page;
  return Boolean(page && page !== '1');
}
