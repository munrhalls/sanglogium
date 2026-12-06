import type { ProductDetailData } from '@/features/products/core/types/productTypes';

type JsonObject = Record<string, unknown>;

const MAX_DESCRIPTION_CHARS = 500;
const MAX_ADDITIONAL_PROPERTIES = 15;

// description is Portable Text (array of blocks); also tolerate a plain string.
function portableTextToPlain(description: unknown): string {
  if (typeof description === 'string') return description.trim();
  if (!Array.isArray(description)) return '';
  const text = description
    .map((block) =>
      Array.isArray(block?.children)
        ? block.children.map((child: { text?: string }) => child?.text ?? '').join('')
        : ''
    )
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
  return text;
}

export function serializeJsonLd(data: JsonObject): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}

export function buildProductJsonLd(
  product: ProductDetailData,
  siteUrl: string,
  toImageUrl?: (source: ProductDetailData['image']) => string
): JsonObject {
  const productUrl = `${siteUrl}/product/${product.slug.current}`;
  const availableStock = product.stock - product.reservedStock;

  const jsonLd: JsonObject = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    sku: product.sku,
    url: productUrl,
    offers: {
      '@type': 'Offer',
      url: productUrl,
      price: (product.price_data.unit_amount / 100).toFixed(2),
      priceCurrency: product.price_data.currency.toUpperCase(),
      availability:
        availableStock > 0
          ? 'https://schema.org/InStock'
          : 'https://schema.org/OutOfStock',
      itemCondition: 'https://schema.org/NewCondition',
    },
  };

  if (product.brand?.name) {
    jsonLd.brand = { '@type': 'Brand', name: product.brand.name };
  }

  const description = portableTextToPlain(product.description);
  if (description) {
    jsonLd.description =
      description.length <= MAX_DESCRIPTION_CHARS
        ? description
        : description.slice(0, MAX_DESCRIPTION_CHARS);
  }

  const images = [product.image, ...(product.gallery ?? [])].filter(Boolean);
  if (toImageUrl && images.length > 0) {
    jsonLd.image = images.map((source) => toImageUrl(source));
  }

  const specs = (product.specifications ?? []).slice(0, MAX_ADDITIONAL_PROPERTIES);
  if (specs.length > 0) {
    jsonLd.additionalProperty = specs.map((spec) => ({
      '@type': 'PropertyValue',
      name: spec.title,
      value: spec.value,
    }));
  }

  return jsonLd;
}

export function buildProductBreadcrumbJsonLd(product: ProductDetailData, siteUrl: string): JsonObject {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: siteUrl },
      { '@type': 'ListItem', position: 2, name: 'Products', item: `${siteUrl}/products` },
      { '@type': 'ListItem', position: 3, name: product.name },
    ],
  };
}
