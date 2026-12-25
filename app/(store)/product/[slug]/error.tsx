"use client";

import { useEffect } from 'react';
import { ErrorPanel } from '@/platform/design/ui/ErrorPanel';

interface ErrorProps {
  error: Error & { digest?: string };
}

export default function ProductError({ error }: ErrorProps) {
  useEffect(() => {
    console.error('Product page error:', error);
  }, [error]);

  return <ErrorPanel message="This product could not load." />;
}
