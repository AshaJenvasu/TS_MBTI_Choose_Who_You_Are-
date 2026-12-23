import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { customSession } from "better-auth/plugins";
import type { Db } from "../db/client";
import { redactForLog } from "../errors";
import * as identitySchema from "./repositories/schema";

export type AuthConfig = {
  baseURL: string;
  secret: string;
  googleClientId: string;
  googleClientSecret: string;
};

/**
 * Better Auth reads these as "this is a test run" and then relaxes its own safety checks
 * (origin and CSRF, which createAuth pins on, and the secret strength warning). A server
 * must never start like that. Same truth rule as the library: any TEST but "" and "false".
 */
function refuseTestEnv(env: Record<string, string | undefined>) {
  const found = [
    env.TEST && env.TEST !== "false" ? "TEST" : undefined,
    env.NODE_ENV === "test" ? "NODE_ENV=test" : undefined,
  ].filter((name) => name !== undefined);
  if (found.length > 0) {
    // Names only, never values.
    throw new Error(
      `Refusing to start: ${found.join(", ")} marks this process as a test run. Unset it.`,
    );
  }
}

/**
 * Reads auth config from env. Every server entry point must build its config here (it also
 * runs refuseTestEnv). Tests pass their own config to createAuth instead.
 */
export function authConfigFromEnv(env = process.env): AuthConfig {
  refuseTestEnv(env);
  const missing = [
    "BETTER_AUTH_URL",
    "BETTER_AUTH_SECRET",
    "GOOGLE_CLIENT_ID",
    "GOOGLE_CLIENT_SECRET",
  ].filter((k) => !env[k]);
  if (missing.length > 0) {
    throw new Error(`Missing auth env vars: ${missing.join(", ")}`);
  }
  return {
    // biome-ignore lint/style/noNonNullAssertion: checked above: missing or empty vars throw before this line
    baseURL: env.BETTER_AUTH_URL!,
    // biome-ignore lint/style/noNonNullAssertion: checked above: missing or empty vars throw before this line
    secret: env.BETTER_AUTH_SECRET!,
    // biome-ignore lint/style/noNonNullAssertion: checked above: missing or empty vars throw before this line
    googleClientId: env.GOOGLE_CLIENT_ID!,
    // biome-ignore lint/style/noNonNullAssertion: checked above: missing or empty vars throw before this line
    googleClientSecret: env.GOOGLE_CLIENT_SECRET!,
  };
}

/**
 * Better Auth instance for the Identity context: Google OAuth only, sessions stored in
 * Postgres (session table), cookie-based. Endpoints are served under /api/auth/*; app.ts
 * decides which of them are reachable.
 */
export function createAuth(db: Db, config: AuthConfig) {
  return betterAuth({
    baseURL: config.baseURL,
    basePath: "/api/auth",
    secret: config.secret,
    // Better Auth logs its own errors: without this, a failed session query prints the token.
    logger: {
      log: (level, message, ...args) => {
        const write =
          level === "error" ? console.error : level === "warn" ? console.warn : console.log;
        write(`[Better Auth] ${redactForLog(message)}`, ...args.map((arg) => redactForLog(arg)));
      },
    },
    // get-session is readable by page scripts: never give them the token (the cookie that holds
    // it is httpOnly), nor the stored IP and user agent.
    plugins: [
      customSession(async ({ user, session }) => {
        const { token, ipAddress, userAgent, ...publicSession } = session;
        return { user, session: publicSession };
      }),
    ],
    // transaction is off by default in the library: without it a first sign-in whose account
    // insert fails leaves a user row with no account.
    database: drizzleAdapter(db, { provider: "pg", schema: identitySchema, transaction: true }),
    socialProviders: {
      google: {
        clientId: config.googleClientId,
        clientSecret: config.googleClientSecret,
      },
    },
    advanced: {
      // httpOnly + SameSite=Lax are Better Auth defaults; Secure only over https.
      useSecureCookies: config.baseURL.startsWith("https://"),
      // Pinned: left unset, the library turns these off when TEST or NODE_ENV=test is set.
      disableOriginCheck: false,
      disableCSRFCheck: false,
    },
  });
}

export type Auth = ReturnType<typeof createAuth>;
