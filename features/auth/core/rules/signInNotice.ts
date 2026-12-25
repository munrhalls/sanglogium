export type SignInNotice = { kind: "error" | "success" | "info"; text: string };

// What the sign-in page says above the form, read from the address it was opened with.
// Better Auth adds ?error=... when a verification link or a Google sign-in failed.
export function signInNotice(query: { get(name: string): string | null }): SignInNotice | null {
  if (query.get("verified") === "true") {
    return query.get("error")
      ? { kind: "error", text: "This verification link has expired or is not valid. Sign in with your email and password, and we will offer you a new link." }
      : { kind: "success", text: "Email verified successfully. Please sign in to continue." };
  }
  switch (query.get("notice") ?? (query.get("error") && "google")) {
    case "recent":
      return { kind: "info", text: "Please sign in again to make this change. It protects your account when a device is left open." };
    case "open-again":
      return { kind: "info", text: "Please sign in here first, then open the link from your email again in this browser." };
    case "deleted":
      return { kind: "success", text: "Your account has been deleted." };
    case "google":
      return { kind: "error", text: "Google sign-in was not finished. Try again, or use your email and password." };
    default:
      return null;
  }
}
