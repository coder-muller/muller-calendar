/**
 * Realtime integration suite: real API processes, real Postgres, real SSE.
 *
 * Run (needs the local database from the root .env; not part of `bun test`):
 *
 *   bun run --cwd apps/api test:realtime
 *
 * It spawns two API processes (A and B), creates fixtures under a unique
 * `rt…` prefix through direct inserts, drives mutations through the real
 * HTTP API, and deletes everything it created afterwards. The ~40 s idle
 * scenario makes the whole run take about a minute.
 */
/* oxlint-disable eslint/no-await-in-loop -- steps of a scenario run in order */
import { afterAll, beforeAll, expect, test } from "bun:test"
import { eq } from "drizzle-orm"
import { z } from "zod"

import {
  loadOneMemberAccess,
  writeMemberAccess,
} from "../calendar/member-access"
import { getDb } from "../db"
import { memberAccess, memberCalendarAccess, members } from "../db/schema"
import { transferOwnership } from "../spaces/ownership"
import { ACCESS_PRESETS } from "../spaces/shared"

import {
  call,
  cleanupFixtures,
  createFixtures,
  listenBackendsOf,
  startApi,
  stringAt,
  terminateBackends,
  type Actor,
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

/** Any change frame announcing `topic`, whoever made it. */
const changeOn = (topic: string) => (frame: SseFrame) =>
  frame.event === "change" &&
  changeData.safeParse(frame.data).data?.topics.some((t) => t === topic) ===
    true

/** A shared-space event change: the control that proves a stream is alive. */
async function sharedControl(api: ApiProcess, watcher: SseConnection) {
  const mark = watcher.frames.length
  await createEvent(api, fx.owner, fx.sharedCalendar)
  await watcher.waitFor(changeOn("events"), FANOUT_MS, mark)
}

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
  actor: Actor,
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
  expect(ok.headers.get("cache-control")).toContain("no-store")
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
  // Another person's tab origin is never echoed to them.
  let mark = watcher.frames.length

  const createdOrigin = fx.origin()
  const created = await call(a, fx.owner, "POST", "/api/spaces/calendars", {
    space: fx.s1,
    origin: createdOrigin,
    body: { name: "Realtime cal", color: "teal", visibility: "space" },
  })
  expect(created.status).toBe(200)
  const calendarId = stringAt(created.json, "calendar", "id")
  const createdFrame = await watcher.waitFor(
    changeOn("calendars"),
    FANOUT_MS,
    mark
  )
  expect(change(createdFrame).origin).toBeNull()
  mark = watcher.frames.length

  const renamedOrigin = fx.origin()
  const renamed = await call(
    a,
    fx.owner,
    "PATCH",
    `/api/spaces/calendars/${calendarId}`,
    { space: fx.s1, origin: renamedOrigin, body: { name: "Renamed cal" } }
  )
  expect(renamed.status).toBe(200)
  await watcher.waitFor(changeOn("calendars"), FANOUT_MS, mark)
  mark = watcher.frames.length

  const deletedOrigin = fx.origin()
  const deleted = await call(
    a,
    fx.owner,
    "DELETE",
    `/api/spaces/calendars/${calendarId}`,
    { space: fx.s1, origin: deletedOrigin }
  )
  expect(deleted.status).toBe(200)
  await watcher.waitFor(changeOn("calendars"), FANOUT_MS, mark)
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
test("privacy: private calendar and event changes reach only the owner's streams", async () => {
  const ownerStream = await stream(b, fx.owner, fx.s1)
  const ownerOtherProcess = await stream(a, fx.owner, fx.s1)
  const memberStream = await stream(b, fx.member, fx.s1)

  const secretTitle = `SECRET-TITLE-${fx.prefix}`
  const secretDescription = `SECRET-DESCRIPTION-${fx.prefix}`
  const origin = fx.origin()
  const eventId = await createEvent(a, fx.owner, fx.privateCalendar, {
    origin,
    title: secretTitle,
    description: secretDescription,
  })

  // Both of the owner's streams hear it, with only topics, at and origin.
  for (const watcher of [ownerStream, ownerOtherProcess]) {
    const frame = await watcher.waitFor(changeFrom(origin, "events"), FANOUT_MS)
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

  const privateName = `SECRET-CAL-${fx.prefix}`
  const calendar = await call(a, fx.owner, "POST", "/api/spaces/calendars", {
    space: fx.s1,
    origin: fx.origin(),
    body: { name: privateName, color: "green", visibility: "private" },
  })
  expect(calendar.status).toBe(200)
  const calendarId = stringAt(calendar.json, "calendar", "id")

  // Update, move and delete of events and the calendar, all private.
  const put = await call(a, fx.owner, "PUT", `/api/spaces/events/${eventId}`, {
    space: fx.s1,
    origin: fx.origin(),
    body: eventBody(calendarId, "Moved within private"),
  })
  expect(put.status).toBe(200)
  const patch = await call(
    a,
    fx.owner,
    "PATCH",
    `/api/spaces/calendars/${calendarId}`,
    { space: fx.s1, origin: fx.origin(), body: { name: "Still secret" } }
  )
  expect(patch.status).toBe(200)
  const delEvent = await call(
    a,
    fx.owner,
    "DELETE",
    `/api/spaces/events/${eventId}`,
    { space: fx.s1, origin: fx.origin() }
  )
  expect(delEvent.status).toBe(200)
  const delCalendar = await call(
    a,
    fx.owner,
    "DELETE",
    `/api/spaces/calendars/${calendarId}`,
    { space: fx.s1, origin: fx.origin() }
  )
  expect(delCalendar.status).toBe(200)

  // The owner heard the whole sequence (1 create + 5 more writes)...
  await ownerStream.waitFor(
    (frame) =>
      ownerStream.frames.filter((f) => f.event === "change").length >= 6 &&
      frame.event === "change",
    FANOUT_MS
  )
  // ...and the member nothing, while a control shared change still arrives.
  expect(memberStream.frames.some((frame) => frame.event === "change")).toBe(
    false
  )
  await sharedControl(a, memberStream)
  for (const frame of memberStream.frames) {
    expect(frame.raw).not.toContain(privateName)
    expect(frame.raw).not.toContain(calendarId)
    expect(frame.raw).not.toContain(secretTitle)
  }
  ownerStream.close()
  ownerOtherProcess.close()
  memberStream.close()
}, 30_000)

// 5b ---------------------------------------------------------------------
test("privacy: moving an event between a private and a shared calendar is announced to the space", async () => {
  const memberStream = await stream(b, fx.member, fx.s1)
  const eventId = await createEvent(a, fx.owner, fx.privateCalendar)
  await Bun.sleep(300)
  const mark = memberStream.frames.length
  const res = await call(a, fx.owner, "PUT", `/api/spaces/events/${eventId}`, {
    space: fx.s1,
    origin: fx.origin(),
    body: eventBody(fx.sharedCalendar, "Now shared"),
  })
  expect(res.status).toBe(200)
  await memberStream.waitFor(changeOn("events"), FANOUT_MS, mark)
  memberStream.close()
}, 20_000)

// 5c ---------------------------------------------------------------------
test("hidden toggle: only the actor's streams hear it, for shared calendars too", async () => {
  const actorTab = await stream(b, fx.owner, fx.s1)
  const actorOther = await stream(a, fx.owner, fx.s1)
  const memberStream = await stream(b, fx.member, fx.s1)

  const origin = fx.origin()
  const res = await call(
    a,
    fx.owner,
    "PUT",
    `/api/spaces/calendars/${fx.sharedCalendar}/hidden`,
    { space: fx.s1, origin, body: { hidden: true } }
  )
  expect(res.status).toBe(200)
  // The actor's other tab hears it, with the origin to recognize its own.
  await actorOther.waitFor(changeFrom(origin, "calendars"), FANOUT_MS)
  await actorTab.waitFor(changeFrom(origin, "calendars"), FANOUT_MS)
  await sharedControl(a, memberStream)
  expect(memberStream.frames.some(changeOn("calendars"))).toBe(false)

  await call(
    a,
    fx.owner,
    "PUT",
    `/api/spaces/calendars/${fx.sharedCalendar}/hidden`,
    { space: fx.s1, body: { hidden: false } }
  )
  actorTab.close()
  actorOther.close()
  memberStream.close()
}, 20_000)

// 5d ---------------------------------------------------------------------
test("origin: echoed to the actor's other tab, blank for other people", async () => {
  const actorTab = await stream(b, fx.owner, fx.s1)
  const memberStream = await stream(b, fx.member, fx.s1)

  const origin = fx.origin()
  await createEvent(a, fx.owner, fx.sharedCalendar, { origin })
  await actorTab.waitFor(changeFrom(origin, "events"), FANOUT_MS)
  const seen = await memberStream.waitFor(changeOn("events"), FANOUT_MS)
  expect(change(seen).origin).toBeNull()
  expect(memberStream.frames.some((f) => f.raw.includes(origin))).toBe(false)
  actorTab.close()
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
  await memberStream.waitFor(changeOn("space"), FANOUT_MS)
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

// 6b ---------------------------------------------------------------------
const NO_CALENDAR_LIMIT = { restricted: false, levels: {} }

const access = (permissions: object, calendarAccess = NO_CALENDAR_LIMIT) => ({
  permissions,
  calendarAccess,
})

test("access: a saved access reaches the member's streams and the privilege rule holds over HTTP", async () => {
  const manager = await fx.addMember(fx.s1, "member")
  const target = await fx.addMember(fx.s1, "member")
  // Someone from another space, to be invited and to accept.
  const joiner = await fx.addMember(fx.s2, "member")
  const managerId = manager.memberIds.get(fx.s1)
  const targetId = target.memberIds.get(fx.s1)
  const ownerId = fx.owner.memberIds.get(fx.s1)
  const put = (actor: typeof manager, id: string | undefined, body: unknown) =>
    call(a, actor, "PUT", `/api/spaces/members/${id}/access`, {
      space: fx.s1,
      body,
    })

  // Nobody without member.update changes anyone's access.
  expect((await put(manager, targetId, access({}))).status).toBe(403)

  // The owner lets the manager change access, but only holding member.update.
  const watcher = await stream(b, target, fx.s1)
  const mark = watcher.frames.length
  const given = await put(
    fx.owner,
    managerId,
    access({ member: ["update"], audit: ["read"] })
  )
  expect(given.status).toBe(200)
  const me = await call(a, manager, "GET", "/api/spaces/current", {
    space: fx.s1,
  })
  expect(me.json).toMatchObject({
    me: {
      isOwner: false,
      permissions: { member: ["update"], audit: ["read"] },
      calendarAccess: { restricted: false },
    },
  })

  // The manager hands out what they hold, and the member's stream hears it.
  const granted = await put(manager, targetId, access({ audit: ["read"] }))
  expect(granted.status).toBe(200)
  await watcher.waitFor(changeOn("space"), FANOUT_MS, mark)

  // ...but not what they lack, nor what the target holds above them.
  const tooMuch = await put(
    manager,
    targetId,
    access({ audit: ["read"], event: ["delete"] })
  )
  expect(tooMuch.status).toBe(403)
  expect(tooMuch.json).toMatchObject({ code: "PERMISSION_NOT_GRANTABLE" })
  await put(fx.owner, targetId, access({ event: ["delete"] }))
  const removeAbove = await put(manager, targetId, access({}))
  expect(removeAbove.status).toBe(403)
  expect(removeAbove.json).toMatchObject({ code: "PERMISSION_NOT_GRANTABLE" })

  // Not themselves, not the owner.
  const self = await put(manager, managerId, access({}))
  expect(self.status).toBe(400)
  expect(self.json).toMatchObject({ code: "CANNOT_EDIT_SELF" })
  const owner = await put(manager, ownerId, access({}))
  expect(owner.status).toBe(400)
  expect(owner.json).toMatchObject({ code: "CANNOT_EDIT_OWNER" })

  // Restricted calendars: a list the manager reaches is fine, one they do not is not.
  const limited = await put(
    fx.owner,
    targetId,
    access({}, { restricted: true, levels: { [fx.sharedCalendar]: "read" } })
  )
  expect(limited.status).toBe(200)
  const listing = await call(a, fx.owner, "GET", "/api/spaces/members", {
    space: fx.s1,
  })
  expect(listing.json).toMatchObject({
    members: expect.arrayContaining([
      expect.objectContaining({
        id: targetId,
        access: {
          permissions: {},
          calendarAccess: {
            restricted: true,
            levels: { [fx.sharedCalendar]: "read" },
          },
        },
      }),
    ]),
  })
  // better-auth lets any "member" reach its space update, so our hook must
  // gate it on the member's own permission.
  const rename = (actor: Actor) =>
    call(a, actor, "POST", "/api/auth/organization/update", {
      body: { organizationId: fx.s1, data: { name: `Renamed ${fx.prefix}` } },
      headers: { origin: new URL(process.env.BETTER_AUTH_URL ?? "").origin },
    })
  expect((await rename(manager)).status).toBe(403)
  await put(
    fx.owner,
    managerId,
    access({ member: ["update"], audit: ["read"], organization: ["update"] })
  )
  expect((await rename(manager)).status).toBe(200)

  // Inviting needs invitation.create; "full" also needs every permission.
  const invitePath = "/api/spaces/invitations"
  const inviteBody = (preset: string) => ({
    emails: [joiner.email],
    preset,
  })
  const noInvite = await call(a, manager, "POST", invitePath, {
    space: fx.s1,
    body: inviteBody("basic"),
  })
  expect(noInvite.status).toBe(403)
  await put(
    fx.owner,
    managerId,
    access({ member: ["update"], audit: ["read"], invitation: ["create"] })
  )
  const fullInvite = await call(a, manager, "POST", invitePath, {
    space: fx.s1,
    body: inviteBody("full"),
  })
  expect(fullInvite.status).toBe(403)
  expect(fullInvite.json).toMatchObject({ code: "PERMISSION_NOT_GRANTABLE" })

  // The owner invites with full access; accepting stores exactly that.
  const sent = await call(a, fx.owner, "POST", invitePath, {
    space: fx.s1,
    body: inviteBody("full"),
  })
  expect(sent.status).toBe(200)
  const invitationId = stringAt(sent.json, "results", "0", "invitationId")
  const listed = await call(a, fx.owner, "GET", "/api/spaces/members", {
    space: fx.s1,
  })
  expect(listed.json).toMatchObject({
    invitations: [{ id: invitationId, preset: "full" }],
  })
  const accepted = await call(
    a,
    joiner,
    "POST",
    "/api/auth/organization/accept-invitation",
    {
      body: { invitationId },
      headers: { origin: new URL(process.env.BETTER_AUTH_URL ?? "").origin },
    }
  )
  expect(accepted.status).toBe(200)
  const after = await call(a, fx.owner, "GET", "/api/spaces/members", {
    space: fx.s1,
  })
  expect(after.json).toMatchObject({
    members: expect.arrayContaining([
      expect.objectContaining({
        userId: joiner.userId,
        isOwner: false,
        access: {
          permissions: expect.objectContaining({
            member: ["update", "delete"],
          }),
          calendarAccess: { restricted: false, levels: {} },
        },
      }),
    ]),
  })

  watcher.close()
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
test("idle: a stream outlives Bun's 10 s idle timeout, pings by name and still receives changes", async () => {
  const watcher = await stream(b, fx.owner, fx.s1)

  // 12 s with no traffic: past the default idleTimeout, before the 25 s ping.
  expect(await watcher.waitClosed(12_000)).toBe(false)
  // The named heartbeat (not an SSE comment) arrives at 25 s.
  const ping = await watcher.waitFor((frame) => frame.event === "ping", 20_000)
  expect(ping.raw).toBe("{}")
  expect(watcher.comments).toEqual([])

  const origin = fx.origin()
  await createEvent(a, fx.owner, fx.sharedCalendar, { origin })
  await watcher.waitFor(changeFrom(origin, "events"), FANOUT_MS)
  expect(watcher.isClosed()).toBe(false)
  watcher.close()
}, 50_000)

// 9 ----------------------------------------------------------------------
// The per-process MAX_STREAMS (1000) is a constant with no env override, so
// only the per-person cap is provoked here.
test("capacity: a person's 11th stream in one process gets 503 REALTIME_FULL", async () => {
  const heavy = await fx.addMember(fx.s1, "member")
  const open: SseConnection[] = []
  for (let i = 0; i < 10; i += 1) open.push(await stream(b, heavy, fx.s1))

  const refused = await connectSse(
    `${b.base}/api/spaces/realtime?space=${encodeURIComponent(fx.s1)}`,
    heavy.cookie
  )
  expect(refused.status).toBe(503)
  expect(refused.headers.get("retry-after")).toBe("30")

  // Another process has its own count, and releasing frees a slot.
  const elsewhere = await stream(a, heavy, fx.s1)
  elsewhere.close()
  open.pop()?.close()
  await Bun.sleep(300)
  const again = await stream(b, heavy, fx.s1)
  again.close()
  for (const connection of open) connection.close()
}, 30_000)

// 12 ---------------------------------------------------------------------
test("transfer: with `full` the previous owner stays a member with everything, and the new owner keeps no stored access", async () => {
  const heir = await fx.addMember(fx.s2, "member")
  const heirId = heir.memberIds.get(fx.s2) ?? ""
  const previousId = fx.other.memberIds.get(fx.s2) ?? ""
  const db = getDb()
  // The heir had a restricted access, which must not outlive becoming owner.
  await db.transaction((tx) =>
    writeMemberAccess(tx, fx.s2, heirId, {
      permissions: { audit: ["read"] },
      calendarAccess: {
        restricted: true,
        levels: { [fx.s2Calendar]: "read" },
      },
    })
  )

  await db.transaction((tx) =>
    transferOwnership(tx, {
      organizationId: fx.s2,
      currentUserId: fx.other.userId,
      actor: { id: fx.other.userId, name: "Realtime other" },
      targetMemberId: heirId,
      after: { type: "full" },
    })
  )

  const rows = await db
    .select({ id: members.id, role: members.role })
    .from(members)
    .where(eq(members.organizationId, fx.s2))
  expect(
    Object.fromEntries(rows.map((row) => [row.id, row.role]))
  ).toMatchObject({ [heirId]: "owner", [previousId]: "member" })
  expect(await loadOneMemberAccess(db, fx.s2, previousId)).toEqual(
    ACCESS_PRESETS.full
  )
  expect(await loadOneMemberAccess(db, fx.s2, heirId)).toEqual(
    ACCESS_PRESETS.basic
  )
  expect(
    await db.$count(
      memberCalendarAccess,
      eq(memberCalendarAccess.memberId, heirId)
    )
  ).toBe(0)
  expect(await db.$count(memberAccess, eq(memberAccess.memberId, heirId))).toBe(
    0
  )

  // The new owner holds everything, whatever is stored.
  const me = await call(a, heir, "GET", "/api/spaces/current", { space: fx.s2 })
  expect(me.json).toMatchObject({
    me: { isOwner: true, calendarAccess: { restricted: false } },
  })
})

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
