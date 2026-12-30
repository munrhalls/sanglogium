import "server-only";

import { fetchAutocompleteCandidates, fetchMatchedProducts, fetchNames, fetchNarrowedIds } from './adapters/sanity/searchProducts';
import { getCategoryLookup } from '@/features/catalogue/server';
import { getFilterPanelOver } from '@/features/product-filtering/server';
import { scopeOf } from '@/features/product-filtering';
import { getSearchSuggestions } from './queries/searchSuggestions';
import { getSearchPage as getSearchPageQuery, type SearchParams } from './queries/getSearchPage';
import type { SearchPage } from './queries/getSearchPage';
import { createVisitorLimit } from '@/platform/utils/visitorLimit';
import { visitorKey } from './adapters/next/visitorKey';
import type { SearchSource } from './core/ports';
import { isTooShort, wordsOf } from './core/rules/searchText';
import { emptyResult } from './core/rules/searchResults';
import type { Suggestions } from './core/types/searchTypes';

const searchSource: SearchSource = {
  getCategoryLookup,
  fetchNames,
  fetchAutocompleteCandidates,
  fetchMatchedProducts,
  fetchNarrowedIds,
  getFilterPanel: (products, query) => getFilterPanelOver(products, { scope: scopeOf(null), query }),
};

// One visitor's searches that reach the catalogue: at most this many a minute, suggestions and /search pages together.
const SEARCHES_PER_MINUTE = 120;
const visitorLimit = createVisitorLimit(SEARCHES_PER_MINUTE);

// Words too short to search for never reach the catalogue, so they are not counted.
const mayAsk = async (words: string) => isTooShort(words) || visitorLimit.allow(await visitorKey());

export async function getSuggestions(q: string): Promise<Suggestions> {
  const words = wordsOf(q);
  if (!(await mayAsk(words))) return { products: [], problem: 'limited' };
  return getSearchSuggestions(searchSource, words);
}

export async function getSearchPage(params: SearchParams): Promise<SearchPage> {
  const words = wordsOf(params.q);
  if (!(await mayAsk(words))) {
    return { kind: 'results', query: words, resultsPromise: Promise.resolve(emptyResult('limited')) };
  }
  return getSearchPageQuery(searchSource, params);
}

export { getSearchMetadata } from './core/rules/searchMetadata';

export { SearchResultsView } from './view/SearchResultsView';
