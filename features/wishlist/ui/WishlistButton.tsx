"use client";

import { useState, useTransition } from "react";
import { unstable_rethrow, usePathname } from "next/navigation";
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
   * corner mark for listing cards: a small heart on a dark disc, so it shows on light
   * and dark pictures alike, in a >= 44px hit area (min-h-11 min-w-11).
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
  const [failed, setFailed] = useState(false);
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
    setFailed(false);

    startTransition(async () => {
      try {
        const result = next ? await addToWishlistAction(productId) : await removeFromWishlistAction(productId);
        if (result && "success" in result && result.success) {
          setInWishlist(next);
          onChange?.(next);
        } else {
          setFailed(true);
        }
      } catch (err) {
        unstable_rethrow(err); // the redirect to sign-in
        setFailed(true);
      }
    });
  }

  return (
    <span className={className}>
      <span className="relative inline-flex">
        <button
          type="button"
          onClick={handleClick}
          disabled={isPending}
          aria-label={inWishlist ? "Remove from wishlist" : "Add to wishlist"}
          title={inWishlist ? "Remove from wishlist" : "Add to wishlist"}
          className={VARIANT_CLASSES[variant]}
        >
          <span className={variant === "quiet" ? "flex h-7 w-7 items-center justify-center rounded-full bg-brand-900/70" : "contents"}>
            <Heart
              weight={inWishlist ? "fill" : "regular"}
              className={`${variant === "quiet" ? "h-4 w-4" : "h-5 w-5"} ${inWishlist ? "text-error-500" : "text-brand-400"}`}
            />
          </span>
        </button>
        {failed && (
          <span
            role="alert"
            className="type-caption absolute right-0 top-full z-20 w-24 text-center rounded border border-error-500/30 bg-brand-900 px-2 py-1 text-error-500"
          >
            Not saved. Try again.
          </span>
        )}
      </span>
    </span>
  );
}
