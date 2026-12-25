import type {
  AccountSummary,
  MergedGuestOrderCountParams,
  OrderDetail,
  UserAddressesProfile,
  UserOrderSummary,
} from "./types/accountTypes";

export type ProfilePorts = {
  getAccountSummary: (authId: string) => Promise<AccountSummary | null>;
  getFullUserProfile: (authId: string) => Promise<Record<string, unknown> | null>;
};

export type AddressBookPorts = {
  getUserAddresses: (authId: string) => Promise<UserAddressesProfile | null>;
};

export type SignInPorts = {
  getSession: () => Promise<{ userId: string; user: { name: string; email: string } } | null>;
};

export type OrderHistoryPorts = {
  getUserOrders: (userId: string) => Promise<UserOrderSummary[]>;
  getUserOrderByNumber: (
    orderNumber: string,
    userId: string,
  ) => Promise<OrderDetail | null>;
  getAllUserOrdersFull: (userId: string) => Promise<Record<string, unknown>[]>;
  countMergedGuestOrders: (
    params: MergedGuestOrderCountParams,
  ) => Promise<number>;
};

