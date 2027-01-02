if (process.env.NEXT_PUBLIC_SENTRY_DSN) {
  // Start synchronously so configured builds still capture startup errors.
  const Sentry: typeof import("@sentry/nextjs") = require("@sentry/nextjs");
  Sentry.init({
    dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
    tracesSampleRate: 0.1,
  });
}
