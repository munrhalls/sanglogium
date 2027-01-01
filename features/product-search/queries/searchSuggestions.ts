import { correctSpelling } from '@/features/product-search/core/rules/correctSpelling';
import { isTooShort, searchTerms } from '@/features/product-search/core/rules/searchText';
import { rankAutocomplete } from '@/features/product-search/core/rules/searchResults';
import type { Suggestions } from '@/features/product-search/core/types/searchTypes';
import type { SearchSource } from '@/features/product-search/core/ports';

export async function getSearchSuggestions(source: SearchSource, words: string): Promise<Suggestions> {
  if (isTooShort(words)) return { products: [], problem: 'too-short' };
  try {
    const names = await source.fetchNames();
    const find = async (asked: string) =>
      rankAutocomplete((await source.fetchAutocompleteCandidates(searchTerms(asked, names))) ?? [], asked, source.getCategoryLookup());
    const products = await find(words);
    // The same second try as the results page, so the popup and the page agree.
    const corrected = products.length === 0 ? correctSpelling(words, names) : null;
    return { products: corrected ? await find(corrected) : products };
  } catch (error) {
    console.error(`[searchSuggestions] Failed for "${words}":`, error);
    return { products: [], problem: 'failed' };
  }
}
