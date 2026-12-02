import { z } from "zod"

/** Prisma-style `?schema=` is not a libpq option and breaks postgres.js. */
function normalizeDatabaseUrl(url: string) {
  const parsed = new URL(url)
  parsed.searchParams.delete("schema")
  return parsed.toString()
}

export const envSchema = z.object({
  DATABASE_URL: z.url().transform(normalizeDatabaseUrl),
  BETTER_AUTH_SECRET: z.string().min(32),
  BETTER_AUTH_URL: z.url(),
  /** Resend key; without it, codes are only logged outside production. */
  RESEND_API_KEY: z.string().min(1).optional(),
  EMAIL_FROM: z.string().min(1).default("Müller Calendar <calendar@muller.sh>"),
})

export type Env = z.infer<typeof envSchema>

/** Empty values (`KEY=` in an env file) mean unset. */
function readProcessEnv(source: NodeJS.ProcessEnv = process.env) {
  return {
    DATABASE_URL: source.DATABASE_URL,
    BETTER_AUTH_SECRET: source.BETTER_AUTH_SECRET,
    BETTER_AUTH_URL: source.BETTER_AUTH_URL,
    RESEND_API_KEY: source.RESEND_API_KEY || undefined,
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
