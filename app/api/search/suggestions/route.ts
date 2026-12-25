import { NextRequest, NextResponse } from 'next/server';
import { getSuggestions } from '@/features/product-search/server';

const STATUS = { failed: 503, limited: 429, 'too-short': 200 } as const;

/** The popup's products for the words in `q`. 429: this visitor searched too often in the last minute. 503: the catalogue could not be read. */
export async function GET(request: NextRequest) {
  const { products, problem } = await getSuggestions(request.nextUrl.searchParams.get('q') ?? '');
  return NextResponse.json({ products }, { status: problem ? STATUS[problem] : 200 });
}
