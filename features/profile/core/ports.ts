// Who is signed in. The auth slice reads it, and auth imports this slice, so the route hands the reader over.
export type GetSession = () => Promise<{ userId: string; user: { name: string; email: string } } | null>;

export type AddressBookPorts = {
  getSavedAddresses: (authId: string) => Promise<unknown[]>;
};
