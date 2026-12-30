import { isTooShort, searchTerms } from '@/features/product-search/core/rules/searchText';
import { buildSearchResult, emptyResult, scopeToCategory, toFeatureProducts } from '@/features/product-search/core/rules/searchResults';
import type { SearchResult } from '@/features/product-search/core/types/searchTypes';
import type { SearchSource } from '@/features/product-search/core/ports';

const DEFAULT_PER_PAGE = 24;

export async function searchProductsFullQuery(
  source: SearchSource,
  words: string,
  sort?: string,
  page: number = 1,
  perPage: number = DEFAULT_PER_PAGE,
  filterQuery: Record<string, string | string[] | undefined> = {},
  category?: string
): Promise<SearchResult> {
  if (!words) return emptyResult();
  if (isTooShort(words)) return emptyResult('too-short');

  const safePage = Math.max(1, Math.floor(page) || 1);
  const effectivePerPage = Math.max(1, Math.floor(perPage) || DEFAULT_PER_PAGE);

  try {
    const lookup = source.getCategoryLookup();
    const terms = searchTerms(words, await source.fetchNames());
    const matched = (await source.fetchMatchedProducts(terms)) ?? [];
    if (matched.length === 0) return emptyResult();

    const { category: activeCategory, scoped } = scopeToCategory({ matched, category, lookup });
    // The narrowing holds every chosen filter, so it comes from all matched products: a category's own panel does not know
    // a brand the category lacks, and the numbers beside the other categories would ignore it. The panel drawn is the category's.
    const whole = await source.getFilterPanel(toFeatureProducts(matched), filterQuery);
    const { narrowing: _narrowing, ...filter } = activeCategory
      ? await source.getFilterPanel(toFeatureProducts(scoped), filterQuery)
      : whole;
    const narrowedIds = await source.fetchNarrowedIds(terms, whole.narrowing);
    if (narrowedIds === null) throw new Error('narrowed ids read failed');

    return buildSearchResult({
      matched,
      scoped,
      category: activeCategory,
      narrowedIds,
      filter,
      unfilteredCount: matched.length,
      rawQuery: words,
      sort,
      page: safePage,
      perPage: effectivePerPage,
      lookup,
    });
  } catch (error) {
    console.error(`[searchProductsFull] Failed for "${words}", sort "${sort}", page ${page}:`, error);
    return emptyResult('failed');
  }
}
