import { getSignInFacts, verifySession } from "@/features/auth/server";
import { getAccountOverview, AccountHomeView } from "@/features/account/server";

export const metadata = { title: "Your Account — Sang Logium" };

interface AccountPageProps {
  searchParams?: Promise<{ merge?: string; emailChanged?: string; error?: string; notice?: string }>;
}

export default async function AccountPage({ searchParams }: AccountPageProps) {
  const { user } = await verifySession();
  const { merge, emailChanged, error, notice } = (await searchParams) ?? {};
  const showMergeBanner = merge === "1";
  // An email-change link comes back here either way; ?error= means it did not work.
  const emailLinkFailed = emailChanged === "true" && Boolean(error);

  const [facts, { marketingEmailsOptIn, mergeCount }] = await Promise.all([
    getSignInFacts(),
    getAccountOverview({ user, showMergeBanner }),
  ]);

  return (
    <AccountHomeView
      name={user.name || ""}
      email={user.email}
      hasPassword={facts?.providers.includes("credential") ?? true}
      notice={emailLinkFailed ? "email-link-expired" : notice}
      mergeCount={mergeCount}
      showMergeBanner={showMergeBanner}
      showEmailChangedBanner={emailChanged === "true" && !emailLinkFailed}
      marketingEmailsOptIn={marketingEmailsOptIn}
      twoFactorEnabled={user.twoFactorEnabled as boolean | undefined}
    />
  );
}
