import { defineCloudflareConfig } from "@opennextjs/cloudflare";
import staticAssetsIncrementalCache from "@opennextjs/cloudflare/overrides/incremental-cache/static-assets-incremental-cache";

// Read-only cache of prerendered pages, served from Workers Static Assets: no R2, Durable Objects or queue.
// Per opennext.js.org/cloudflare/caching: "Revalidation is not supported with this cache."
export default defineCloudflareConfig({
  incrementalCache: staticAssetsIncrementalCache,
});
