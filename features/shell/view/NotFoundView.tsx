import Link from "next/link";

// For an address that leads nowhere, shown inside the shop's frame.
export default function NotFoundView() {
  return (
    <div className="mx-auto flex min-h-[50vh] max-w-xl flex-col items-center justify-center gap-4 px-4 py-16 text-center">
      <h1 className="type-section-hed">We can&apos;t find that page</h1>
      <p className="type-body">It may have moved, or the product is no longer sold.</p>
      <div className="flex flex-wrap justify-center gap-3">
        <Link href="/products" className="btn-primary px-6 py-3">
          See all products
        </Link>
        <Link href="/" className="btn-secondary px-6 py-3">
          Go to the homepage
        </Link>
      </div>
    </div>
  );
}
