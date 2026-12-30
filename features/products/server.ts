import 'server-only';
// Server-only entry: wired catalog ports. Never import from client components or Node .mjs scripts.
import { getNarrowedCount, getNarrowedChunk } from './adapters/sanity/getProductsByVfsKeys';
import { getProductBySlug } from './adapters/sanity/getProductBySlug';
import { getRelatedProducts } from './adapters/sanity/getRelatedProducts';
import { getSitemapSlugs } from './adapters/sanity/getSitemapSlugs';
import { getListingPage as getListingPageQuery, getListingMetadata as getListingMetadataQuery } from './queries/getListingPage';
import { getProductPage as getProductPageQuery, getProductMetadata as getProductMetadataQuery } from './queries/getProductPage';
import { getSitemapEntries as getSitemapEntriesQuery } from './queries/getSitemapEntries';
import { resolveSlugToId, unrollDescendantKeys, getAllLeafKeys, getAllCategoryPaths, getCategoryPath, getCategoryMetadata, getBreadcrumbLabels } from '@/features/catalogue/server';
import { getFilterPanel } from '@/features/product-filtering/server';
import type { CatalogPorts } from './core/ports';
import type { ListingPorts } from './queries/getListingPage';

const catalog: CatalogPorts = {
  getNarrowedCount,
  getNarrowedChunk,
  getCategoryMetadata,
  getProductBySlug,
  getRelatedProducts,
  getSitemapSlugs,
};

const listingPorts: ListingPorts = {
  catalogue: { resolveSlugToId, getCategoryPath, unrollDescendantKeys, getAllLeafKeys, getBreadcrumbLabels },
  filtering: { getFilterPanel },
  catalog,
};

export const getListingPage = (input: Parameters<typeof getListingPageQuery>[1]) => getListingPageQuery(listingPorts, input);
export const getListingMetadata = (input: Parameters<typeof getListingMetadataQuery>[1]) => getListingMetadataQuery(listingPorts, input);
export const getProductPage = (slug: string) => getProductPageQuery({ catalog }, slug);
export const getProductMetadata = (slug: string, toImageUrl?: Parameters<typeof getProductMetadataQuery>[2]) =>
  getProductMetadataQuery({ catalog }, slug, toImageUrl);
export const getSitemapEntries = () => getSitemapEntriesQuery({ catalog, catalogue: { getAllCategoryPaths } });

export { default as ListingView } from './view/ListingView';
export { default as ProductView } from './view/ProductView';
export { buildProductJsonLd, buildProductBreadcrumbJsonLd, serializeJsonLd } from './core/rules/buildProductJsonLd';
// Products owns every write to a product; the checkout writes its stock counts through these.
export { setStockCounts, readStockRevisions } from './adapters/sanity/setStockCounts';
export { readStockCounts } from './adapters/sanity/readStockCounts';
