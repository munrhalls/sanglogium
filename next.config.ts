import type { NextConfig } from "next";

import withBundleAnalyzer from "@next/bundle-analyzer";
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";
import { withSentryConfig } from "@sentry/nextjs/config";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = dirname(fileURLToPath(import.meta.url));

// Mends two React faults in the browser bundle; the reasons are in the loader.
const reactLoader = join(projectRoot, "scripts/react-lost-wakeup-loader.cjs");

const nextConfig: NextConfig = {
  typescript: { ignoreBuildErrors: false },
  eslint: { ignoreDuringBuilds: true },
  transpilePackages: ["@sanity/ui", "@sanity/icons", "next-sanity"],
  trailingSlash: false,
  env: {
      NEXT_PUBLIC_SANITY_DATASET: process.env.NEXT_PUBLIC_SANITY_DATASET || 'production',
      // Inline the missing case too so the client bundler can drop the SDK.
      NEXT_PUBLIC_SENTRY_DSN: process.env.NEXT_PUBLIC_SENTRY_DSN || '',

  },
  // Suppress Next.js image warnings in development
  ...(process.env.NODE_ENV === 'development' && {
    logging: {
      fetches: {
        fullUrl: false,
      },
    },
  }),
  turbopack: {
    root: projectRoot,
    rules: { "react-dom-client.development.js": { loaders: [reactLoader] } },
  },
  webpack: (config) => {
    config.module.rules.push({
      test: /react-dom[\\/]cjs[\\/]react-dom-client\.(production|development)\.js$/,
      include: /next[\\/]dist[\\/]compiled/,
      use: [reactLoader],
    });
    return config;
  },
  experimental: {
    // optimizeCss (critters) post-processes the FULLY rendered HTML document to
    // compute critical CSS, which forces Next to buffer the entire SSR/RSC
    // response before sending any bytes — this collapses any per-row Suspense
    // streaming into one final flush instead of letting rows stream to the
    // client as they resolve.
    // inlineCss is off on purpose. In Next 15.5 it repeats the stylesheet four
    // times in every document and prefetch (97 KB inline plus 3 x 92 KB), and
    // one cacheable CSS file costs less.
    optimizeCss: false,
    // next-sanity: keep its unused client components out of page JavaScript.
    optimizePackageImports: ["@phosphor-icons/react", "next-sanity"],
    // Category pages render per request (they read searchParams), and the default dynamic
    // staleTime is 0 -- so browser Back/Forward never hits the client Router
    // Cache, always re-triggers loading.tsx's short skeleton, and the page's
    // scroll position collapses toward the top before the full-height grid
    // streams back in. 30s lets Back/Forward within a session reuse the
    // already-rendered (correct-height) page instead, at no real freshness
    // cost for product listings.
    staleTimes: { dynamic: 30 },
  },
  images: {
    loader: "custom",
    loaderFile: "./platform/sanity/imageLoader.ts",
    formats: ["image/avif", "image/webp"],
    remotePatterns: [{ protocol: "https", hostname: "cdn.sanity.io" }, { protocol: "https", hostname: "images.unsplash.com" }],
    qualities: [75, 90],
    deviceSizes: [640, 750, 1080, 1200, 1920, 2048],
    imageSizes: [16, 32, 48, 64, 96, 128, 256, 384],
    minimumCacheTTL: 31536000,
  },
  poweredByHeader: false,
  compress: true,
  // Brand-doc cleanup (sang-logium-g8q.3): old /brand/<slug> URLs whose docs were
  // merged away or deleted. The brand route is an unlinked stub with no sitemap
  // entry, so these only catch stale external inbound links.
  redirects: async () => {
    return [
      { source: "/brand/kanto-living", destination: "/brand/kanto", permanent: true },
      { source: "/brand/meze", destination: "/brand/meze-audio", permanent: true },
      { source: "/brand/sony-mobile", destination: "/brand/sony", permanent: true },
      { source: "/brand/the-last-factory", destination: "/", permanent: true },
    ];
  },
  headers: async () => {
    return [
      // 1. GLOBAL: Security & 5-minute CDN Cache
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          // After one visit the browser itself never uses plain http here. This host only, for 180 days.
          { key: "Strict-Transport-Security", value: "max-age=15552000" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-XSS-Protection", value: "1; mode=block" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Cache-Control",
            value:
              "public, max-age=300, s-maxage=300, stale-while-revalidate=600",
          },
        ],
      },
      // 2. ADMIN: owner-only pages are never stored by any cache (Must come AFTER global)
      { source: "/manager/:path*", headers: [{ key: "Cache-Control", value: "private, no-store, max-age=0" }] },
      // 2b. PERSONAL: what depends on who is signed in, or on a private link, is never stored by any cache (Must come AFTER global)
      { source: "/(account|checkout|sign-in|sign-up|forgot-password|reset-password|verify-email)(.*)", headers: [{ key: "Cache-Control", value: "private, no-store, max-age=0" }] },
      { source: "/api/(auth|account)(.*)", headers: [{ key: "Cache-Control", value: "private, no-store, max-age=0" }] },
      // SEARCH PAGE: an outage or "too many searches" must not be shown again once it is over (Must come AFTER global)
      { source: "/search", headers: [{ key: "Cache-Control", value: "private, no-cache" }] },
      // 3. DYNAMIC APIs: No-Store Safety (Must come AFTER global)
      {
        source: "/api/(checkout|order|search|shipping|webhook)(.*)",
        headers: [
          {
            key: "Cache-Control",
            value:
              "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0",
          },
        ],
      },
      // 4. REVALIDATION: Freshness required
      {
        source: "/api/revalidate",
        headers: [
          { key: "Cache-Control", value: "public, max-age=0, s-maxage=0" },
        ],
      },
    ];
  },
};

const bundleAnalyzer = withBundleAnalyzer({
  enabled: process.env.ANALYZE === "true",
});

const config = bundleAnalyzer(nextConfig);

// Gives `next dev` the Cloudflare bindings from wrangler.jsonc; no effect on builds.
initOpenNextCloudflareForDev();

// Sentry's build-time wrapper adds compile work that dev doesn't need.
export default process.env.NODE_ENV === "development" ? config : withSentryConfig(config);
