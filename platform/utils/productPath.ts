// Slugs may hold & | / and must be encoded.
export function productPath(slug: string): string {
  return `/product/${encodeURIComponent(slug)}`;
}
