import "server-only";

import { sanityFetch } from '@/platform/sanity/client';
import groq from 'groq';
import { tokenize, wordStarts } from '@/features/product-search/core/rules/searchText';
import type { AutocompleteProduct, NamedProduct, SearchProduct, SearchTerms } from '@/features/product-search/core/types/searchTypes';
import type { Narrowing } from '@/features/product-filtering';

const MAX_SORT_WINDOW = 2000;
const NAMES_MAX_AGE_MS = 5 * 60_000;

const LISTED = `_type == "product" && defined(catalogueLocationKeys) && count(catalogueLocationKeys) > 0`;

// One GROQ predicate for suggestions and results, so both see the same matched set: the words as typed, plus the products
// they name in another spelling ($named). The suggestions score ALL of it (not just the first N by _id), which is what
// keeps the popup's top rows equal to the results page's top rows.
// Sanity answers all of it from its index (about 25 ms, measured). A line that rewrites a field or tests a parameter
// ("$x != null && …") turns the index off: twenty times slower, and a product whose words sit in two specifications
// ("balanced 4.4mm cable") is lost.
const SEARCH_MATCH = `${LISTED} && (
        _id in $named ||
        name match $query ||
        name match $spacedQuery ||
        sku match $query ||
        brand._ref in *[_type == "brand" && (name match $query || name match $spacedQuery)]._id ||
        specifications[].value match $query ||
        specifications[].value match $spacedQuery ||
        overviewFields[].value match $query ||
        overviewFields[].value match $spacedQuery
      )`;

let names: { readAt: number; products: NamedProduct[] } | undefined;

/**
 * Every product, ready for the spelling rule (isNamed). Kept in memory for five minutes by one running server copy, because
 * Next's Data Cache keeps nothing on Cloudflare. A name changed since then is still found as typed.
 */
export async function fetchNames(): Promise<NamedProduct[]> {
  if (names && Date.now() - names.readAt < NAMES_MAX_AGE_MS) return names.products;
  const rows = await sanityFetch<{ _id: string; name: string | null; sku: string | null; brand: string | null }[]>({
    query: groq`*[${LISTED}] { _id, name, sku, "brand": brand->name }`,
  });
  const products = rows.map(({ _id, name, brand, sku }) => ({ _id, starts: [name, brand, sku].flatMap((text) => wordStarts(text)), words: tokenize(`${brand ?? ''} ${name ?? ''}`) }));
  names = { readAt: Date.now(), products };
  return products;
}

export async function fetchAutocompleteCandidates(
  terms: SearchTerms
): Promise<AutocompleteProduct[] | null> {
  return sanityFetch<AutocompleteProduct[]>({
    query: groq`*[${SEARCH_MATCH}] {
      _id,
      name,
      sku,
      catalogueLocationKeys,
      price_data,
      "brand": brand->{ _id, name, slug },
      slug,
      image,
      "availableStock": stock - reservedStock
    } | order(_id asc) [0...${MAX_SORT_WINDOW}]`,
    params: terms,
  });
}

export async function fetchMatchedProducts(
  terms: SearchTerms
): Promise<SearchProduct[] | null> {
  return sanityFetch<SearchProduct[]>({
    query: groq`*[${SEARCH_MATCH}] {
      _id,
      name,
      sku,
      price_data,
      stock,
      reservedStock,
      "availableStock": stock - reservedStock,
      "brand": brand->{ _id, name, slug },
      slug,
      image,
      catalogueLocationKeys,
      filterAttributes,
      "brandRef": brand->{ name, "slug": slug.current },
      "price": price_data.unit_amount
    } | order(_id asc) [0...${MAX_SORT_WINDOW}]`,
    params: terms,
  });
}

export async function fetchNarrowedIds(
  terms: SearchTerms,
  narrowing: Narrowing
): Promise<string[] | null> {
  return sanityFetch<string[]>({
    query: groq`*[${SEARCH_MATCH} && (${narrowing.where})]._id`,
    params: { ...terms, ...narrowing.params },
  });
}
