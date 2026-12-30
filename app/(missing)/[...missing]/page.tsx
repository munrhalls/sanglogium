import { notFound } from "next/navigation";

// Every address no other route answers. Not inside (store): its loading screen would turn the 404 into a 200.
// Rendered per request, so made-up addresses never fill the page cache.
export const dynamic = "force-dynamic";

export default function MissingPage() {
  notFound();
}
