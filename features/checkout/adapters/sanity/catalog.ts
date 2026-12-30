import "server-only";
import { backendClient } from "@/platform/sanity/backendClient";
import groq from "groq";
import type { Catalog } from "@/features/checkout/core/ports";

type Row = { _id: string; name: string | null; price_data: { unit_amount: number | null } | null };

export const catalog: Catalog = {
  async prices(ids) {
    const rows = await backendClient.fetch<Row[]>(
      groq`*[_type == "product" && _id in $ids]{ _id, name, price_data { unit_amount } }`,
      { ids }
    );
    return rows.map((row) => {
      const amount = row.price_data?.unit_amount;
      return {
        id: row._id,
        title: row.name ?? row._id,
        unitGrosz: typeof amount === "number" && Number.isInteger(amount) && amount > 0 ? amount : null,
      };
    });
  },
};
