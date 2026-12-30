"use client";

import { useEffect } from 'react';
import { ErrorPanel } from '@/platform/design/ui/ErrorPanel';

interface ErrorProps {
  error: Error & { digest?: string };
}

export default function CategoryError({ error }: ErrorProps) {
  useEffect(() => {
    // Log to error reporting service
    console.error('Category page error:', error);
  }, [error]);

  return <ErrorPanel message="These products could not load." />;
}
