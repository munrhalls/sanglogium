"use client";

import { useCallback, useRef, useState } from "react";
import Link from "next/link";
import {
  UserIcon,
  SignInIcon,
  UserPlus,
} from "@phosphor-icons/react";
import { cn } from "@/platform/utils/tailwind";
import { useDismiss } from "@/platform/utils/useDismiss";
import { NavActionItem } from "@/platform/design/ui/NavActionItem";
import { BasketButton } from "@/features/basket";
import { signOut } from "@/features/auth";

interface NavbarActionsProps {
  cartCount?: number; // Kept for compatibility but prioritized store
}

const NavbarActions = ({}: NavbarActionsProps) => {
  return (
    <div className={cn("ml-6 hidden items-center gap-6", "lg:flex")}>
      {/* Cart Action */}
      <BasketButton />

      {/* Account / Auth Group */}
      <AccountMenu />
      <div className="contents" data-auth-only="out">
        <NavActionItem
          icon={<SignInIcon size={24} />}
          label="Sign In"
          href="/sign-in" prefetch={false}
        />
        <NavActionItem
          icon={<UserPlus size={24} />}
          label="Sign Up"
          href="/sign-up" prefetch={false}
        />
      </div>
    </div>
  );
};

// --- Sub-components ---

const DROPDOWN_ITEM = cn(
  "block w-full px-4 py-3 text-left text-sm rounded-none",
  "transition-colors hover:bg-surface-card",
  "text-text-primary"
);

// Hovering with a mouse shows the menu; a click, a tap or the keyboard opens it for everyone else.
const AccountMenu = () => {
  const [isOpen, setIsOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setIsOpen(false), []);
  useDismiss(rootRef, isOpen, close);

  async function handleSignOut() {
    await signOut();
  }

  return (
    <div ref={rootRef} className={cn("group relative")} data-auth-only="in">
      <NavActionItem
        icon={<UserIcon size={24} />}
        label="Account"
        buttonProps={{
          "aria-expanded": isOpen,
          "aria-controls": "account-menu",
          onClick: () => setIsOpen((open) => !open),
        }}
      />

      {/* Dropdown Menu */}
      <div
        id="account-menu"
        className={cn(
          "absolute right-0 top-full w-48 pt-2 transition-all duration-200",
          isOpen
            ? "visible opacity-100"
            : "invisible opacity-0 group-hover:visible group-hover:opacity-100"
        )}
      >
        <div
          className={cn(
            "flex flex-col rounded-none border py-1 shadow-cardDark",
            "border-border-secondary bg-surface-elevated"
          )}
        >
          <Link href="/account" onClick={close} className={DROPDOWN_ITEM}>
            My Account
          </Link>
          <Link href="/account/orders" onClick={close} className={DROPDOWN_ITEM}>
            Orders
          </Link>
          <div className={cn("my-1 h-px w-full bg-border-secondary")} />
          <button type="button" onClick={handleSignOut} className={cn(DROPDOWN_ITEM, "opacity-75")}>
            Sign Out
          </button>
        </div>
      </div>
    </div>
  );
};

export default NavbarActions;
