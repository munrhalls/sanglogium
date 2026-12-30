import "server-only";

// Google refuses a return address that is not listed in its console, and only Google knows the list. So the button
// waits for a yes of its own: set GOOGLE_SIGN_IN=on once https://<site>/api/auth/callback/google is listed there.
export function isGoogleAuthEnabled() {
  return Boolean(process.env.GOOGLE_SIGN_IN === "on" && process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
}
