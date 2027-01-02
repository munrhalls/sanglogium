// READ-ONLY client for public/frontend access
// No token required - uses CDN for performance
// Used for: product catalog, homepage components, public queries
import { createClient } from "@sanity/client";
import { apiVersion, dataset, projectId } from "./env";

export const client = createClient({
  projectId,
  dataset,
  apiVersion,
  useCdn: true,
  perspective: "published",
});

export async function sanityFetch<QueryResponse>({
  query,
  params = {},
  next,
}: {
  query: string;
  params?: any;
  /** Next.js Data Cache options. Omitted = the fetch is not cached. */
  next?: { revalidate?: number | false; tags?: string[] };
}): Promise<QueryResponse> {
  return next
    ? client.fetch<QueryResponse>(query, params, { next })
    : client.fetch<QueryResponse>(query, params);
}
