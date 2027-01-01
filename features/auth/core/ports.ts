import type { AuthUser, AccountChange } from "./types/authTypes";

export type UserProfiles = {
  createUserProfileIfMissing: (user: AuthUser) => Promise<"existing" | "created">;
  syncUserProfile: (user: AuthUser) => Promise<void>;
  deleteUserProfile: (authId: string) => Promise<void>;
  getProfileIdByAuthId: (authId: string) => Promise<{ _id: string } | null>;
};

export type OrderLifecycle = {
  anonymizeUserOrders: (userId: string) => Promise<void>;
  hasOpenOrders: (user: { id: string; email: string }) => Promise<boolean>;
  mergeGuestOrders: (
    userId: string,
    verifiedEmail: string
  ) => Promise<{ linked: number }>;
  moveOrders: (from: string, to: string) => Promise<void>;
};

export type AuthEmails = {
  sendVerificationEmail: (data: { user: AuthUser; url: string }) => Promise<void>;
  sendResetPasswordEmail: (data: { user: AuthUser; url: string; token: string }) => Promise<void>;
  sendDeleteAccountVerification: (data: { user: AuthUser; url: string }) => Promise<void>;
  sendAccountExists: (data: { user: AuthUser; url: string }) => Promise<void>;
  sendSecurityNotice: (data: { user: AuthUser; url: string; change: AccountChange }) => Promise<void>;
};

export type AuthDeps = {
  profiles: UserProfiles;
  orders: OrderLifecycle;
  emails: AuthEmails;
};
