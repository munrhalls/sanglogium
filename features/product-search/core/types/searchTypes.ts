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

export interface SearchResult {
  products: SearchProduct[];
  totalCount: number;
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
  /** The search failed or was refused, so an empty result says nothing about the catalogue. */
  failed?: true;
}

export type FeatureProduct = {
  brand: string | null;
  name: string;
  price_data: SearchProduct['price_data'];
  stock: number;
  filterAttributes?: Record<string, unknown>;
};

/** The patterns one search gives the catalogue matcher (built by searchTerms in core/rules/searchText.ts). */
export interface SearchTerms {
  /** The words, "anything after" added: "hd 800*". */
  query: string;
  /** The same with letters and numbers split: "hd 800*" for "hd800". */
  spacedQuery: string;
  /** The words with every space and symbol removed, matched anywhere: "*lcdx*". */
  joinedAnywhere: string;
  /** The same, matched from the start: "lcdx*". */
  joinedStart: string;
  /** The first one, two and three words as a possible brand, the rest as a name ("Dekoni Audio" + "Ear Pads*"). Always three entries; both null when there are not enough words. */
  brandSplits: { brand: string | null; rest: string | null }[];
  /** false: the words as typed (fast). true: also ignore spaces, symbols and the line between brand and name (slow). */
  loose: boolean;
}
