import "server-only";
import type { AuthDeps } from "@/features/auth/core/ports";
import { RECENT_SIGN_IN_SECONDS } from "@/features/auth/core/definitions/recentSignIn";
import { betterAuth } from "better-auth";
import { kyselyAdapter } from "@better-auth/kysely-adapter";
import { Kysely } from "kysely";
import { LibsqlDialect } from "kysely-libsql";
import { createClient } from "@libsql/client/web";
import { nextCookies } from "better-auth/next-js";
import { twoFactor } from "better-auth/plugins";
import { APIError, createAuthMiddleware, getSessionFromCtx } from "better-auth/api";
import { after } from "next/server";
import { jwtVerify } from "jose";
import type { AccountChange } from "@/features/auth/core/types/authTypes";
import { NAME_MAX_LENGTH } from "@/features/auth/core/definitions/nameLimit";
function validateDatabaseConfig() {
  const databaseUrl = process.env.DATABASE_URL || "";

  if (!databaseUrl.startsWith("libsql://") && !databaseUrl.startsWith("http")) {
    throw new Error(
      "[AUTH] DATABASE_URL must be a Turso libsql:// URL. " +
        "Current value is not valid. " +
        "Run: turso db create sang-logium-auth && turso db show sang-logium-auth --url " +
        "Then set DATABASE_URL and TURSO_AUTH_TOKEN in your environment."
    );
  }

  if (!process.env.TURSO_AUTH_TOKEN) {
    throw new Error(
      "[AUTH] TURSO_AUTH_TOKEN is required. " +
        "Generate one with: turso db tokens create sang-logium-auth " +
        "Then set TURSO_AUTH_TOKEN in your environment."
    );
  }
}

function createDatabase() {
  const databaseUrl = process.env.DATABASE_URL;

  if (!databaseUrl) {
    throw new Error(
      "[AUTH] DATABASE_URL is not set. " +
        "Set it to your Turso database URL (libsql://...)."
    );
  }

  const client = createClient({ url: databaseUrl, authToken: process.env.TURSO_AUTH_TOKEN });
  return new Kysely({ dialect: new LibsqlDialect({ client }) });
}

validateDatabaseConfig();
const db = createDatabase();

if (!process.env.BETTER_AUTH_SECRET) {
  throw new Error(
    "BETTER_AUTH_SECRET is required. Generate one with: openssl rand -base64 32"
  );
}

// Risky requests need a sign-in from the last `freshAge` seconds, counted from when the session was made.
const NEEDS_RECENT_SIGN_IN = new Set([
  "/change-email",
  "/change-password",
  "/two-factor/enable",
  "/two-factor/disable",
  "/delete-user",
  "/delete-user/callback",
]);

// The shop's own address: every emailed link starts from it, and only requests from it are trusted.
const SHOP_ADDRESS = process.env.BETTER_AUTH_URL || process.env.NEXT_PUBLIC_BASE_URL || "http://localhost:3000";

// What a thief would do first. The owner is told at the address the account had before the change.
const TOLD_BY_EMAIL: Record<string, AccountChange> = {
  "/change-password": "password",
  "/change-email": "email",
  "/two-factor/disable": "two-factor",
};

// The signed link of an email change names both addresses. null for every other link, and for a forged or expired one.
async function emailMove(token: unknown, secret: string): Promise<{ from: string; to: string } | null> {
  if (typeof token !== "string") return null;
  const payload = await jwtVerify(token, new TextEncoder().encode(secret), { algorithms: ["HS256"] }).then(
    (result) => result.payload,
    () => null
  );
  return payload?.updateTo ? { from: String(payload.email), to: String(payload.updateTo) } : null;
}

// Forms stop at this length; this cuts what arrives by hand.
async function shortName(user: { name?: string }) {
  return user.name === undefined ? undefined : { data: { name: user.name.slice(0, NAME_MAX_LENGTH) } };
}

export function createAuth(deps: AuthDeps) {
  return betterAuth({
  database: kyselyAdapter(db, { type: "sqlite" }),
  secret: process.env.BETTER_AUTH_SECRET,
  secrets: process.env.BETTER_AUTH_SECRETS
    ? process.env.BETTER_AUTH_SECRETS.split(",").map((entry) => {
        const [versionStr, value] = entry.split(":");
        return { version: parseInt(versionStr, 10), value };
      })
    : undefined,
  baseURL: SHOP_ADDRESS,
  trustedOrigins: [SHOP_ADDRESS],
  // Emails go out after the answer, so how long an answer takes never shows whether an account exists.
  advanced: {
    backgroundTasks: { handler: (promise) => after(promise) },
    // Cloudflare sets cf-connecting-ip; x-forwarded-for is better-auth's default and the Node fallback.
    ipAddress: { ipAddressHeaders: ["cf-connecting-ip", "x-forwarded-for"] },
  },
  session: {
    expiresIn: 60 * 60 * 24 * 7,
    updateAge: 60 * 60 * 24,
    freshAge: RECENT_SIGN_IN_SECONDS,
  },
  rateLimit: {
    window: 60,
    max: 10,
    customRules: {
      // Every page asks who is signed in: a limit here would sign people out of the header after a few pages.
      "/get-session": false,
      "/sign-in/email": { window: 15 * 60, max: 5 },
      "/sign-up/email": { window: 60 * 60, max: 3 },
      "/request-password-reset": { window: 60 * 60, max: 3 },
      "/send-verification-email": { window: 60 * 60, max: 3 },
      "/change-email": { window: 60 * 60, max: 3 },
    },
  },
  emailVerification: {
    sendVerificationEmail: deps.emails.sendVerificationEmail,
    sendOnSignUp: true,
    expiresIn: 60 * 60,
  },
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: true,
    minPasswordLength: 8,
    maxPasswordLength: 128,
    autoSignIn: false,
    sendResetPassword: deps.emails.sendResetPasswordEmail,
    resetPasswordTokenExpiresIn: 60 * 60,
    revokeSessionsOnPasswordReset: true,
    onPasswordReset: ({ user }) => deps.emails.sendSecurityNotice({ user, url: SHOP_ADDRESS, change: "password" }),
    // The screen says the same as for a free email; only the owner's inbox tells the difference.
    onExistingUserSignUp: ({ user }) => deps.emails.sendAccountExists({ user, url: SHOP_ADDRESS }),
  },
  socialProviders: {
    ...(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
      ? {
          google: {
            clientId: process.env.GOOGLE_CLIENT_ID,
            clientSecret: process.env.GOOGLE_CLIENT_SECRET,
          },
        }
      : {}),
  },
  user: {
    changeEmail: {
      enabled: true,
    },
    deleteUser: {
      enabled: true,
      deleteTokenExpiresIn: 60 * 60,
      sendDeleteAccountVerification: deps.emails.sendDeleteAccountVerification,
      beforeDelete: async (user) => {
        // Sanity first: if it fails, the deletion stops and the account stays whole, so the same link works again later.
        try {
          await deps.orders.anonymizeUserOrders(user.id);
          await deps.profiles.deleteUserProfile(user.id);
        } catch (error) {
          console.error("[AUTH] account deletion stopped, Sanity did not answer.", {
            authId: user.id,
            error: error instanceof Error ? error.message : String(error),
          });
          throw new APIError("FOUND", undefined, { location: "/account?notice=try-again" });
        }
      },
    },
  },
  databaseHooks: {
    user: {
      update: {
        before: shortName,
        after: async (user, ctx) => {
          try {
            await deps.profiles.syncUserProfile(user);
          } catch (error) {
            console.error("[AUTH] HOOK FAILED: userProfile sync on update.", {
              authId: user.id,
              error: error instanceof Error ? error.message : String(error),
            });
          }

          if (!user.emailVerified || !user.email) return;

          // The orders paid at checkout are found by the account's confirmed email, so they move with it.
          const move = await emailMove(ctx?.query?.token, ctx?.context.secret ?? "");
          if (move && move.to === user.email) {
            try {
              await deps.orders.moveOrders(move.from, move.to);
            } catch (error) {
              console.error("[AUTH] HOOK FAILED: orders did not move to the new email.", {
                authId: user.id,
                error: error instanceof Error ? error.message : String(error),
              });
            }
          }

          try {
            const { linked } = await deps.orders.mergeGuestOrders(
              user.id,
              user.email
            );

            if (linked > 0) {
              console.log("[AUTH] HOOK: merged guest orders for user.", {
                authId: user.id,
                linked,
              });
            }
          } catch (error) {
            console.error("[AUTH] HOOK FAILED: guest order merge failed.", {
              authId: user.id,
              error: error instanceof Error ? error.message : String(error),
            });
          }
        },
      },
      create: {
        before: shortName,
        after: async (user) => {
          after(async () => {
          try {
            const result = await deps.profiles.createUserProfileIfMissing(user);
            if (result === "existing") return;

            console.log("[AUTH] HOOK: userProfile created via databaseHooks.", {
              authId: user.id,
            });
          } catch (error) {
            console.error("[AUTH] HOOK FAILED: userProfile creation failed in databaseHooks.", {
              authId: user.id,
              error: error instanceof Error ? error.message : String(error),
            });
            // CRITICAL: Better Auth `databaseHooks.user.create.after` runs AFTER
            // the user is already persisted. True atomic rollback is impossible here.
            // The user now exists in Better Auth without a linked userProfile.
            //
            // Mitigation (healing): `features/auth/adapters/better-auth/session.ts` `ensureUserProfile()` auto-creates
            // the missing profile on the first authenticated page load (Server Components
            // via `verifySession()`). This acts as a deferred cleanup/flagging strategy.
            //
            // For full atomicity, a custom server action wrapping BOTH user creation
            // AND profile creation in a transaction would be required — but that
            // would bypass Better Auth's built-in endpoints and is out of scope.
          }
          });
        },
      },
    },
  },
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      if (ctx.path === "/verify-email") {
        // A change-email link works only in a browser signed in to the account it changes.
        const move = await emailMove(ctx.query?.token, ctx.context.secret);
        if (move && !(await getSessionFromCtx(ctx))) throw ctx.redirect("/sign-in?returnTo=%2Faccount&notice=open-again");
        return;
      }
      if (ctx.path === "/reset-password") {
        // A reset ends every other reset link sent to this person.
        const token = typeof ctx.body?.token === "string" ? ctx.body.token : "";
        const used = token ? await ctx.context.internalAdapter.findVerificationValue(`reset-password:${token}`) : null;
        if (used && used.expiresAt > new Date()) {
          await ctx.context.adapter.deleteMany({
            model: "verification",
            where: [
              { field: "value", value: used.value },
              { field: "identifier", operator: "starts_with", value: "reset-password:" },
              { field: "identifier", operator: "ne", value: `reset-password:${token}` },
            ],
          });
        }
        return;
      }
      if (!NEEDS_RECENT_SIGN_IN.has(ctx.path)) return;
      // The delete link is opened from an email, so its answers are pages, never raw errors.
      const deleteLink = ctx.path === "/delete-user/callback";
      const session = await getSessionFromCtx(ctx);
      if (!session && !deleteLink) return;
      const recent = session && Date.now() - new Date(session.session.createdAt).getTime() < ctx.context.sessionConfig.freshAge * 1000;
      if (!recent) {
        if (deleteLink) throw ctx.redirect("/sign-in?returnTo=%2Faccount&notice=open-again");
        throw new APIError("FORBIDDEN", { message: "Please sign in again to do this.", code: "SESSION_NOT_FRESH" });
      }
      if (ctx.path !== "/delete-user" && !deleteLink) return;
      const openOrders = await deps.orders.hasOpenOrders(session.user.id).catch((error) => {
        if (deleteLink) throw ctx.redirect("/account?notice=try-again");
        throw error;
      });
      if (openOrders) {
        if (deleteLink) throw ctx.redirect("/account?notice=open-order");
        throw new APIError("CONFLICT", {
          message: "You have an order on its way. You can delete your account once it has arrived.",
          code: "OPEN_ORDER",
        });
      }
      if (!deleteLink) return;
      const link = await ctx.context.internalAdapter.findVerificationValue(`delete-account-${ctx.query?.token}`);
      if (!link || link.expiresAt < new Date() || link.value !== session.user.id) throw ctx.redirect("/account?notice=link-expired");
    }),
    after: createAuthMiddleware(async (ctx) => {
      const change = TOLD_BY_EMAIL[ctx.path];
      const answer = ctx.context.returned as { status?: unknown; user?: unknown } | undefined;
      if (!change || !(answer?.status === true || answer?.user)) return;
      const session = await getSessionFromCtx(ctx);
      if (session) await ctx.context.runInBackgroundOrAwait(deps.emails.sendSecurityNotice({ user: session.user, url: SHOP_ADDRESS, change }));
    }),
  },
  plugins: [
    nextCookies(),
    twoFactor({
      issuer: "Sang Logium",
      backupCodeOptions: {
        storeBackupCodes: "encrypted",
      },
    }),
  ],
});
}
