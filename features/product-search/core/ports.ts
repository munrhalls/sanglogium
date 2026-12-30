import type { AutocompleteProduct, FeatureProduct, NamedProduct, SearchProduct, SearchTerms } from './types/searchTypes';
import type { CategoryLookup } from '@/features/catalogue';
import type { FilterPanelResult, Narrowing } from '@/features/product-filtering';

export type SearchSource = {
  getCategoryLookup(): CategoryLookup;
  fetchNames(): Promise<NamedProduct[]>;
  fetchAutocompleteCandidates(terms: SearchTerms): Promise<AutocompleteProduct[] | null>;
  fetchMatchedProducts(terms: SearchTerms): Promise<SearchProduct[] | null>;
  fetchNarrowedIds(terms: SearchTerms, narrowing: Narrowing): Promise<string[] | null>;
  getFilterPanel(products: FeatureProduct[], query: Record<string, string | string[] | undefined>): Promise<FilterPanelResult>;
};
