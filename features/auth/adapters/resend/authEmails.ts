import "server-only";
import { sendEmail } from "@/platform/email/send";
import type { AccountChange } from "@/features/auth/core/types/authTypes";

// Two rules for every email here:
// - It never repeats the name typed at sign-up: anyone can type any name next to anyone's email.
// - Its links start from the address Better Auth gives (url), so one setting decides them all.

interface Mail {
  user: { email: string };
  url: string;
}

function link(address: URL): string {
  const href = address.href.replace(/&/g, "&amp;");
  return `<p><a href="${href}">${href}</a></p>`;
}

export async function sendVerificationEmail({ user, url }: Mail): Promise<void> {
  // The page /verify-email passes the token and the return address on to Better Auth.
  const page = new URL("/verify-email", url);
  page.search = new URL(url).search;

  await sendEmail({
    type: "Email Verification",
    to: user.email,
    devLabel: page.href,
    subject: "Verify your email — Sang Logium",
    html: `
      <p>Hello,</p>
      <p>Click the link below to verify your email address:</p>
      ${link(page)}
      <p>This link expires in 1 hour.</p>
      <p>If you did not ask for this, you can safely ignore it.</p>
    `,
  });
}

export async function sendResetPasswordEmail({ user, url, token }: Mail & { token: string }): Promise<void> {
  const page = new URL("/reset-password", url);
  page.searchParams.set("token", token);

  await sendEmail({
    type: "Password Reset",
    to: user.email,
    devLabel: page.href,
    subject: "Reset your password — Sang Logium",
    html: `
      <p>Hello,</p>
      <p>Click the link below to reset your password:</p>
      ${link(page)}
      <p>This link expires in 1 hour.</p>
      <p>If you did not request this, you can safely ignore it.</p>
    `,
  });
}

export async function sendDeleteAccountVerification({ user, url }: Mail): Promise<void> {
  await sendEmail({
    type: "Delete Account Verification",
    to: user.email,
    devLabel: url,
    subject: "Confirm account deletion — Sang Logium",
    html: `
      <p>Hello,</p>
      <p>You requested to delete your Sang Logium account. This action cannot be undone.</p>
      <p>Click the link below, in the browser you are signed in with, to confirm and complete the deletion:</p>
      ${link(new URL(url))}
      <p>This link expires in 1 hour.</p>
      <p>If you did not request this, you can safely ignore it.</p>
    `,
  });
}

export async function sendAccountExists({ user, url }: Mail): Promise<void> {
  const signIn = new URL("/sign-in", url);

  await sendEmail({
    type: "Account Exists",
    to: user.email,
    devLabel: signIn.href,
    subject: "You already have an account — Sang Logium",
    html: `
      <p>Hello,</p>
      <p>Someone, probably you, tried to create an account with this email. You already have an account, so nothing was changed.</p>
      <p>Sign in here:</p>
      ${link(signIn)}
      <p>Forgot your password? Set a new one here:</p>
      ${link(new URL("/forgot-password", url))}
      <p>If this was not you, you can safely ignore it.</p>
    `,
  });
}

const CHANGED: Record<AccountChange, string> = {
  password: "The password of your Sang Logium account was changed.",
  email:
    "Someone asked to move your Sang Logium account to another email address. It moves when the link sent to that address is opened.",
  "two-factor": "Two-factor sign-in was turned off for your Sang Logium account.",
};

export async function sendSecurityNotice({ user, url, change }: Mail & { change: AccountChange }): Promise<void> {
  const reset = new URL("/forgot-password", url);

  await sendEmail({
    type: "Security Notice",
    to: user.email,
    devLabel: reset.href,
    subject: "Your account was changed — Sang Logium",
    html: `
      <p>Hello,</p>
      <p>${CHANGED[change]}</p>
      <p>If this was you, there is nothing to do.</p>
      <p>If it was not, set a new password now. That also signs out every device:</p>
      ${link(reset)}
    `,
  });
}
