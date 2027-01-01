import { notFound } from 'next/navigation';
import { getProductPage, getProductMetadata, ProductView, buildProductJsonLd, buildProductBreadcrumbJsonLd, serializeJsonLd } from '@/features/products/server';
import { WishlistToggle } from '@/features/wishlist';
import { urlFor } from '@/platform/sanity/imageUrl';

interface ProductPageProps {
  params: Promise<{ slug: string }>;
}

// Next reads this as a literal; it must equal FACET_REVALIDATE_SECONDS.
export const revalidate = 300;

// No product is built ahead of time: each one is built on its first visit and then cached for `revalidate` seconds.
// Without this export Next renders the route for every request (no-store).
export function generateStaticParams() {
  return [];
}

export default async function ProductPage({ params }: ProductPageProps) {
  const slug = decodeURIComponent((await params).slug);
  const result = await getProductPage(slug);

  if (!result.product) {
    notFound();
  }

  const siteUrl = 'https://sanglogium.com';
  const jsonLd = serializeJsonLd({
    '@context': 'https://schema.org',
    '@graph': [
      buildProductJsonLd(result.product, siteUrl, (source) => urlFor(source).url()),
      buildProductBreadcrumbJsonLd(result.product, siteUrl),
    ],
  });

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd }} />
      <ProductView
        product={result.product}
        relatedProducts={result.relatedProducts}
        wishlistSlot={<WishlistToggle productId={result.product._id} variant="quiet" />}
      />
    </>
  );
}

export async function generateMetadata({ params }: ProductPageProps) {
  const slug = decodeURIComponent((await params).slug);
  return getProductMetadata(slug, (source) => urlFor(source).width(1200).url());
}
