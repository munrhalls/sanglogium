'use client';

import React from 'react';
import { SearchError } from '@/features/product-search';

export default function SearchErrorBoundary({ error }: { error: Error & { digest?: string } }) {
  React.useEffect(() => {
    // Log to console for observability
    console.error('[SearchErrorBoundary] Caught error:', error);
  }, [error]);

  return (
    <div className="mx-auto max-w-content px-4 md:px-8 pt-6 pb-12">
      <SearchError />
    </div>
  );
}
