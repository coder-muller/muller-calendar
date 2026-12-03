/**
 * Realtime integration suite: real API processes, real Postgres, real SSE.
 *
 * Run (needs the local database from the root .env; not part of `bun test`):
 *
 *   bun run --cwd apps/api test:realtime
 *
 * It spawns two API processes (A and B), creates fixtures under a unique
 * `rt…` prefix through direct inserts, drives mutations through the real
 * HTTP API, and deletes everything it created afterwards. The ~12 s idle
 * scenario makes the whole run take about 40 s.
 */
/* oxlint-disable eslint/no-await-in-loop -- steps of a scenario run in order */
import { afterAll, beforeAll, expect, test } from "bun:test"
import { z } from "zod"

import {
  call,
  cleanupFixtures,
  createFixtures,
  listenBackendsOf,
  startApi,
  stringAt,
  terminateBackends,
  type ApiProcess,
  type Fixtures,
} from "./integration-support"
import { connectSse, type SseConnection, type SseFrame } from "./sse-client"

const FANOUT_MS = 2_000

let a: ApiProcess
let b: ApiProcess
let fx: Fixtures
let leftovers = -1
const connections: SseConnection[] = []

beforeAll(async () => {
  try {
    ;[a, b] = await Promise.all([startApi(), startApi()])
    fx = await createFixtures()
  } catch (error) {
    await stopAll()
    throw error
  }
}, 60_000)

async function stopAll() {
  for (const connection of connections) connection.close()
  await Promise.all([a?.stop(), b?.stop()])
}

afterAll(async () => {
  await stopAll()
  if (fx) leftovers = await cleanupFixtures(fx.prefix)
  expect(leftovers).toBe(0)
}, 30_000)

/** Opens a stream on `api` for `spaceId` as `actor`. */
async function stream(
  api: ApiProcess,
  actor: { cookie: string },
  spaceId: string
) {
  const connection = await connectSse(
    `${api.base}/api/spaces/realtime?space=${encodeURIComponent(spaceId)}`,
    actor.cookie
  )
  connections.push(connection)
  expect(connection.status).toBe(200)
  await connection.waitFor((frame) => frame.event === "ready", 5_000)
  return connection
}

const changeData = z.strictObject({
  topics: z.array(z.enum(["calendars", "events", "space"])).min(1),
  at: z.number(),
  origin: z.string().nullable(),
})

function change(frame: SseFrame) {
  expect(frame.event).toBe("change")
  return changeData.parse(frame.data)
}

/** A change frame carrying `topic` and the tab origin the caller sent. */
const changeFrom = (origin: string, topic: string) => (frame: SseFrame) =>
  frame.event === "change" &&
  changeData.safeParse(frame.data).data?.origin === origin &&
  changeData.safeParse(frame.data).data?.topics.some((t) => t === topic) ===
    true

function eventBody(calendarId: string, title: string, description?: string) {
  const start = new Date(Date.now() + 3_600_000)
  return {
    calendarId,
    title,
    description,
    allDay: false,
    start: start.toISOString(),
    end: new Date(start.getTime() + 3_600_000).toISOString(),
  }
}

async function createEvent(
  api: ApiProcess,
  actor: { cookie: string; userId: string; memberIds: Map<string, string> },
  calendarId: string,
  options: { origin?: string; title?: string; description?: string } = {}
) {
  const res = await call(api, actor, "POST", "/api/spaces/events", {
    space: fx.s1,
    origin: options.origin,
    body: eventBody(
      calendarId,
      options.title ?? "Realtime event",
      options.description
    ),
  })
  expect(res.status).toBe(200)
  return stringAt(res.json, "event", "id")
}

// 1 ----------------------------------------------------------------------
test("auth: 401 without cookie, 409 on a space mismatch, 200 event-stream with ready", async () => {
  const url = (space: string) =>
    `${a.base}/api/spaces/realtime?space=${encodeURIComponent(space)}`

  const anonymous = await connectSse(url(fx.s1))
  expect(anonymous.status).toBe(401)

  const mismatch = await connectSse(url(fx.s2), fx.owner.cookie)
  expect(mismatch.status).toBe(409)

  const missing = await connectSse(
    `${a.base}/api/spaces/realtime`,
    fx.owner.cookie
  )
  expect(missing.status).toBe(400)

  const ok = await connectSse(url(fx.s1), fx.owner.cookie)
  connections.push(ok)
  expect(ok.status).toBe(200)
  expect(ok.headers.get("content-type")).toContain("text/event-stream")
  expect(ok.headers.get("cache-control")).toContain("no-cache")
  const ready = await ok.waitFor((frame) => frame.event === "ready", 5_000)
  expect(ready.event).toBe("ready")
  expect(ok.frames[0]?.event).toBe("ready")
  ok.close()
}, 20_000)

// 2 ----------------------------------------------------------------------
test("fan-out: an event created, updated and deleted through A is announced on B with the origin", async () => {
  const watcher = await stream(b, fx.owner, fx.s1)

  const created = fx.origin()
  const eventId = await createEvent(a, fx.owner, fx.sharedCalendar, {
    origin: created,
  })
  const frame = await watcher.waitFor(changeFrom(created, "events"), FANOUT_MS)
  expect(change(frame).origin).toBe(created)

  const updated = fx.origin()
  const put = await call(a, fx.owner, "PUT", `/api/spaces/events/${eventId}`, {
    space: fx.s1,
    origin: updated,
    body: eventBody(fx.sharedCalendar, "Renamed"),
  })
  expect(put.status).toBe(200)
  await watcher.waitFor(changeFrom(updated, "events"), FANOUT_MS)

  const deleted = fx.origin()
  const del = await call(
    a,
    fx.owner,
    "DELETE",
    `/api/spaces/events/${eventId}`,
    {
      space: fx.s1,
      origin: deleted,
    }
  )
  expect(del.status).toBe(200)
  await watcher.waitFor(changeFrom(deleted, "events"), FANOUT_MS)
  watcher.close()
}, 20_000)

// 3 ----------------------------------------------------------------------
test("calendars: create, rename and delete through A announce `calendars` on B", async () => {
  const watcher = await stream(b, fx.member, fx.s1)

  const createdOrigin = fx.origin()
  const created = await call(a, fx.owner, "POST", "/api/spaces/calendars", {
    space: fx.s1,
    origin: createdOrigin,
    body: { name: "Realtime cal", color: "teal", visibility: "space" },
  })
  expect(created.status).toBe(200)
  const calendarId = stringAt(created.json, "calendar", "id")
  await watcher.waitFor(changeFrom(createdOrigin, "calendars"), FANOUT_MS)

  const renamedOrigin = fx.origin()
  const renamed = await call(
    a,
    fx.owner,
    "PATCH",
    `/api/spaces/calendars/${calendarId}`,
    { space: fx.s1, origin: renamedOrigin, body: { name: "Renamed cal" } }
  )
  expect(renamed.status).toBe(200)
  await watcher.waitFor(changeFrom(renamedOrigin, "calendars"), FANOUT_MS)

  const deletedOrigin = fx.origin()
  const deleted = await call(
    a,
    fx.owner,
    "DELETE",
    `/api/spaces/calendars/${calendarId}`,
    { space: fx.s1, origin: deletedOrigin }
  )
  expect(deleted.status).toBe(200)
  await watcher.waitFor(changeFrom(deletedOrigin, "calendars"), FANOUT_MS)
  watcher.close()
}, 20_000)

// 4 ----------------------------------------------------------------------
test("isolation: a stream of space S2 hears nothing of S1, but is alive for S2", async () => {
  const outsider = await stream(b, fx.other, fx.s2)

  const s1Origin = fx.origin()
  await createEvent(a, fx.owner, fx.sharedCalendar, { origin: s1Origin })

  // Nothing from S1 within the window...
  const quiet = await outsider.stays((frame) => frame.event !== "ready", 1_500)
  expect(quiet).toBe(true)

  // ...and a control change in S2 proves the stream is not just dead.
  const s2Origin = fx.origin()
  const res = await call(a, fx.other, "POST", "/api/spaces/events", {
    space: fx.s2,
    origin: s2Origin,
    body: eventBody(fx.s2Calendar, "S2 event"),
  })
  expect(res.status).toBe(200)
  await outsider.waitFor(changeFrom(s2Origin, "events"), FANOUT_MS)
  expect(outsider.frames.some((frame) => frame.raw.includes(s1Origin))).toBe(
    false
  )
  outsider.close()
}, 20_000)

// 5 ----------------------------------------------------------------------
test("no data leak: change frames carry only topics, at and origin, private calendars included", async () => {
  const ownerStream = await stream(b, fx.owner, fx.s1)
  const memberStream = await stream(b, fx.member, fx.s1)

  const secretTitle = `SECRET-TITLE-${fx.prefix}`
  const secretDescription = `SECRET-DESCRIPTION-${fx.prefix}`
  const origin = fx.origin()
  const eventId = await createEvent(a, fx.owner, fx.privateCalendar, {
    origin,
    title: secretTitle,
    description: secretDescription,
  })

  for (const watcher of [ownerStream, memberStream]) {
    const frame = await watcher.waitFor(changeFrom(origin, "events"), FANOUT_MS)
    // strictObject: any extra key fails the parse.
    const data = change(frame)
    expect(Object.keys(data).toSorted()).toEqual(["at", "origin", "topics"])
    for (const secret of [
      secretTitle,
      secretDescription,
      eventId,
      fx.privateCalendar,
      fx.owner.userId,
    ]) {
      expect(frame.raw).not.toContain(secret)
    }
  }

  // A private calendar being created and deleted leaks nothing either.
  const calendarOrigin = fx.origin()
  const privateName = `SECRET-CAL-${fx.prefix}`
  const calendar = await call(a, fx.owner, "POST", "/api/spaces/calendars", {
    space: fx.s1,
    origin: calendarOrigin,
    body: { name: privateName, color: "green", visibility: "private" },
  })
  expect(calendar.status).toBe(200)
  const calendarId = stringAt(calendar.json, "calendar", "id")
  await memberStream.waitFor(changeFrom(calendarOrigin, "calendars"), FANOUT_MS)
  const deleteOrigin = fx.origin()
  await call(a, fx.owner, "DELETE", `/api/spaces/calendars/${calendarId}`, {
    space: fx.s1,
    origin: deleteOrigin,
  })
  await memberStream.waitFor(changeFrom(deleteOrigin, "calendars"), FANOUT_MS)

  for (const frame of memberStream.frames) {
    expect(frame.raw).not.toContain(privateName)
    expect(frame.raw).not.toContain(calendarId)
    if (frame.event === "change") change(frame)
  }
  ownerStream.close()
  memberStream.close()
}, 20_000)

// 6 ----------------------------------------------------------------------
test("revoke: removing a member sends `revoked` and closes their stream; the owner's stays open", async () => {
  const removed = await fx.addMember(fx.s1, "member")
  const removedStream = await stream(b, removed, fx.s1)
  const ownerStream = await stream(b, fx.owner, fx.s1)
  const memberStream = await stream(a, fx.member, fx.s1)

  const origin = fx.origin()
  const res = await call(
    a,
    fx.owner,
    "DELETE",
    `/api/spaces/members/${removed.memberIds.get(fx.s1)}`,
    { space: fx.s1, origin }
  )
  expect(res.status).toBe(200)

  await removedStream.waitFor((frame) => frame.event === "revoked", FANOUT_MS)
  expect(await removedStream.waitClosed(2_000)).toBe(true)

  // The owner is told the member list changed and keeps the stream.
  await ownerStream.waitFor(changeFrom(origin, "space"), FANOUT_MS)
  expect(ownerStream.isClosed()).toBe(false)
  expect(ownerStream.frames.some((frame) => frame.event === "revoked")).toBe(
    false
  )
  // Another member (on another process) is untouched too.
  await memberStream.waitFor(changeFrom(origin, "space"), FANOUT_MS)
  expect(memberStream.isClosed()).toBe(false)

  // The removed person cannot come back with the same session.
  const retry = await connectSse(
    `${b.base}/api/spaces/realtime?space=${fx.s1}`,
    removed.cookie
  )
  expect(retry.status).not.toBe(200)

  ownerStream.close()
  memberStream.close()
}, 30_000)

// 7 ----------------------------------------------------------------------
test("resync: killing B's LISTEN backend makes its streams resync, and changes still arrive", async () => {
  const watcher = await stream(b, fx.owner, fx.s1)

  const backends = await listenBackendsOf(b.pid)
  expect(backends.length).toBeGreaterThan(0)
  await terminateBackends(backends)

  await watcher.waitFor((frame) => frame.event === "resync", 20_000)

  const origin = fx.origin()
  await createEvent(a, fx.owner, fx.sharedCalendar, { origin })
  await watcher.waitFor(changeFrom(origin, "events"), 5_000)

  // The listener is back on a fresh backend.
  expect((await listenBackendsOf(b.pid)).length).toBeGreaterThan(0)
  watcher.close()
}, 40_000)

// 8 ----------------------------------------------------------------------
test("idle: a stream outlives Bun's 10 s idle timeout and still receives changes", async () => {
  const watcher = await stream(b, fx.owner, fx.s1)

  // 12 s with no traffic: past the default idleTimeout, before the 25 s ping.
  expect(await watcher.waitClosed(12_000)).toBe(false)

  const origin = fx.origin()
  await createEvent(a, fx.owner, fx.sharedCalendar, { origin })
  await watcher.waitFor(changeFrom(origin, "events"), FANOUT_MS)
  expect(watcher.isClosed()).toBe(false)
  watcher.close()
}, 30_000)

// 9 ----------------------------------------------------------------------
// MAX_STREAMS is a constant (realtime/constants.ts) with no env override, so
// a 503 cannot be provoked without opening 1000 streams. Skipped on purpose.
test.skip("capacity: the stream over the cap gets 503 (MAX_STREAMS is not configurable)", () => {})

// 10 ---------------------------------------------------------------------
test("every change frame seen during the run is exactly topics, at and origin", () => {
  let seen = 0
  for (const connection of connections) {
    for (const frame of connection.frames) {
      if (frame.event !== "change") continue
      change(frame)
      seen += 1
    }
  }
  expect(seen).toBeGreaterThan(5)
})
