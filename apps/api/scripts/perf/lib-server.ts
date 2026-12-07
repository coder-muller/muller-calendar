/**
 * Shared by perf:snapshot and perf:browser: CLI options and "start the API
 * (and the built web app) from a given checkout against calendar_perf".
 */
// Startup polling and session setup run one step at a time on purpose: each
// step depends on the previous one (readiness, cookie per user, cleanup order).
/* oxlint-disable eslint/no-await-in-loop */
import { existsSync } from "node:fs"
import { resolve } from "node:path"

import postgres from "postgres"

import { createSession, perfDatabaseUrl, type PerfSession } from "./session"

/** The repo this script lives in (apps/api/scripts/perf -> repo root). */
export const THIS_ROOT = resolve(import.meta.dir, "../../../..")
export const RESULTS_DIR = resolve(THIS_ROOT, "perf-results")

export function option(name: string, fallback?: string) {
  const args = process.argv.slice(2)
  const i = args.indexOf(`--${name}`)
  if (i >= 0) return args[i + 1] ?? "true"
  const eq = args.find((a) => a.startsWith(`--${name}=`))
  return eq ? eq.slice(name.length + 3) : fallback
}
export const flag = (name: string) =>
  process.argv.slice(2).includes(`--${name}`)
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

export type ServerOptions = {
  /** Repo root whose apps/api (and apps/web/dist) are run. */
  root: string
  port: number
  /** Serve the built web app (WEB_DIST=<root>/apps/web/dist). */
  serveWeb?: boolean
  /** Raise Bun.serve's 10 s idle timeout (snapshots of very slow endpoints). */
  longIdleTimeout?: boolean
  /** ISO instant the API's JS clock is frozen at (only with longIdleTimeout). */
  frozenNow?: string
}

export type RunningApi = {
  baseUrl: string
  /** `http://localhost:<port>`: the host the auth cookie and BETTER_AUTH_URL use. */
  stop: () => Promise<void>
}

export async function startApi(options: ServerOptions): Promise<RunningApi> {
  const root = resolve(options.root)
  const apiDir = resolve(root, "apps/api")
  if (!existsSync(resolve(apiDir, "src/index.ts"))) {
    throw new Error(`No apps/api/src/index.ts under ${root}`)
  }
  const env: Record<string, string | undefined> = {
    ...process.env,
    NODE_ENV: "development",
    PORT: String(options.port),
    DATABASE_URL: perfDatabaseUrl(),
    BETTER_AUTH_URL: `http://localhost:${options.port}`,
    EMAIL_DELIVERY: "console",
  }
  if (options.frozenNow) env.PERF_FROZEN_NOW = options.frozenNow
  if (options.serveWeb) {
    const dist = resolve(root, "apps/web/dist")
    if (!existsSync(resolve(dist, "index.html"))) {
      throw new Error(`No built web app at ${dist}; build it first`)
    }
    env.WEB_DIST = dist
  } else {
    delete env.WEB_DIST
  }
  // Same command as bench.ts, but from the chosen checkout (its own .env).
  const envFile = existsSync(resolve(root, ".env"))
    ? resolve(root, ".env")
    : resolve(THIS_ROOT, ".env")
  const child = Bun.spawn(
    [
      "bun",
      `--env-file=${envFile}`,
      options.longIdleTimeout
        ? resolve(import.meta.dir, "serve-long-idle.ts")
        : "src/index.ts",
    ],
    {
      cwd: apiDir,
      env,
      stdout: "ignore",
      stderr: "inherit",
    }
  )
  const deadline = Date.now() + 60_000
  for (;;) {
    if (child.exitCode !== null)
      throw new Error(`API exited early (${child.exitCode})`)
    try {
      const res = await fetch(`http://127.0.0.1:${options.port}/api/health`)
      if (res.ok) break
    } catch {
      // not up yet
    }
    if (Date.now() > deadline) {
      child.kill()
      throw new Error("API did not become ready in 60s")
    }
    await sleep(150)
  }
  await sleep(300)
  return {
    baseUrl: `http://localhost:${options.port}`,
    stop: async () => {
      child.kill()
      await child.exited
    },
  }
}

const PERF_USERS = {
  owner: "owner@perf.local",
  member: "member@perf.local",
  intern: "intern@perf.local",
} as const
export type PerfUserKey = keyof typeof PERF_USERS

/** Creates a session per requested user; `cleanup` deletes them again. */
export async function createSessions(keys: PerfUserKey[]) {
  const sql = postgres(perfDatabaseUrl(), { max: 2 })
  const created: [PerfUserKey, PerfSession][] = []
  for (const key of keys)
    created.push([key, await createSession(sql, PERF_USERS[key])])
  const users = Object.fromEntries(created)
  return {
    users,
    spaceId: users[keys[0]].organizationId,
    cleanup: async () => {
      for (const key of keys) {
        await sql`delete from sessions where token = ${users[key].token}`
      }
      await sql.end()
    },
  }
}
