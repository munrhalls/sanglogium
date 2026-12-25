import "server-only";
import { backendClient } from "@/platform/sanity/backendClient";

export async function getAllUserOrdersFull(userId: string): Promise<Record<string, unknown>[]> {
  return backendClient.fetch<Record<string, unknown>[]>(
    // The shop's internal notes and tags about an order stay in the shop.
    `*[_type == "order" && userId == $userId]{..., "metadata": metadata{source, ip, userAgent, discountCodes, customerNotes, giftMessage}}`,
    { userId }
  );
}
