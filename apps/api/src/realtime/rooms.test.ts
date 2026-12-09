import { afterEach, describe, expect, test } from "bun:test"

import { MAX_STREAMS, MAX_STREAMS_PER_USER } from "./constants"
import { backoffDelay } from "./listener"
import {
  dispatch,
  isAtCapacity,
  isUserAtCapacity,
  resyncAll,
  subscribe,
  subscribeAdmin,
  type AdminEvent,
  type RoomEvent,
} from "./rooms"

const releases: (() => void)[] = []

function join(spaceId: string, userId: string) {
  const events: RoomEvent[] = []
  const release = subscribe(spaceId, userId, (event) => events.push(event))
  if (!release) throw new Error("full")
  releases.push(release)
  return { events, release }
}

afterEach(() => {
  for (const release of releases.splice(0)) release()
})

describe("rooms", () => {
  test("a change reaches only the streams of its space", () => {
    const a = join("space-a", "u1")
    const b = join("space-b", "u1")
    dispatch(
      {
        kind: "change",
        spaceId: "space-a",
        topics: ["events"],
        origin: "tab",
        actorId: "u1",
      },
      42
    )
    expect(a.events).toEqual([
      { type: "change", topics: ["events"], at: 42, origin: "tab" },
    ])
    expect(b.events).toEqual([])
  })

  test("a targeted change reaches only that person's streams", () => {
    const mine = join("space-a", "u1")
    const mineToo = join("space-a", "u1")
    const other = join("space-a", "u2")
    dispatch(
      { kind: "change", spaceId: "space-a", topics: ["events"], userId: "u1" },
      7
    )
    expect(mine.events).toHaveLength(1)
    expect(mineToo.events).toHaveLength(1)
    expect(other.events).toEqual([])
  })

  test("the origin is echoed to the actor's streams only", () => {
    const actor = join("space-a", "u1")
    const actorTab = join("space-a", "u1")
    const other = join("space-a", "u2")
    dispatch(
      {
        kind: "change",
        spaceId: "space-a",
        topics: ["events"],
        origin: "forged-tab-id",
        actorId: "u1",
      },
      1
    )
    expect(actor.events).toEqual([
      { type: "change", topics: ["events"], at: 1, origin: "forged-tab-id" },
    ])
    expect(actorTab.events[0]).toMatchObject({ origin: "forged-tab-id" })
    expect(other.events).toEqual([
      { type: "change", topics: ["events"], at: 1, origin: undefined },
    ])
  })

  test("a change without an actor never carries an origin", () => {
    const a = join("space-a", "u1")
    dispatch(
      {
        kind: "change",
        spaceId: "space-a",
        topics: ["space"],
        origin: "tab-12345",
      },
      1
    )
    expect(a.events[0]).toMatchObject({ origin: undefined })
  })

  test("revoke closes one person, or everyone without a user", () => {
    const one = join("space-a", "u1")
    const two = join("space-a", "u2")
    dispatch({ kind: "revoke", spaceId: "space-a", userId: "u1" })
    expect(one.events).toEqual([{ type: "revoked" }])
    expect(two.events).toEqual([])
    dispatch({ kind: "revoke", spaceId: "space-a" })
    expect(two.events).toEqual([{ type: "revoked" }])
  })

  test("pings and unknown spaces are ignored; resync reaches everyone", () => {
    const a = join("space-a", "u1")
    const b = join("space-b", "u2")
    dispatch({ kind: "ping" })
    dispatch({ kind: "change", spaceId: "nowhere", topics: ["space"] })
    expect(a.events).toEqual([])
    resyncAll()
    expect(a.events).toEqual([{ type: "resync" }])
    expect(b.events).toEqual([{ type: "resync" }])
  })

  test("a released stream hears nothing, and releasing twice is safe", () => {
    const a = join("space-a", "u1")
    a.release()
    a.release()
    dispatch({ kind: "change", spaceId: "space-a", topics: ["space"] })
    expect(a.events).toEqual([])
  })

  test("a throwing subscriber does not block the others", () => {
    releases.push(
      subscribe("space-a", "u1", () => {
        throw new Error("dead")
      }) ?? (() => {})
    )
    const ok = join("space-a", "u2")
    dispatch({ kind: "change", spaceId: "space-a", topics: ["space"] })
    expect(ok.events).toHaveLength(1)
  })

  test("refuses streams past the cap and frees the slot on release", () => {
    for (let i = 0; i < MAX_STREAMS; i += 1) join("space-cap", `u${i}`)
    expect(isAtCapacity()).toBe(true)
    expect(subscribe("space-cap", "late", () => {})).toBeNull()
    releases.pop()?.()
    expect(isAtCapacity()).toBe(false)
  })
})

describe("per-user cap", () => {
  test("refuses a person's streams past the cap and frees slots on release", () => {
    for (let i = 0; i < MAX_STREAMS_PER_USER; i += 1) join("space-u", "heavy")
    expect(isUserAtCapacity("heavy")).toBe(true)
    expect(isUserAtCapacity("light")).toBe(false)
    expect(subscribe("space-u", "heavy", () => {})).toBeNull()
    // Another person, and another space for the same person, still count.
    expect(subscribe("space-v", "heavy", () => {})).toBeNull()
    join("space-u", "light")
    releases.shift()?.()
    expect(isUserAtCapacity("heavy")).toBe(false)
    join("space-u", "heavy")
  })
})

describe("backoffDelay", () => {
  test("grows, jitters and caps", () => {
    expect(backoffDelay(0, 0)).toBe(500)
    expect(backoffDelay(0, 1)).toBe(1000)
    expect(backoffDelay(3, 1)).toBe(8000)
    expect(backoffDelay(20, 1)).toBe(30_000)
    expect(backoffDelay(20, 0)).toBe(15_000)
  })
})

describe("admin activity streams", () => {
  test("hear that any space changed, but nothing about which or who", () => {
    const events: AdminEvent[] = []
    const release = subscribeAdmin("admin", (event) => events.push(event))
    if (!release) throw new Error("full")
    releases.push(release)

    dispatch({
      kind: "change",
      spaceId: "space-without-streams",
      topics: ["events"],
      actorId: "u1",
      origin: "tab-origin-1",
      userId: "u1",
    })
    dispatch({ kind: "revoke", spaceId: "space-a", userId: "u1" })
    dispatch({ kind: "ping" })

    expect(events).toEqual([{ type: "activity" }])
  })

  test("are told to refetch when the listener reconnects", () => {
    const events: AdminEvent[] = []
    const release = subscribeAdmin("admin", (event) => events.push(event))
    if (!release) throw new Error("full")
    releases.push(release)

    resyncAll()
    expect(events).toEqual([{ type: "resync" }])
  })

  test("count against the per-person limit like any stream", () => {
    for (let i = 0; i < MAX_STREAMS_PER_USER; i++) {
      const release = subscribeAdmin("admin", () => {})
      if (!release) throw new Error("full too early")
      releases.push(release)
    }
    expect(subscribeAdmin("admin", () => {})).toBeNull()
    expect(subscribe("space-a", "admin", () => {})).toBeNull()
  })
})
