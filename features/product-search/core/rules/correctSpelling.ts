import type { NamedProduct } from '@/features/product-search/core/types/searchTypes';
import { tokenize } from './searchText';

/** How many typing slips apart two words are: a letter missing, extra, wrong, or two neighbours swapped. */
function slips(a: string, b: string): number {
  const rows = [Array.from({ length: b.length + 1 }, (_, j) => j)];
  for (let i = 1; i <= a.length; i += 1) {
    const row = [i];
    for (let j = 1; j <= b.length; j += 1) {
      row[j] = Math.min(rows[i - 1][j] + 1, row[j - 1] + 1, rows[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], rows[i - 2][j - 2] + 1);
    }
    rows.push(row);
  }
  return rows[a.length][b.length];
}

/**
 * The words a shopper probably meant, or null. For a search that matched nothing: each word no product name or brand
 * starts with becomes the closest word one does hold, one slip away (two from eight letters on), with the same first
 * letter. Words with a digit are left alone: "hd810" is not a slip for "hd820", it is another product.
 */
export function correctSpelling(typed: string, products: NamedProduct[]): string | null {
  const uses = new Map<string, number>();
  for (const word of products.flatMap((product) => product.words)) {
    if (!/\d/.test(word)) uses.set(word, (uses.get(word) ?? 0) + 1);
  }
  const known = [...uses.keys()];
  let changed = false;
  const words = tokenize(typed).map((word) => {
    if (word.length < 4 || /\d/.test(word) || known.some((k) => k.startsWith(word))) return word;
    const allowed = word.length < 8 ? 1 : 2;
    const [best] = known
      .filter((k) => k[0] === word[0] && Math.abs(k.length - word.length) <= allowed)
      .map((k) => ({ k, apart: slips(word, k) }))
      .filter(({ apart }) => apart <= allowed)
      .sort((a, b) => a.apart - b.apart || uses.get(b.k)! - uses.get(a.k)! || a.k.localeCompare(b.k));
    if (!best) return word;
    changed = true;
    return best.k;
  });
  return changed ? words.join(' ') : null;
}
