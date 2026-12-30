import type { CatalogPorts } from '@/features/products/core/ports';
import type { ProductDetailData, RelatedProduct } from '@/features/products/core/types/productTypes';
import {
  generateOptimizedTitle,
  generateSEOTitle,
  generateMetaDescription,
} from '@/features/products/core/rules/titleOptimization';
import { productDescription } from '@/features/products/core/rules/productDescription';
import { productPath } from '@/platform/utils/productPath';

interface ProductPagePorts {
  catalog: Pick<CatalogPorts, 'getProductBySlug' | 'getRelatedProducts'>;
}

type ProductPageResult =
  | { product: null }
  | {
      product: ProductDetailData;
      relatedProducts: RelatedProduct[];
    };

export async function getProductPage(ports: ProductPagePorts, slug: string): Promise<ProductPageResult> {
    const product = await ports.catalog.getProductBySlug(slug);

    if (!product) {
      return { product: null };
    }

    // Fetch related products by category
    const relatedProducts = await ports.catalog.getRelatedProducts(
      product._id,
      product.catalogueLocationKeys || [],
      6
    );

    return {
      product,
      relatedProducts,
    };
}

export async function getProductMetadata(
  ports: Pick<ProductPagePorts, 'catalog'>,
  slug: string,
  toImageUrl?: (source: ProductDetailData['image']) => string
) {
    const product = await ports.catalog.getProductBySlug(slug);

    if (!product) {
      return { title: 'Product Not Found' };
    }

    // Generate optimized titles for different contexts
    const optimizedTitle = generateOptimizedTitle({
      productName: product.name,
      brand: product.brand,
      siteName: 'Sang Logium'
    });

    const seoTitle = generateSEOTitle({
      productName: product.name,
      brand: product.brand,
      siteName: 'Sang Logium'
    });

    const metaDescription = generateMetaDescription(
      productDescription(product),
      product.name,
      product.brand
    );

    // Share image: the product image, when the route can turn it into a URL.
    const images = toImageUrl && product.image ? [toImageUrl(product.image)] : undefined;

    return {
      title: optimizedTitle, // Browser-optimized title
      description: metaDescription,
      alternates: {
        canonical: productPath(product.slug.current),
      },
      // Additional SEO metadata
      openGraph: {
        title: seoTitle, // Full SEO title for social sharing
        description: metaDescription,
        type: 'website',
        siteName: 'Sang Logium',
        ...(images && { images }),
      },
      twitter: {
        title: seoTitle, // Full title for Twitter cards
        description: metaDescription,
        card: 'summary_large_image',
        ...(images && { images }),
      },
      // Structured data for search engines
      other: {
        'seo-title': seoTitle, // Custom meta for SEO tracking
      }
    };
}
