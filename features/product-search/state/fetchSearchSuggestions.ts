import type { AutocompleteProduct } from '@/features/product-search/core/types/searchTypes';

/** The popup's products for some words. Rejects when there is no answer to show (the shop said wait or cannot search now, or the request was cut off), so no failure passes for "nothing matches". */
export async function fetchSearchSuggestions(query: string, signal: AbortSignal): Promise<AutocompleteProduct[]> {
  const response = await fetch(`/api/search/suggestions?q=${encodeURIComponent(query)}`, { signal });
  if (!response.ok) throw new Error(`search suggestions answered ${response.status}`);
  const { products } = (await response.json()) as { products: AutocompleteProduct[] };
  return products;
}
