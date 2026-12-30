import type { RootCategory } from '@/features/product-search/core/rules/searchScoring';
import type { FilterPanelData } from '@/features/product-filtering';

export interface AutocompleteProduct {
  _id: string;
  name: string;
  sku?: string;
  brand: { _id: string; name: string; slug: string } | null;
  price_data: { currency: string; unit_amount: number };
  slug: { current: string };
  image: any;
  catalogueLocationKeys?: string[];
  availableStock?: number;
}

export interface SearchProduct {
  _id: string;
  name: string;
  sku?: string;
  brand: { _id: string; name: string; slug?: { current: string } } | null;
  price_data: { currency: string; unit_amount: number };
  stock: number;
  reservedStock: number;
  availableStock: number;
  slug: { current: string };
  image: any;
  catalogueLocationKeys: string[];
  filterAttributes?: Record<string, unknown>;
  brandRef?: { name: string; slug: string } | null;
  price?: number;
}

/** Why a search has nothing to show: the catalogue could not be read, this visitor searched too often, or the words hold too little to search for. */
export type SearchProblem = 'failed' | 'limited' | 'too-short';

/** The popup's products for some words. */
export interface Suggestions {
  products: AutocompleteProduct[];
  problem?: SearchProblem;
}

export interface SearchResult {
  products: SearchProduct[];
  /** The page these products are: the last one when the address asks for a page past the end. */
  page: number;
  /** Set when `products` is empty for a reason other than "nothing matches". */
  problem?: SearchProblem;
  totalCount: number;
  /** The words these products are for, when the words as typed match nothing and look misspelled. */
  corrected?: string;
  /** Products matching the words alone, before any filter is applied. */
  unfilteredCount: number;
  /** The filter feature's panel, chips and sort for these results. */
  filter?: FilterPanelData;
  /** Root category the results are narrowed to, when a valid one was requested. */
  category?: RootCategory;
  /** Per-category counts under the active filters (ignoring the category itself). */
  categoryCounts?: { id: RootCategory; label: string; count: number }[];
  /** Products matching the active filters across all categories. */
  allCategoriesCount?: number;
}

export type FeatureProduct = {
  brand: string | null;
  name: string;
  price_data: SearchProduct['price_data'];
  stock: number;
  filterAttributes?: Record<string, unknown>;
};

/** What one search asks the catalogue (built by searchTerms in core/rules/searchText.ts). */
export interface SearchTerms {
  /** The words as typed, "anything after" added: "hd 800*". */
  query: string;
  /** The same with letters and numbers split: "hd 800*" for "hd800". */
  spacedQuery: string;
  /** The ids of the products the words name in any spelling: "lcdx" names "LCD-X". */
  named: string[];
}

/** A product as the spelling rule sees it: every text a typed word may start in its name, brand and SKU. */
export interface NamedProduct {
  _id: string;
  starts: string[];
  /** The single words of its name and brand, for the spelling correction. */
  words: string[];
}
