import { isTooShort, searchTerms } from '@/features/product-search/core/rules/searchText';
import { rankAutocomplete } from '@/features/product-search/core/rules/searchResults';
import type { Suggestions } from '@/features/product-search/core/types/searchTypes';
import type { SearchSource } from '@/features/product-search/core/ports';

export async function getSearchSuggestions(source: SearchSource, words: string): Promise<Suggestions> {
  if (isTooShort(words)) return { products: [], problem: 'too-short' };
  try {
    const products = (await source.fetchAutocompleteCandidates(searchTerms(words, await source.fetchNames()))) ?? [];
    return { products: rankAutocomplete(products, words, source.getCategoryLookup()) };
  } catch (error) {
    console.error(`[searchSuggestions] Failed for "${words}":`, error);
    return { products: [], problem: 'failed' };
  }
}
