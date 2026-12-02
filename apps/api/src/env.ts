import { z } from "zod"

/** Prisma-style `?schema=` is not a libpq option and breaks postgres.js. */
function normalizeDatabaseUrl(url: string) {
  const parsed = new URL(url)
  parsed.searchParams.delete("schema")
  return parsed.toString()
}

export const envSchema = z
  .object({
    NODE_ENV: z.string().optional(),
    DATABASE_URL: z.url().transform(normalizeDatabaseUrl),
    BETTER_AUTH_SECRET: z.string().min(32),
    BETTER_AUTH_URL: z.url(),
    RESEND_API_KEY: z.string().min(1).optional(),
    /**
     * Where emails go: `resend` sends them, `console` prints them (codes and
     * links included) to the API log. Unset means `resend` when a key exists,
     * `console` otherwise, so a key in a local .env can stay put while
     * development keeps printing.
     */
    EMAIL_DELIVERY: z.enum(["console", "resend"]).optional(),
    EMAIL_FROM: z
      .string()
      .min(1)
      .default("Müller Calendar <calendar@muller.sh>"),
  })
  .transform(({ EMAIL_DELIVERY, ...env }) => ({
    ...env,
    EMAIL_DELIVERY:
      EMAIL_DELIVERY ?? (env.RESEND_API_KEY ? "resend" : "console"),
  }))
  .superRefine((env, ctx) => {
    if (env.EMAIL_DELIVERY === "resend" && !env.RESEND_API_KEY) {
      ctx.addIssue({
        code: "custom",
        path: ["RESEND_API_KEY"],
        message: "EMAIL_DELIVERY=resend needs RESEND_API_KEY",
      })
    }
    // Printing codes to a production log would hand out account access.
    if (env.NODE_ENV === "production" && env.EMAIL_DELIVERY === "console") {
      ctx.addIssue({
        code: "custom",
        path: ["EMAIL_DELIVERY"],
        message: "Production must send email: set RESEND_API_KEY",
      })
    }
  })

export type Env = z.infer<typeof envSchema>

/** Empty values (`KEY=` in an env file) mean unset. */
function readProcessEnv(source: NodeJS.ProcessEnv = process.env) {
  return {
    NODE_ENV: source.NODE_ENV || undefined,
    DATABASE_URL: source.DATABASE_URL,
    BETTER_AUTH_SECRET: source.BETTER_AUTH_SECRET,
    BETTER_AUTH_URL: source.BETTER_AUTH_URL,
    RESEND_API_KEY: source.RESEND_API_KEY || undefined,
    EMAIL_DELIVERY: source.EMAIL_DELIVERY || undefined,
    EMAIL_FROM: source.EMAIL_FROM || undefined,
  }
}

let cached: Env | undefined

/**
 * Parsed on first call, so importing the app (tests, build) never requires
 * the variables to exist.
 */
export function getEnv(): Env {
  cached ??= envSchema.parse(readProcessEnv())
  return cached
}
