import type { NamedProduct, SearchTerms } from '@/features/product-search/core/types/searchTypes';

export const MIN_QUERY_LENGTH = 2;
/** Longer than any brand and name together in the catalogue (141 today); the rest of a longer text is ignored. */
export const MAX_QUERY_LENGTH = 200;

export function normalizeText(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

export function tokenize(value: string): string[] {
  return value.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
}

/** The words of a request: its first `q`, without spaces around it and cut to MAX_QUERY_LENGTH. */
export function wordsOf(q: string | string[] | undefined): string {
  return ((Array.isArray(q) ? q[0] : q) ?? '').trim().slice(0, MAX_QUERY_LENGTH);
}

/** Search reads the letters a-z and the numbers 0-9; fewer than two of them is nothing to search for. */
export function isTooShort(words: string): boolean {
  return normalizeText(words).length < MIN_QUERY_LENGTH;
}

export function deriveSpacedQuery(value: string): string {
  // Produce a spacing-normalised variant of the raw query so GROQ match
  // can hit both concatenated models ("hd800s") and dashed variants
  // ("HD-800-S"). "SennheiserHD800S" becomes "Sennheiser HD 800S".
  return value
    .replace(/[^a-zA-Z0-9]+/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/([a-zA-Z]+)(\d+)/g, '$1 $2')
    .replace(/(\d+)\s+([a-zA-Z]+)/g, '$1$2')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Every text a typed word may start, spaces and symbols ignored: "WH-1000XM5" gives "wh1000xm5" and "1000xm5". */
export function wordStarts(text: string | null | undefined): string[] {
  const words = tokenize(text ?? '');
  return words.map((_, i) => words.slice(i).join(''));
}

/** Does every typed word start one of these, alone or run together with the words after it ("ear pads" starts "Earpads")? */
export function isNamed(starts: string[], typed: string[]): boolean {
  // placed[i]: the first i typed words have found their start.
  const placed = [typed.length > 0];
  for (let i = 0; i < typed.length; i += 1) {
    if (!placed[i]) continue;
    let run = '';
    for (let k = i; k < typed.length; k += 1) {
      run += typed[k];
      if (!starts.some((start) => start.startsWith(run))) break;
      placed[k + 1] = true;
    }
  }
  return placed[typed.length] === true;
}

/**
 * What one search asks the catalogue. A symbol at the very end of the words is dropped before "anything after" (*) is
 * added, so "3.9 ft." looks for "3.9 ft*" (the catalogue has no word "ft.").
 */
export function searchTerms(rawQuery: string, products: NamedProduct[]): SearchTerms {
  const words = rawQuery.trim().replace(/[^\p{L}\p{N}]+$/u, '');
  const typed = tokenize(rawQuery);
  return {
    query: `${words}*`,
    spacedQuery: `${deriveSpacedQuery(words)}*`,
    named: products.filter((product) => isNamed(product.starts, typed)).map((product) => product._id),
  };
}
