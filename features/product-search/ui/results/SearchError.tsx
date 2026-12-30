'use client';

import React from 'react';
import { Warning } from '@phosphor-icons/react';

const COPY = {
  failed: {
    title: 'Search temporarily unavailable',
    text: 'We’re having trouble loading search results. This is usually a temporary issue.',
  },
  limited: {
    title: 'Too many searches',
    text: 'You have searched many times in the last minute. Wait a moment, then try again.',
  },
} as const;

/** No answer to show. It never says "nothing matches", because the shop does not know that. */
export function SearchError({ problem = 'failed' }: { problem?: keyof typeof COPY }) {
  const { title, text } = COPY[problem];
  return (
    <div role="alert" className="flex flex-col items-center justify-center py-16 px-4 text-center">
      <Warning size={48} className="text-accent-500 mb-4" aria-hidden="true" />
      <h2 className="type-h5 text-primary mb-2">{title}</h2>
      <p className="type-body text-secondary max-w-md mb-6">{text}</p>
      {/* A reload, not the error boundary's reset(): reset shows the same failed answer again. */}
      <button
        type="button"
        onClick={() => window.location.reload()}
        className="min-h-11 px-6 py-2.5 bg-brand-400 text-brand-900 rounded-md type-button hover:bg-brand-300 transition-colors"
      >
        Try again
      </button>
    </div>
  );
}
