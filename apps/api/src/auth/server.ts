import { betterAuth } from "better-auth"
import { drizzleAdapter } from "better-auth/adapters/drizzle"
import { APIError, createAuthMiddleware } from "better-auth/api"
import { emailOTP } from "better-auth/plugins/email-otp"
import { eq, inArray } from "drizzle-orm"

import { getDb } from "../db"
import * as schema from "../db/schema"
import { sendOtpEmail } from "../email/send-otp-email"
import { getEnv } from "../env"
import {
  OTP_EXPIRES_IN_SECONDS,
  OTP_LENGTH,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
} from "./constants"

/**
 * An unverified, password-only user has proven nothing, so once its
 * verification window has passed a new sign-up on its email takes it over
 * (otherwise the abandoned email would be locked forever). Inside the window
 * it is left alone: replacing it would let an attacker who signs up right
 * after the victim swap in their own password, and the fresh code sent to the
 * victim would then verify it. better-auth answers the duplicate sign-up with
 * its generic response and never touches the stored password. Dependents
 * cascade on user delete.
 */
async function replaceUnprovenAccount(email: string) {
  const db = getDb()
  const [user] = await db
    .select()
    .from(schema.users)
    .where(eq(schema.users.email, email))
    .limit(1)

  if (
    !user ||
    user.emailVerified ||
    Date.now() - user.createdAt.getTime() <= OTP_EXPIRES_IN_SECONDS * 1000
  ) {
    return
  }

  const accounts = await db
    .select({ providerId: schema.accounts.providerId })
    .from(schema.accounts)
    .where(eq(schema.accounts.userId, user.id))

  if (accounts.some((account) => account.providerId !== "credential")) return

  await db.transaction(async (tx) => {
    await tx
      .delete(schema.verifications)
      .where(
        inArray(schema.verifications.identifier, [
          `email-verification-otp-${email}`,
          `sign-in-otp-${email}`,
          `forget-password-otp-${email}`,
        ])
      )
    await tx.delete(schema.users).where(eq(schema.users.id, user.id))
  })
}

const OTP_ROUTES = new Set([
  "/sign-in/email-otp",
  "/email-otp/reset-password",
  "/email-otp/check-verification-otp",
  "/email-otp/verify-email",
])

function createAuth() {
  const env = getEnv()
  return betterAuth({
    appName: "Müller Calendar",
    baseURL: env.BETTER_AUTH_URL,
    secret: env.BETTER_AUTH_SECRET,
    trustedOrigins: [new URL(env.BETTER_AUTH_URL).origin],

    /**
     * The browser never calls these yet, so raw HTTP routes stay closed
     * (`auth.api.*` still works). Re-enable one when a screen needs it.
     */
    disabledPaths: [
      "/change-password",
      "/change-email",
      "/email-otp/request-email-change",
      "/email-otp/change-email",
      "/unlink-account",
      "/revoke-session",
      "/revoke-sessions",
      "/revoke-other-sessions",
      "/delete-user",
    ],

    advanced: {
      useSecureCookies: process.env.NODE_ENV === "production",
      /** The reverse proxy overwrites these with the client IP. */
      ipAddress: { ipAddressHeaders: ["x-real-ip", "x-forwarded-for"] },
      /**
       * Sending runs after the response so known and unknown emails answer in
       * the same time. Rejections are logged because nothing awaits them.
       */
      backgroundTasks: {
        handler: (promise) => {
          promise.catch((error: unknown) => {
            console.error("[auth] background task failed", error)
          })
        },
      },
    },

    database: drizzleAdapter(getDb(), {
      provider: "pg",
      usePlural: true,
      schema,
    }),

    /** Enforced on every instance; stricter limits below for the sensitive routes. */
    rateLimit: {
      enabled: true,
      storage: "database",
      window: 60,
      max: 100,
      customRules: {
        "/sign-in/email": { window: 60, max: 5 },
        "/sign-up/email": { window: 60, max: 5 },
        "/sign-in/email-otp": { window: 60, max: 5 },
        "/email-otp/send-verification-otp": { window: 60, max: 3 },
        "/email-otp/verify-email": { window: 60, max: 5 },
        "/email-otp/reset-password": { window: 60, max: 5 },
        "/email-otp/check-verification-otp": { window: 60, max: 5 },
      },
    },

    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      minPasswordLength: PASSWORD_MIN_LENGTH,
      maxPasswordLength: PASSWORD_MAX_LENGTH,
      revokeSessionsOnPasswordReset: true,
    },

    emailVerification: {
      sendOnSignUp: true,
      sendOnSignIn: true,
      autoSignInAfterVerification: true,
    },

    hooks: {
      /** Sign-up replaces an unproven password account on the same email. */
      before: createAuthMiddleware(async (ctx) => {
        const body: unknown = ctx.body

        if (
          ctx.path === "/sign-up/email" &&
          body &&
          typeof body === "object" &&
          "email" in body &&
          typeof body.email === "string"
        ) {
          await replaceUnprovenAccount(body.email.trim().toLowerCase())
        }
      }),
      /**
       * Unknown emails always answer INVALID_OTP, so the other code errors
       * (expired, too many attempts) would reveal that an account exists.
       */
      after: createAuthMiddleware(async (ctx) => {
        if (!OTP_ROUTES.has(ctx.path)) return

        const error = ctx.context.returned
        if (!(error instanceof APIError)) return

        const code = (error.body as { code?: string } | undefined)?.code
        if (code === "OTP_EXPIRED" || code === "TOO_MANY_ATTEMPTS") {
          throw APIError.from("BAD_REQUEST", {
            code: "INVALID_OTP",
            message: "Invalid OTP",
          })
        }
      }),
    },

    plugins: [
      emailOTP({
        otpLength: OTP_LENGTH,
        expiresIn: OTP_EXPIRES_IN_SECONDS,
        allowedAttempts: 5,
        storeOTP: "hashed",
        /**
         * Routes the core email verification (sign-up, unverified sign-in)
         * through the OTP. The core `sendOnSignUp` already sends it, so the
         * plugin's own sign-up hook stays off: exactly one email per sign-up.
         */
        overrideDefaultEmailVerification: true,
        sendVerificationOnSignUp: false,
        /** Sign-in by code is only for existing accounts. */
        disableSignUp: true,
        sendVerificationOTP: async ({ email, otp, type }) => {
          // Email change is disabled above, so this type never reaches here.
          if (type === "change-email") return
          await sendOtpEmail({ email, otp, type })
        },
      }),
    ],
  })
}

type Auth = ReturnType<typeof createAuth>

let instance: Auth | undefined

/**
 * Created on first use so importing the app needs neither env nor a database
 * (tests import it). The proxy keeps `auth.handler`/`auth.options` working for
 * callers and for the schema CLI.
 */
// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- lazy proxy over a type that only exists once env is set
export const auth: Auth = new Proxy({} as Auth, {
  get(_target, prop) {
    instance ??= createAuth()
    return Reflect.get(instance, prop) as unknown
  },
})
