// How long after signing in a person may change email or password, turn two-factor on or off, or delete the account.
// Only the server decides (session.freshAge in adapters/better-auth/auth.ts): a computer's own clock can be wrong.
export const RECENT_SIGN_IN_SECONDS = 60 * 5;
