[Next: Cart](../basket/README.md)
# Checkout

[![Checkout proof](https://github.com/munrhalls/sanglogium/actions/workflows/checkout-proof.yml/badge.svg?branch=main)](https://github.com/munrhalls/sanglogium/actions/workflows/checkout-proof.yml)

Turns a basket into one paid order, charged once, for the exact total the buyer saw. It never sells a unit twice, even when a
request repeats, a message is lost or a server stops halfway. Built with Next.js, Stripe and Turso (libSQL). Stripe runs in test mode.

## Five promises

| Promise | What enforces it | Proof |
|---|---|---|
| A unit is never sold twice | The database refuses stock below zero, in the same write that saves the order | [20 buyers, 1 unit, 1 sale](../../../tests/checkout/race.test.ts) |
| A buyer is never charged twice for an order | One order has one Stripe payment; a repeated Pay gets the same one | [Retries](../../../tests/checkout/pay.test.ts) |
| The charge is the total the buyer saw | The server computes it from its own prices and refuses a difference of 0.01 zł | [Totals](../../../tests/checkout/pay.test.ts) |
| Only Stripe can say "paid" | The browser and the webhook are never believed; each only makes the server ask Stripe | [Payment truth](../../../tests/checkout/sync.test.ts) |
| Units return only when payment is impossible | The payment is canceled at Stripe first; no answer means the units stay held | [Release](../../../tests/checkout/release.test.ts) |

## One purchase

```mermaid
sequenceDiagram
  participant B as Buyer
  participant S as Shop server
  participant D as Database
  participant P as Stripe
  B->>S: Pay, with the total on screen
  S->>D: Save the order and hold its units, in one write
  S->>P: Create one payment for that total
  S-->>B: Ready for the card
  B->>P: Card details, straight to Stripe
  P->>S: Signed message: something changed
  S->>P: What is the payment now?
  P-->>S: Succeeded
  S->>D: Mark paid and record the charge, in one write
```

## An order has three states

```mermaid
stateDiagram-v2
  direction LR
  state "awaiting payment" as A
  [*] --> A: units held
  A --> paid: Stripe says it succeeded
  A --> expired: payment can no longer happen
```

A state never moves back; the database refuses it. An expired order returns its units and erases the buyer's details.

## When something fails

| Failure | Result |
|---|---|
| The buyer double-clicks Pay | One order, one payment |
| Stripe's message is lost, repeated or late | A retry or the daily check reads Stripe and records the payment once |
| The server stops after holding units | The retry continues the same order, or the units are released |
| The database loses an order | The daily check rebuilds paid orders of the last 30 days from Stripe |
| Stripe does not answer about a payment | Unknown is not failed: the units stay held |

[All failures and attacks considered](design.md#8-when-something-fails)

## How the code is arranged

```mermaid
flowchart LR
  R[Pages and routes] --> C[Commands<br/>pay, release, sync]
  C --> U[Rules<br/>totals, matching, addresses]
  C --> I[Ports<br/>what the commands need]
  A[Adapters<br/>Stripe, Turso, Sanity] -.->|implement| I
```

Arrows show who depends on whom. Commands and rules import no vendor code, so the proofs run the real commands with a stand-in for Stripe.
[`server.ts`](../../../features/checkout/server.ts) connects the real adapters.

| To read | Open |
|---|---|
| What happens on Pay | [`commands/pay.ts`](../../../features/checkout/commands/pay.ts) |
| How a payment is stopped safely | [`commands/stopPayment.ts`](../../../features/checkout/commands/stopPayment.ts) |
| What the database itself refuses | [`adapters/turso/schema.sql`](../../../features/checkout/adapters/turso/schema.sql) |

## Check it yourself

With Node 22, no accounts or keys:

```bash
npm ci --legacy-peer-deps
npm run proof:checkout
```

The proofs use the real schema on a real libSQL database. Stripe, the robot check, product prices and the clock are stand-ins.

**Not covered by the proofs:** Stripe's live service, how the pages look, and provider settings. Known limits, such as a patient attacker
with many addresses holding stock for 15 minutes at a time, are listed in the [design](design.md#10-limits-that-remain).

## Go deeper

- [Design](design.md): requirements, data, flows, failures and limits
- [Proofs](proofs.md): 20 yes/no questions, and why each answer can be trusted
- [Audit](audit.md): the attacks tried on it, and what fixed them
- [Setup and reference](setup.md): keys, routes and configuration
