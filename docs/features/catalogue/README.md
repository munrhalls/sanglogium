# Catalogue
Category tree stored as `catalogueItem` documents in Sanity, built into `data/catalogue-index.json` by `npm run build` and read from that file for navigation, category paths and slug lookups.

## Architecture
```mermaid
flowchart LR
  A[Sanity items] --> B[Build script]
  B --> C[Index JSON]
  C --> D[Index adapter]
  D --> E[Navigation]
  D --> F[Category pages]
  D --> G[Other slices]
```

## How it works
- `features/catalogue/schema/catalogueItemType.ts` defines `catalogueItem` with `title`, `type` (`link` or `header`), `slug`, `icon`, `sortOrder` and a `parent` reference; `studio/schema.ts` registers it.
- `package.json` runs `scripts/build-catalogue-index.mjs` before `next build`; it rebuilds the tree from `parent` references (ordered by `sortOrder`), writes `data/catalogue-index.json` and exits 1 if there are no items or a child id is missing. Product `catalogueLocationKeys` that point at missing slots are only logged.
- `features/catalogue/adapters/catalogue-index/catalogueIndex.ts` imports the JSON and checks its shape with `validateCatalogueIndex` (`core/rules/catalogue.ts`); an invalid file gives an empty tree. `features/catalogue/server.ts` exposes `resolveSlugToId`, `unrollDescendantKeys`, `getAllLeafKeys`, `getAllCategoryPaths`, `getCategoryPath`, `getCatalogueForNavigation`, `getCategoryLookup`, `getCategoryMetadata` and `getBreadcrumbLabels`.
- `app/(store)/layout.tsx` passes `getCatalogueForNavigation()` to `features/shell/view/StoreShellView.tsx`, which renders `features/catalogue/view/CatalogueNavbarView.tsx` and, through `features/shell/ui/DrawersManager.tsx`, `CatalogueCarousel`.
- Every category has one address, from `categoryPaths` in `core/rules/catalogue.ts`: its slug after the slugs above it, for example `/products/audio-electronics/digital-sources/standalone-dacs`. The menu, the sitemap, the static pages, the breadcrumbs and the canonical tag use it. A category also opens under any other path that ends in its slug, and shows the breadcrumbs, filters and canonical tag of its one address.
- The phone menu (`features/shell/state/useDrawer.ts`) keeps the search sheet's history rule: opening pushes `?drawer=catalogue`, closing pops it, and a link inside replaces it, so Back never reopens the menu.
- The store scrolls inside `<main>`, not in the window, so `features/shell/ui/ScrollMemory.tsx` returns Back and Forward to the spot where a page was left.
- `app/(store)/products/[...slug]/page.tsx` takes its static params from `getAllCategoryPaths()`. `core/rules/seo.ts` treats a `page` other than 1 as faceted (`isFacetedQuery`) and returns `/products/<slug>` from `canonicalCategoryPath`; `features/products/queries/getListingPage.ts` and `features/product-search/core/rules/searchMetadata.ts` import them.
- `features/products/server.ts`, `features/product-search/server.ts` and `features/homepage/server.ts` import slug and category lookups from `features/catalogue/server`.
