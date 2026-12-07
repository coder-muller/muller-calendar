/**
 * Shared helpers of the perf harness: where the perf database lives and how to
 * log a seeded user in without going through sign-in (a session row plus the
 * signed cookie better-auth expects).
 */
import { randomBytes } from "node:crypto"

import postgres from "postgres"

/**
 * `PERF_DB` overrides the database name (default `calendar_perf`), so a second
 * dataset can live next to the first. It is spliced into SQL, hence the check;
 * the app's own database is refused.
 */
export const PERF_DB_NAME = process.env.PERF_DB || "calendar_perf"
if (!/^[a-z][a-z0-9_]*$/.test(PERF_DB_NAME) || PERF_DB_NAME === "calendar") {
  throw new Error(`Invalid PERF_DB "${PERF_DB_NAME}"`)
}
const PERF_ORG_SLUG = "perf"

/** `DATABASE_URL` of the app database with the database name swapped. */
export function perfDatabaseUrl(base = process.env.DATABASE_URL) {
  if (!base)
    throw new Error("DATABASE_URL is not set (run through bun --env-file)")
  const url = new URL(base)
  url.pathname = `/${PERF_DB_NAME}`
  url.search = ""
  return url.toString()
}

/** The same server, on its maintenance database (to drop/create the perf one). */
export function maintenanceDatabaseUrl(base = process.env.DATABASE_URL) {
  if (!base)
    throw new Error("DATABASE_URL is not set (run through bun --env-file)")
  const url = new URL(base)
  url.pathname = "/postgres"
  url.search = ""
  return url.toString()
}

/**
 * Same as better-call's `signCookieValue`: `encodeURIComponent(value + "." +
 * base64(HMAC-SHA256(value, secret)))`.
 */
async function signCookieValue(value: string, secret: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  )
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(value)
  )
  const base64 = btoa(String.fromCharCode(...new Uint8Array(signature)))
  return encodeURIComponent(`${value}.${base64}`)
}

/** Name of better-auth's session cookie over plain http (no `__Secure-` prefix). */
const SESSION_COOKIE_NAME = "better-auth.session_token"

export type PerfSession = {
  userId: string
  email: string
  token: string
  /** The value of the `Cookie` request header. */
  cookie: string
  organizationId: string
}

/**
 * Inserts a 30-day session for the user with that email, active in the main
 * perf space, and returns its `Cookie` header. `sql` is a postgres-js client
 * on the perf database.
 */
export async function createSession(
  sql: postgres.Sql,
  email: string,
  secret = process.env.BETTER_AUTH_SECRET
): Promise<PerfSession> {
  if (!secret) throw new Error("BETTER_AUTH_SECRET is not set")
  const [user] = await sql<{ id: string }[]>`
    select id from users where email = ${email}
  `
  if (!user) throw new Error(`No seeded user ${email}; run perf:seed first`)
  const [org] = await sql<{ id: string }[]>`
    select id from organizations where slug = ${PERF_ORG_SLUG}
  `
  if (!org) throw new Error("Main perf space not found; run perf:seed first")

  const token = randomBytes(24).toString("base64url")
  await sql`
    insert into sessions (
      id, expires_at, token, created_at, updated_at, user_agent,
      user_id, active_organization_id
    ) values (
      ${crypto.randomUUID()},
      (now() at time zone 'utc') + interval '30 days', ${token},
      now() at time zone 'utc', now() at time zone 'utc', 'perf-bench',
      ${user.id}, ${org.id}
    )
  `
  const signed = await signCookieValue(token, secret)
  return {
    userId: user.id,
    email,
    token,
    cookie: `${SESSION_COOKIE_NAME}=${signed}`,
    organizationId: org.id,
  }
}
