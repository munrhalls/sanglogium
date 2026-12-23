import type { MetadataRoute } from 'next';
import type { CatalogPorts } from '@/features/products/core/ports';
import { productPath } from '@/platform/utils/productPath';

const SITE_URL = 'https://sanglogium.com';

type ChangeFreq =
  | 'always'
  | 'hourly'
  | 'daily'
  | 'weekly'
  | 'monthly'
  | 'yearly'
  | 'never';

type SitemapEntry = MetadataRoute.Sitemap[number] & {
  changeFrequency?: ChangeFreq;
  priority?: number;
};

export async function getSitemapEntries(ports: {
  catalog: Pick<CatalogPorts, 'getSitemapSlugs'>;
  catalogue: { getAllCategoryPaths: () => string[][] };
}): Promise<MetadataRoute.Sitemap> {
    try {
      const { products } = await ports.catalog.getSitemapSlugs();

      const categoryUrls: SitemapEntry[] = ports.catalogue.getAllCategoryPaths().map((path) => ({
        url: `${SITE_URL}/products/${path.join('/')}`,
        changeFrequency: 'weekly' as ChangeFreq,
        priority: 0.8,
      }));

      const productUrls = (products || []).map((p: any) => ({
        url: `${SITE_URL}${productPath(p.slug)}`,
        lastModified: p._updatedAt ? new Date(p._updatedAt) : undefined,
        changeFrequency: 'weekly',
        priority: 0.8,
      }));

      const staticRoutes: SitemapEntry[] = [
        '', // Homepage
        '/products', // All Products Page
        '/about-us', // About Us
        '/contact', // Contact Us
        '/faq', // FAQ
        '/shipping-policy', // Shipping Policy
        '/returns-policy', // Returns Policy
        '/terms-of-service', // Terms of Service
        '/privacy-policy', // Privacy Policy
      ].map((route) => ({
        url: `${SITE_URL}${route}`,
        changeFrequency:
          route === '' || route === '/products'
            ? ('daily' as ChangeFreq)
            : ('monthly' as ChangeFreq),
        priority:
          route === ''
            ? 1.0
            : route === '/products'
              ? 0.9
              : 0.5,
      }));

      return [
        ...staticRoutes,
        ...categoryUrls,
        ...productUrls,
      ] as MetadataRoute.Sitemap;
    } catch (err) {
      console.error('Sitemap generation failed:', err);
      return [{ url: SITE_URL }];
    }
}
