"use client";

import { useState, useTransition } from "react";
import { usePathname } from "next/navigation";
import { Heart } from "@phosphor-icons/react/dist/ssr";
import { useIsSignedIn } from "@/features/auth";
import { addToWishlistAction } from "@/features/wishlist/actions/addToWishlistAction";
import { removeFromWishlistAction } from "@/features/wishlist/actions/removeFromWishlistAction";

interface WishlistButtonProps {
  productId: string;
  initiallyInWishlist?: boolean;
  className?: string;
  onChange?: (next: boolean) => void;
  /**
   * "default" = the PDP appearance (filled chip, border). "quiet" = a chrome-less
   * corner mark for listing cards: plain heart, no fill/border, but a >= 44px
   * hit area (min-h-11 min-w-11) so the small visual mark stays easily tappable.
   */
  variant?: "default" | "quiet";
}

const VARIANT_CLASSES: Record<NonNullable<WishlistButtonProps["variant"]>, string> = {
  default: `
    flex h-10 w-10 items-center justify-center rounded-full
    border border-border-primary bg-surface-elevated
    text-brand-400 transition-colors hover:bg-surface-subtle
    disabled:opacity-50 disabled:cursor-not-allowed
  `,
  quiet: `
    flex min-h-11 min-w-11 items-center justify-center
    text-brand-400 transition-colors hover:text-brand-300
    disabled:opacity-50 disabled:cursor-not-allowed
  `,
};

export function WishlistButton({
  productId,
  initiallyInWishlist = false,
  className = "",
  onChange,
  variant = "default",
}: WishlistButtonProps) {
  const isSignedIn = useIsSignedIn();
  const [inWishlist, setInWishlist] = useState(initiallyInWishlist);
  const [isPending, startTransition] = useTransition();
  const pathname = usePathname();

  async function handleClick(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();

    if (!isSignedIn) {
      // With the search part: search words and chosen filters live there.
      window.location.href = `/sign-in?returnTo=${encodeURIComponent(pathname + window.location.search)}`;
      return;
    }

    const next = !inWishlist;

    startTransition(async () => {
      const result = next ? await addToWishlistAction(productId) : await removeFromWishlistAction(productId);
      if (result && "success" in result && result.success) {
        setInWishlist(next);
        onChange?.(next);
      }
    });
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={isPending}
      aria-label={inWishlist ? "Remove from wishlist" : "Add to wishlist"}
      title={inWishlist ? "Remove from wishlist" : "Add to wishlist"}
      className={`
        ${VARIANT_CLASSES[variant]}
        ${className}
      `}
    >
      <Heart
        weight={inWishlist ? "fill" : "regular"}
        className={`${variant === "quiet" ? "h-4 w-4" : "h-5 w-5"} ${inWishlist ? "text-error-500" : "text-brand-400"}`}
      />
    </button>
  );
}
