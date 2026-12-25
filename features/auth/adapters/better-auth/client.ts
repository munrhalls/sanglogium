import { createAuthClient } from "better-auth/react";
import { twoFactorClient } from "better-auth/client/plugins";

// Every sign-in call goes through here, so a lost connection or a failing server comes back as a message a form can show, never as a crashed page.
async function fetchOrExplain(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  let status = 503;
  let message = "We could not reach the shop. Check your connection and try again.";
  try {
    const response = await fetch(input, init);
    if (response.status < 500) return response;
    status = response.status;
    message = "Something went wrong on our side. Please try again in a moment.";
  } catch (error) {
    if (init?.signal?.aborted) throw error;
  }
  return Response.json({ message }, { status });
}

// No baseURL: the browser talks to the site it is on, whatever address the shop was built with.
export const authClient = createAuthClient({
  fetchOptions: {
    customFetchImpl: fetchOrExplain,
    onError: ({ error }) => {
      // The server alone decides whether a sign-in is recent enough for a risky change, or has ended elsewhere.
      if (error.code === "SESSION_NOT_FRESH" || error.code === "UNAUTHORIZED") window.location.href = "/sign-in?returnTo=%2Faccount&notice=recent";
    },
  },
  plugins: [twoFactorClient()],
});
