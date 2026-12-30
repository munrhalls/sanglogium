# Catalogue & Product Discovery Architecture

## Overview

This document describes how the catalogue system connects to product discovery, from navigation click to rendered product grid.

## Core Concepts

| Term | Definition |
|------|------------|
| **Catalogue** | Hierarchical category structure (Headphones → By Design → Open-Back) |
| **Leaf Node** | Bottom-level category that contains products (e.g., "Open-Back") |
| **Slot ID** | Unique identifier for any catalogue node (e.g., `o7c6baiuobsr7ni2y2vf22sh`) |
| **VFS** | Virtual File System — pre-built catalogue index for O(1) lookups |
| **catalogueLocationKeys** | Array of slot IDs on each product indicating its categories |

## Data Flow: Click to Products

```
User clicks "Open-Back" in navigation
         ↓
Navigate to /products/headphones/open-back
         ↓
Server Component parses URL → extracts slug "open-back"
         ↓
resolveSlugToId("open-back") → "o7c6baiuobsr7ni2y2vf22sh"
         ↓
unrollDescendantKeys(nodeId) → ["o7c6baiuobsr7ni2y2vf22sh"]
         ↓
getNarrowedChunk({ keys: ["o7c6..."], ... }) → GROQ query
         ↓
Sanity returns products with matching catalogueLocationKeys
         ↓
Render ProductGrid with products
```

- A request without a query string, or with only Next's internal `_rsc` parameter, is served by the pre-rendered page `app/(store)/(lists)/products/[...slug]/page.tsx`. `generateStaticParams` builds one path per catalogue node with a slug from `getAllCategoryPaths()` (`features/catalogue/server.ts`); other URLs that resolve today (leaf aliases) are rendered on first request, with the canonical tag of the category's one address. The page revalidates every 300 s (the literal in `export const revalidate = 300` equals `FACET_REVALIDATE_SECONDS` in `features/product-filtering/adapters/sanity/catalogueCache.ts`) and immediately on a publish, through the `catalogue-index` tag that `app/api/revalidate/route.ts` revalidates.
- A request with any other query parameter (filters, sort, page) is rewritten by `middleware.ts` to `app/(store)/(lists)/products-faceted/[...slug]/page.tsx`, which renders per request from the search params. The browser URL does not change.
- A direct request to `/products-faceted/<path>` is redirected (308) to `/products/<path>`, query kept.
- Both routes sit in `app/(store)/(lists)/`. A choice that moves the shopper from one route to the other builds a new page, so the group's `layout.tsx` holds one Suspense above both: the old list stays on screen until the new one is ready. A `loading.tsx` inside the group would undo that, because a new route shows its own at once.
- The static page reads no cookies, headers or session: wishlist hearts are filled in the browser by a client store loaded once from `getWishlistIdsAction`, and the header's signed-in state comes from the sl_auth hint cookie: a blocking script in the layout's head sets html[data-auth] before first paint, both header variants are in the HTML and CSS shows one, and AuthHintSync corrects the hint from the resolved session (features/auth/state/authHint.ts). Middleware (middleware.ts) keeps the hint equal to the session cookie: a page navigation whose session cookie and sl_auth disagree gets one redirect to the same URL that sets or clears the hint, so a visitor who signed in before the hint existed never sees the wrong variant.

## Key Files

### VFS Data Layer
| File | Purpose |
|------|---------|
| `data/catalogue-index.json` | Pre-built index with all slot IDs and tree structure |
| `features/catalogue/core/rules/catalogue.ts` | VFS functions: `resolveSlugToId`, `unrollDescendantKeys` |

### Product Resolution Layer
| File | Purpose |
|------|---------|
| `features/products/adapters/sanity/getProductsByVfsKeys.ts` | Fetch products by slot IDs |
| `app/(store)/(lists)/products/[...slug]/page.tsx` | Category listing page |
| `features/products/ui/listing/ProductGrid.tsx` | Product grid presentation |

### Navigation Layer
| File | Purpose |
|------|---------|
| `features/catalogue/view/CatalogueNavbarView.tsx` | Renders navigation from VFS |
| `features/catalogue/ui/detail/DetailSection.tsx` | Renders category links |

## VFS Functions Reference

### resolveSlugToId(slug: string): string | undefined
Converts URL slug to slot ID.

```typescript
const id = resolveSlugToId("open-back");
// Returns: "o7c6baiuobsr7ni2y2vf22sh"
```

### unrollDescendantKeys(nodeId: string): string[]
Returns all descendant slot IDs including the node itself.

```typescript
const keys = unrollDescendantKeys("ugyeto8653n495dpf89nzoar"); // Headphones root
// Returns: ["ugyeto...", "ekv4t...", "o7c6...", "yq3p...", ...] — 7 total
```

For leaf nodes, returns array with just that ID.

## Product GROQ Query

Fetch products by catalogue slot IDs:

```groq
*[_type == "product" && count(catalogueLocationKeys[@ in $keys]) > 0] {
  _id,
  name,
  brand,
  displayPrice,
  image,
  catalogueLocationKeys
}
```

This query uses array intersection — returns products where at least one `catalogueLocationKeys` entry matches the provided slot IDs.

## URL Structure

| URL Pattern | Example | Resolves To |
|-------------|---------|-------------|
| `/products/[category]/[leaf]` | `/products/headphones/open-back` | Leaf node products |
| `/products/[category]/[group]/[leaf]` | `/products/audio-electronics/digital-sources/standalone-dacs` | Leaf node products, where the group has its own page |
| `/products/[category]` | `/products/headphones` | All products in category (all leaves) |
| `/brand/[slug]` | `/brand/sennheiser` | Brand page (separate system) |

## Current Status

### Implemented ✅
- [x] VFS pre-built index (`catalogue-index.json`)
- [x] VFS lookup functions (`resolveSlugToId`, `unrollDescendantKeys`)
- [x] Navigation rendering from VFS
- [x] `getNarrowedCount()` and `getNarrowedChunk()` functions
- [x] `/products/[...slug]/page.tsx` category pages
- [x] `ProductGrid` component
- [x] Product schema with `catalogueLocationKeys`

### Not Implemented ❌
- [ ] Homepage VFS integration (currently hardcoded)

## Implementation Guide

### Step 1: Create Product Resolution Function

Create `features/products/adapters/sanity/getProductsByVfsKeys.ts`:

```typescript
import { sanityFetch } from "@/platform/sanity/client";
import { cache } from "react";
import groq from "groq";

export const getProductsByVfsKeys = cache(async (keys: string[]) => {
  if (!keys.length) return [];
  
  return sanityFetch({
    query: groq`*[_type == "product" && count(catalogueLocationKeys[@ in $keys]) > 0] {
      _id, name, brand, displayPrice, image,
      "matchedKeys": catalogueLocationKeys[@ in $keys]
    }`,
    params: { keys }
  });
});
```

### Step 2: Create Category Page

Create `app/(store)/(lists)/products/[...slug]/page.tsx`:

```typescript
import { resolveSlugToId, unrollDescendantKeys } from "@/features/catalogue/server";
import { getProductsByVfsKeys } from "@/features/products/server";
import { ProductGrid } from "@/features/products";

export default async function CategoryPage({ 
  params: { slug }
}: { params: { slug: string[] } }) {
  const leafSlug = slug[slug.length - 1];
  const nodeId = resolveSlugToId(leafSlug);
  
  if (!nodeId) return <div>Category not found</div>;
  
  const descendantIds = unrollDescendantKeys(nodeId);
  const leafIds = descendantIds.filter(id => 
    // Check if leaf node in metadata map
    isLeafNode(id)
  );
  
  const products = await getProductsByVfsKeys(leafIds);
  
  return <ProductGrid products={products} />;
}
```

## Architecture Decisions

### Why Pre-built VFS?

Catalogue structure changes infrequently but is queried on every navigation. Pre-building at deploy time eliminates runtime CMS calls for structure.

### Why Array Intersection for Products?

Products can exist in multiple categories (e.g., both "Open-Back" and "Planar Magnetic"). Array intersection (`count(catalogueLocationKeys[@ in $keys]) > 0`) handles this naturally.

### Why Server Components?

Data fetching happens server-side for:
- Cache efficiency (shared across users)
- Bundle size (VFS data not sent to client)
- SEO (products rendered in initial HTML)

## Related Documentation

- [Sanity Schema](../features/products/schema/productType.ts)

---

*Last updated: March 30, 2026*
