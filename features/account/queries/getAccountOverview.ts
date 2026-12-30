import type { OrderHistoryPorts, ProfilePorts } from "@/features/account/core/ports";
import type { AccountPerson } from "@/features/account/core/types/accountTypes";
import { ordersPaidBy } from "./ordersPaidBy";

export interface AccountOverviewParams {
  user: AccountPerson & { createdAt: Date | string };
  showMergeBanner: boolean;
}

function missing(what: string) {
  return (error: unknown) => {
    console.error(`[ACCOUNT] ${what} could not be read.`, error instanceof Error ? error.message : error);
    return null;
  };
}

// marketingEmailsOptIn is null when Sanity did not answer: the page then says so and still opens, because password and sign-out do not need Sanity.
export async function getAccountOverview(
  ports: { profile: ProfilePorts; orderHistory: OrderHistoryPorts },
  { user, showMergeBanner }: AccountOverviewParams,
) {
  const joined = new Date(user.createdAt);
  const [marketingEmailsOptIn, older, paid] = await Promise.all([
    ports.profile
      .getAccountSummary(user.id)
      .then((summary) => summary?.marketingEmailsOptIn === true)
      .catch(missing("email preferences")),
    showMergeBanner
      ? ports.orderHistory
          .countMergedGuestOrders({ userId: user.id, email: user.email, userCreatedAt: joined.toISOString() })
          .catch(missing("older guest orders"))
      : 0,
    showMergeBanner ? ordersPaidBy(ports, user) : [],
  ]);

  return {
    marketingEmailsOptIn,
    mergeCount: (older ?? 0) + paid.filter((order) => order.paidAt < joined.getTime()).length,
  };
}
