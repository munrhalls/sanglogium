import "server-only";
import { resend } from "./client";

const resendFromEmail = process.env.RESEND_FROM_EMAIL || "onboarding@resend.dev";

function logDevEmail(type: string, to: string, url: string) {
  console.log(`\n[DEV EMAIL] ${type}`);
  console.log(`  To: ${to}`);
  console.log(`  URL: ${url}`);
  console.log(`  (Set RESEND_API_KEY env var to send real emails)\n`);
}

export async function sendEmail(data: {
  type: string;
  to: string;
  devLabel: string;
  subject: string;
  html: string;
}): Promise<void> {
  if (!resend) {
    // The printed link is a working key to the account, so it is printed on a developer's machine only.
    if (process.env.NODE_ENV === "production") throw new Error(`[EMAIL] ${data.type} not sent: RESEND_API_KEY is not set`);
    logDevEmail(data.type, data.to, data.devLabel);
    return;
  }

  // Resend reports a refusal in its answer; it does not throw.
  const { error } = await resend.emails.send({
    from: resendFromEmail,
    to: data.to,
    subject: data.subject,
    html: data.html,
  });
  if (error) throw new Error(`[EMAIL] ${data.type} not sent: ${error.name}`);
}
