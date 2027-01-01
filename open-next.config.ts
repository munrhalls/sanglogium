import { defineCloudflareConfig } from "@opennextjs/cloudflare";
import { withRegionalCache } from "@opennextjs/cloudflare/overrides/incremental-cache/regional-cache";
import assets from "@opennextjs/cloudflare/overrides/incremental-cache/static-assets-incremental-cache";

type IncrementalCache = Parameters<typeof withRegionalCache>[0];

// Product pages are rendered on demand. A regional miss renders a fresh page
// because there is no persistent copy or background revalidation queue.
const products = withRegionalCache({
  name: "product-pages",
  async get() { return null; },
  async set() {},
  async delete() {},
}, { mode: "long-lived", defaultLongLivedTtlSec: 300, shouldLazilyUpdateOnCacheHit: false });

function cacheFor(key: string, type = "cache"): IncrementalCache {
  return type === "cache" && /^\/?product\//.test(key) ? products : assets;
}

// Keep the static asset name so OpenNext still packages prerendered pages.
const incrementalCache: IncrementalCache = {
  name: assets.name,
  get: (key, type) => cacheFor(key, type).get(key, type),
  set: (key, value, type) => cacheFor(key, type).set(key, value, type),
  delete: (key) => cacheFor(key).delete(key),
};

export default defineCloudflareConfig({ incrementalCache });
