[Next: Performance](../performance/README.md)
# Design system
Tailwind CSS 3 theme, colour tokens, component classes and shared UI primitives, with custom responsive screens defined in the Tailwind config.

## Architecture
```mermaid
flowchart LR
  A[Tokens] --> C[Tailwind config]
  B[Components plugin] --> C
  C --> D[PostCSS]
  D --> E[Global CSS]
```

## How it works
- `platform/design/styles/tokens.ts` exports the colour objects `brand`, `secondary`, `accent`, `success`, `error`, `warning`, `surface`, `textTokens` and `border`; `tailwind.config.ts` maps them to theme colours (`textTokens` becomes `text`).
- `tailwind.config.ts` loads `tailwindcss-animate`, `@tailwindcss/typography` and two local plugins, scans `app`, `features` and `platform`, and sets `darkMode: ["class"]`; `postcss.config.mjs` runs `tailwindcss` and `autoprefixer`, and `app/globals.css` begins with the three `@tailwind` directives.
- `platform/design/styles/componentsPlugin.ts` defines the component classes `btn-*`, `card-*`, `input-*`, `type-*`, `product-badge` and `section-header-anchor`, and the utilities `text-cap` and `text-ex`.
- Type and shape: Montserrat is loaded with `next/font/google` as `--font-montserrat` in `app/(store)/layout.tsx` and `app/checkout/layout.tsx`; heading sizes in `tailwind.config.ts` use `clamp()`; border radii are 4, 3 and 2 px.
- Responsive screens in `tailwind.config.ts`: `xs` 475px, `3xl` 1920px, `lg-touch` (min-width 1024px and max-height 850px), `lg-desktop` (min-width 1024px and min-height 851px), `pointer-fine` and `pointer-coarse`; `app/globals.css` repeats the two height queries to set `--catalogue-hero-max-w` and `--mobile-menu-display`, and `platform/design/ui/Shelf.tsx` uses `md:`, `lg:` and `lg-touch:` padding.
- `platform/design/ui/` holds `Shelf`, `Price`, `ErrorPanel`, `NavActionItem` and `carousel/` (root, track with touch handling, slide with `IntersectionObserver`, previous, next and dot controls using `@phosphor-icons/react`).
