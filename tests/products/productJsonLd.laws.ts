import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildProductJsonLd,
  buildProductBreadcrumbJsonLd,
  serializeJsonLd,
} from '@/features/products/core/rules/buildProductJsonLd';
import type { ProductDetailData } from '@/features/products/core/types/productTypes';

const SITE = 'https://sanglogium.com';

const base: ProductDetailData = {
  _id: 'p1',
  name: 'HD 600',
  brand: { _id: 'b1', name: 'Sennheiser', slug: 'sennheiser' },
  price_data: { currency: 'usd', unit_amount: 39900 },
  stock: 5,
  reservedStock: 2,
  sku: 'HD600',
  image: { _type: 'image', asset: { _ref: 'image-abc' } },
  slug: { current: 'hd-600' },
  description: [
    {
      _type: 'block',
      children: [{ _type: 'span', text: 'Open reference ' }, { _type: 'span', text: 'headphones.' }],
    },
  ],
  specifications: [
    { title: 'Impedance', value: '300 ohm' },
    { title: 'Weight', value: '260 g' },
  ],
  catalogueLocationKeys: [],
};

test('in-stock product: offer, description, images, specs', () => {
  const jsonLd = buildProductJsonLd(base, SITE, (s) => `https://img/${(s as any).asset._ref}`);
  assert.equal(jsonLd['@type'], 'Product');
  assert.equal(jsonLd.url, `${SITE}/product/hd-600`);
  const offer = jsonLd.offers as Record<string, unknown>;
  assert.equal(offer.price, '399.00');
  assert.equal(offer.priceCurrency, 'USD');
  assert.equal(offer.availability, 'https://schema.org/InStock');
  assert.equal(offer.itemCondition, 'https://schema.org/NewCondition');
  assert.equal(jsonLd.description, 'Open reference headphones.');
  assert.deepEqual(jsonLd.image, ['https://img/image-abc']);
  assert.equal((jsonLd.additionalProperty as unknown[]).length, 2);
  assert.deepEqual(jsonLd.brand, { '@type': 'Brand', name: 'Sennheiser' });
});

test('out-of-stock when stock - reservedStock <= 0', () => {
  const jsonLd = buildProductJsonLd({ ...base, stock: 2, reservedStock: 2 }, SITE);
  const offer = jsonLd.offers as Record<string, unknown>;
  assert.equal(offer.availability, 'https://schema.org/OutOfStock');
});

test('no image: image key omitted', () => {
  const jsonLd = buildProductJsonLd({ ...base, image: null, gallery: undefined }, SITE, (s) =>
    String(s)
  );
  assert.ok(!('image' in jsonLd));
});

test('no description: description key omitted', () => {
  const jsonLd = buildProductJsonLd({ ...base, description: undefined }, SITE);
  assert.ok(!('description' in jsonLd));
});

test('serializeJsonLd escapes <', () => {
  assert.equal(serializeJsonLd({ a: '<script>' }), '{"a":"\\u003cscript>"}' as string);
});

test('breadcrumb: Home > Products > name', () => {
  const jsonLd = buildProductBreadcrumbJsonLd(base, SITE);
  const items = jsonLd.itemListElement as { name: string }[];
  assert.deepEqual(items.map((i) => i.name), ['Home', 'Products', 'HD 600']);
});
