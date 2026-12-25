# Sang Logium

Production e-commerce platform for high-end audio gear, built and maintained
solo over 18+ months.

🔗 Live: https://www.sanglogium.com

## Features

- Custom checkout flow with Stripe Payment Intents
- Custom authentication system (Better Auth)
- Catalogue of 600+ products with admin and marketing management panels
- Owner's panel behind two-factor sign-in: orders to send with tracking emails, stock counts, payments that lost their
  order, sales and visitors ([pictures and rules](docs/features/admin/README.md))
- AI-assisted development workflow: PR checkboxes → architect → runner → parallel
  Devin executors, each ending in a human-verify checkbox on the PR

## Tech Stack

**Framework & Language:** Next.js 15 (App Router) · React 19 · TypeScript

**CMS & Data:** Sanity v3 · Turso (libsql — auth database)

**Payments:** Stripe (Payment Intents, Embedded Elements)

**Auth & Session:** Better Auth (Kysely adapter) · iron-session (encrypted checkout cookies)

**Email:** Resend (newsletter & auth emails)

**Shipping:** AlleKurier (rate quoting)

**State & Forms:** Zustand · Zod

**Infrastructure:** Sentry (error monitoring & tracing)

**Address Validation:** GUS Teryt

**Styling:** Tailwind CSS

