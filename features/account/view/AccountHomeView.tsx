import Link from "next/link";
import AccountActions from "@/features/account/ui/AccountActions";
import { ACCOUNT_NOTICES } from "@/features/account/core/definitions/accountNotices";
import { FormMessage } from "@/platform/design/ui/FormMessage";

interface AccountHomeViewProps {
  name: string;
  email: string;
  hasPassword: boolean;
  notice: string | undefined;
  mergeCount: number;
  showMergeBanner: boolean;
  showEmailChangedBanner: boolean;
  marketingEmailsOptIn: boolean | null;
  twoFactorEnabled: boolean | undefined;
}

export default function AccountHomeView({
  name,
  email,
  hasPassword,
  notice,
  mergeCount,
  showMergeBanner,
  showEmailChangedBanner,
  marketingEmailsOptIn,
  twoFactorEnabled,
}: AccountHomeViewProps) {
  return (
    <div className="p-6">
      <h1 className="type-section-hed mb-4">My Account</h1>
      <p className="mb-4">Welcome, {name || email}!</p>

      {notice && ACCOUNT_NOTICES[notice] && <FormMessage kind="error">{ACCOUNT_NOTICES[notice]}</FormMessage>}

      {showMergeBanner && mergeCount > 0 && (
        <FormMessage kind="success">
          We found {mergeCount} earlier order{mergeCount === 1 ? "" : "s"} placed with this email. You can see {mergeCount === 1 ? "it" : "them"} under My Orders.
        </FormMessage>
      )}

      <nav className="space-y-2">
        <Link href="/account/orders" className="block text-text-accent underline hover:text-text-primary">
          My Orders
        </Link>
        <Link href="/account/addresses" className="block text-text-accent underline hover:text-text-primary">
          My Addresses
        </Link>
        <Link href="/account/wishlist" className="block text-text-accent underline hover:text-text-primary">
          My Wishlist
        </Link>
      </nav>
      <AccountActions
        name={name}
        email={email}
        hasPassword={hasPassword}
        clearAddress={showMergeBanner || showEmailChangedBanner || Boolean(notice)}
        showEmailChangedBanner={showEmailChangedBanner}
        marketingEmailsOptIn={marketingEmailsOptIn}
        twoFactorEnabled={twoFactorEnabled}
      />
    </div>
  );
}
