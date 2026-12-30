import type { ProductDetailData } from '@/features/products/core/types/productTypes';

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

const clean = (value: string): string => value.replace(/\s+/g, ' ').trim();

/**
 * Own description when it is substantial; otherwise the overview copy that
 * reads most like a description; otherwise the own description as is.
 */
export function productDescription(product: Pick<ProductDetailData, 'description' | 'overviewFields'>): string {
  const own = portableTextToPlain(product.description);
  if (own.length > 50) return own;

  const fields = product.overviewFields ?? [];
  const described = fields.find((field) => /description/i.test(field.title));
  const candidate = described
    ? clean(described.value ?? '')
    : fields.map((field) => clean(field.value ?? '')).reduce((a, b) => (b.length > a.length ? b : a), '');

  return candidate.length >= 80 ? candidate : own;
}
