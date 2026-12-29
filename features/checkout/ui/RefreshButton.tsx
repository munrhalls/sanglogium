'use client'
import { useTransition } from 'react'
import { useRouter } from 'next/navigation'

export function RefreshButton() {
  const router = useRouter()
  const [isRefreshing, startTransition] = useTransition()

  return (
    <button
      type="button"
      onClick={() => startTransition(() => router.refresh())}
      aria-busy={isRefreshing}
      disabled={isRefreshing}
      className="btn-secondary px-6 py-2.5"
    >
      {isRefreshing ? 'Checking…' : 'Check payment status'}
    </button>
  )
}
