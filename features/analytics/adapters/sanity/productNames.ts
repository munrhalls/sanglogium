import "server-only";
import { client } from "@/platform/sanity/client";
import type { ProductNames } from "@/features/analytics/core/ports";
import type { ProductName } from "@/features/analytics/core/types/analyticsTypes";
import groq from "groq";

export const productNames: ProductNames = {
  async bySlug(slugs) {
    const rows = await client.fetch<{ id: string; slug: string; name: string | null }[]>(
      groq`*[_type == "product" && slug.current in $slugs]{ "id": _id, "slug": slug.current, name }`,
      { slugs }
    );
    // A product whose name is null has no name to show: left out.
    return rows.flatMap((row): ProductName[] =>
      typeof row.name === "string" ? [{ id: row.id, slug: row.slug, name: row.name }] : []
    );
  },
};
