/* oxlint-disable eslint/no-await-in-loop -- polling and ordered setup are sequential on purpose */
/**
 * Harness for the realtime integration suite (see realtime.integration.ts):
 * real API processes, real Postgres fixtures, signed session cookies.
 */
import { like, or, sql } from "drizzle-orm"

import { insertDefaultCalendar } from "../calendar/db"
import { getDb } from "../db"
import {
  calendars,
  events,
  memberAccess,
  members,
  organizations,
  sessions,
  users,
} from "../db/schema"

const API_DIR = new URL("../..", import.meta.url).pathname
const processes = new Set<Bun.Subprocess>()

// A crashed run must never leave API processes behind.
process.on("exit", () => {
  for (const proc of processes) proc.kill("SIGKILL")
})

export type ApiProcess = {
  base: string
  pid: number
  /** What the process printed (stdout and stderr), for failure diagnosis. */
  logs: () => string
  stop: () => Promise<void>
}

async function freePort() {
  const probe = Bun.serve({ port: 0, fetch: () => new Response("") })
  const port = probe.port
  if (port === undefined) throw new Error("no free port")
  await probe.stop(true)
  return port
}

/** Spawns `bun src/index.ts` and resolves once /api/health answers. */
export async function startApi(): Promise<ApiProcess> {
  const port = await freePort()
  const proc = Bun.spawn(["bun", "src/index.ts"], {
    cwd: API_DIR,
    env: { ...process.env, NODE_ENV: "development", PORT: String(port) },
    stdout: "pipe",
    stderr: "pipe",
  })
  processes.add(proc)

  let output = ""
  const drain = async (stream: ReadableStream<Uint8Array>) => {
    const decoder = new TextDecoder()
    for await (const chunk of stream) {
      output += decoder.decode(chunk, { stream: true })
    }
  }
  void drain(proc.stdout)
  void drain(proc.stderr)

  const base = `http://127.0.0.1:${port}`
  const deadline = Date.now() + 30_000
  for (;;) {
    if (proc.exitCode !== null) {
      throw new Error(`API on :${port} exited early:\n${output}`)
    }
    try {
      const res = await fetch(`${base}/api/health`)
      if (res.ok) break
    } catch {
      // Not listening yet.
    }
    if (Date.now() > deadline) {
      proc.kill("SIGKILL")
      throw new Error(`API on :${port} never became healthy:\n${output}`)
    }
    await Bun.sleep(100)
  }

  const api: ApiProcess = {
    base,
    pid: proc.pid,
    logs: () => output,
    stop: async () => {
      if (proc.exitCode !== null) return
      proc.kill("SIGTERM")
      const exited = await Promise.race([
        proc.exited.then(() => true),
        Bun.sleep(3_000).then(() => false),
      ])
      if (!exited) {
        proc.kill("SIGKILL")
        await proc.exited
      }
      processes.delete(proc)
    },
  }
  await waitForListen(api.pid)
  return api
}

/** Local TCP ports of the process's open connections (its DB sockets). */
async function localPorts(pid: number) {
  const proc = Bun.spawn(
    ["lsof", "-nP", "-a", "-p", String(pid), "-iTCP", "-Fn"],
    {
      stdout: "pipe",
      stderr: "ignore",
    }
  )
  const text = await new Response(proc.stdout).text()
  await proc.exited
  const ports: number[] = []
  for (const line of text.split("\n")) {
    // n127.0.0.1:53210->127.0.0.1:5432 (the process listening has no arrow)
    const match = /^n.*:(\d+)->/.exec(line)
    if (match?.[1]) ports.push(Number(match[1]))
  }
  return ports
}

/** Backend pids of the LISTEN connection(s) held by one API process. */
export async function listenBackendsOf(pid: number): Promise<number[]> {
  const ports = await localPorts(pid)
  if (ports.length === 0) return []
  const rows = await getDb().execute<{ pid: number }>(sql`
    select pid from pg_stat_activity
    where datname = current_database()
      and query ilike 'listen%'
      and client_port in (${sql.join(
        ports.map((port) => sql`${port}`),
        sql`, `
      )})
  `)
  return [...rows].map((row) => row.pid)
}

async function waitForListen(pid: number) {
  const deadline = Date.now() + 15_000
  while (Date.now() < deadline) {
    if ((await listenBackendsOf(pid)).length > 0) return
    await Bun.sleep(100)
  }
  throw new Error(`process ${pid} never opened its LISTEN connection`)
}

export async function terminateBackends(pids: number[]) {
  for (const pid of pids) {
    await getDb().execute(sql`select pg_terminate_backend(${pid})`)
  }
}

// --- sessions -------------------------------------------------------------

/** `better-auth.session_token=<token>.<base64 HMAC-SHA256>`, URI-encoded. */
async function signedSessionCookie(token: string) {
  const secret = process.env.BETTER_AUTH_SECRET
  if (!secret) throw new Error("BETTER_AUTH_SECRET is not set")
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
    new TextEncoder().encode(token)
  )
  const base64 = btoa(String.fromCharCode(...new Uint8Array(signature)))
  return `better-auth.session_token=${encodeURIComponent(`${token}.${base64}`)}`
}

export type Actor = {
  userId: string
  email: string
  cookie: string
  /** Membership row id per space id. */
  memberIds: Map<string, string>
}

export type Fixtures = {
  prefix: string
  s1: string
  s2: string
  owner: Actor
  member: Actor
  /** Owner of S2 only. */
  other: Actor
  sharedCalendar: string
  privateCalendar: string
  s2Calendar: string
  addMember: (spaceId: string, role: string) => Promise<Actor>
  /** Uniquely-named tab origin accepted by the API's origin pattern. */
  origin: () => string
}

export async function createFixtures(): Promise<Fixtures> {
  const prefix = `rt${Date.now().toString(36)}${crypto.randomUUID().slice(0, 6)}`
  const db = getDb()
  const now = new Date()
  let counter = 0

  async function createActor(
    label: string,
    spaceId: string,
    role: string
  ): Promise<Actor> {
    const userId = `${prefix}-${label}`
    const email = `${prefix}-${label}@realtime-test.invalid`
    await db.insert(users).values({
      id: userId,
      name: `Realtime ${label}`,
      email,
      emailVerified: true,
      createdAt: now,
      updatedAt: now,
    })
    return enroll(userId, email, spaceId, role)
  }

  async function enroll(
    userId: string,
    email: string,
    spaceId: string,
    role: string
  ): Promise<Actor> {
    const memberId = `${prefix}-m-${(counter += 1)}`
    await db.insert(members).values({
      id: memberId,
      organizationId: spaceId,
      userId,
      role,
      createdAt: now,
    })
    const token = `${prefix}-t-${(counter += 1)}-${crypto.randomUUID()}`
    await db.insert(sessions).values({
      id: `${prefix}-s-${(counter += 1)}`,
      token,
      userId,
      expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      createdAt: now,
      updatedAt: now,
      activeOrganizationId: spaceId,
    })
    return {
      userId,
      email,
      cookie: await signedSessionCookie(token),
      memberIds: new Map([[spaceId, memberId]]),
    }
  }

  async function createSpace(id: string) {
    await db.insert(organizations).values({
      id,
      name: `Realtime ${id}`,
      slug: id,
      createdAt: now,
    })
  }

  const s1 = `${prefix}-s1`
  const s2 = `${prefix}-s2`
  await createSpace(s1)
  await createSpace(s2)
  const owner = await createActor("owner", s1, "owner")
  const member = await createActor("member", s1, "member")
  const other = await createActor("other", s2, "owner")

  await insertDefaultCalendar(db, s1, owner.userId)
  await insertDefaultCalendar(db, s2, other.userId)
  const sharedCalendar = `${prefix}-cal-shared`
  const privateCalendar = `${prefix}-cal-private`
  const s2Calendar = `${prefix}-cal-s2`
  await db.insert(calendars).values([
    {
      id: sharedCalendar,
      organizationId: s1,
      name: `Shared ${prefix}`,
      color: "blue",
      visibility: "space",
      createdBy: owner.userId,
    },
    {
      id: privateCalendar,
      organizationId: s1,
      name: `Private ${prefix}`,
      color: "blue",
      visibility: "private",
      ownerId: owner.userId,
      createdBy: owner.userId,
    },
    {
      id: s2Calendar,
      organizationId: s2,
      name: `Other ${prefix}`,
      color: "blue",
      visibility: "space",
      createdBy: other.userId,
    },
  ])

  return {
    prefix,
    s1,
    s2,
    owner,
    member,
    other,
    sharedCalendar,
    privateCalendar,
    s2Calendar,
    addMember: (spaceId, role) =>
      createActor(`extra${(counter += 1)}`, spaceId, role),
    origin: () => `o${prefix}${(counter += 1)}`,
  }
}

const likePrefix = (prefix: string) => `${prefix}%`

/** Deletes every row the run created and returns how many remain (want 0). */
export async function cleanupFixtures(prefix: string) {
  const db = getDb()
  const pattern = likePrefix(prefix)
  await db.delete(organizations).where(like(organizations.id, pattern))
  await db.delete(users).where(like(users.id, pattern))

  const counts = await Promise.all([
    db.$count(users, like(users.id, pattern)),
    db.$count(organizations, like(organizations.id, pattern)),
    db.$count(sessions, like(sessions.id, pattern)),
    db.$count(members, like(members.organizationId, pattern)),
    db.$count(memberAccess, like(memberAccess.organizationId, pattern)),
    db.$count(
      calendars,
      or(like(calendars.organizationId, pattern), like(calendars.id, pattern))
    ),
    db.$count(events, like(events.organizationId, pattern)),
  ])
  return counts.reduce((total, count) => total + count, 0)
}

// --- http -----------------------------------------------------------------

export type CallOptions = {
  body?: unknown
  /** `x-space-id`; defaults to nothing. */
  space?: string
  origin?: string
  /** Extra headers, e.g. the `Origin` better-auth wants on its own routes. */
  headers?: Record<string, string>
}

export async function call(
  api: ApiProcess,
  actor: Actor,
  method: string,
  path: string,
  options: CallOptions = {}
) {
  const response = await fetch(`${api.base}${path}`, {
    method,
    headers: {
      cookie: actor.cookie,
      ...(options.body === undefined
        ? {}
        : { "content-type": "application/json" }),
      ...(options.space ? { "x-space-id": options.space } : {}),
      ...(options.origin ? { "x-realtime-origin": options.origin } : {}),
      ...options.headers,
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  })
  const text = await response.text()
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch {
    json = undefined
  }
  return { status: response.status, json, text }
}

/** Walks `json` along `path` and returns the string found there. */
export function stringAt(json: unknown, ...path: string[]): string {
  let current = json
  for (const key of path) {
    if (typeof current !== "object" || current === null || !(key in current)) {
      throw new Error(`no ${path.join(".")} in ${JSON.stringify(json)}`)
    }
    current = Reflect.get(current, key)
  }
  if (typeof current !== "string") {
    throw new Error(
      `${path.join(".")} is not a string in ${JSON.stringify(json)}`
    )
  }
  return current
}
