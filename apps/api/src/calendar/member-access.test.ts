import { describe, expect, test } from "bun:test"

import { ApiError } from "../http/errors"
import {
  ACCESS_PRESETS,
  ALL_PERMISSIONS,
  type MemberAccess,
  type PermissionMap,
} from "../spaces/shared"
import {
  assertCanTouch,
  calendarAccessCovers,
  calendarAccessToWire,
  holdsFullAccess,
  planMemberAccess,
  resolveCalendarAccess,
  type AccessHolder,
  type CalendarAccess,
} from "./member-access"
import type { CalendarAccessLevel } from "./shared"

const restricted = (levels: Record<string, CalendarAccessLevel>) =>
  ({ full: false, levels: new Map(Object.entries(levels)) }) as CalendarAccess

const stored = (
  permissions: PermissionMap,
  levels?: Record<string, CalendarAccessLevel>
): MemberAccess => ({
  permissions,
  calendarAccess: levels
    ? { restricted: true, levels }
    : { restricted: false, levels: {} },
})

const resolve = (access: MemberAccess, isOwner = false) =>
  resolveCalendarAccess({ isOwner, ...access })

describe("resolveCalendarAccess", () => {
  test("the owner and unrestricted members reach everything", () => {
    expect(resolve(stored({}, { a: "read" }), true)).toEqual({ full: true })
    expect(resolve(stored({}))).toEqual({ full: true })
  })

  test("anyone with a calendar permission is full even when stored restricted", () => {
    expect(resolve(stored({ calendar: ["update"] }, { a: "read" }))).toEqual({
      full: true,
    })
    expect(resolve(stored({ calendar: ["create"] }, {}))).toEqual({
      full: true,
    })
  })

  test("a restricted member reaches only what was granted", () => {
    expect(
      resolve(stored({ audit: ["read"] }, { a: "read", b: "write" }))
    ).toEqual(restricted({ a: "read", b: "write" }))
  })

  test("restricted with nothing granted reaches nothing", () => {
    expect(resolve(stored({}, {}))).toEqual(restricted({}))
  })

  test("a level the database should not hold is ignored", () => {
    const access: MemberAccess = {
      permissions: {},
      calendarAccess: {
        restricted: true,
        // @ts-expect-error -- a value outside the check constraint
        levels: { a: "admin", b: "read" },
      },
    }
    expect(resolve(access)).toEqual(restricted({ b: "read" }))
  })
})

describe("calendarAccessToWire", () => {
  test("full reads as unrestricted, a list as restricted with sorted levels", () => {
    expect(calendarAccessToWire({ full: true })).toEqual({
      restricted: false,
      levels: {},
    })
    expect(
      Object.keys(
        calendarAccessToWire(restricted({ b: "read", a: "write" })).levels
      )
    ).toEqual(["a", "b"])
  })
})

describe("calendarAccessCovers", () => {
  test("full access covers everything; only full covers full", () => {
    expect(calendarAccessCovers({ full: true }, { full: true })).toBe(true)
    expect(
      calendarAccessCovers({ full: true }, restricted({ a: "write" }))
    ).toBe(true)
    expect(
      calendarAccessCovers(restricted({ a: "write" }), { full: true })
    ).toBe(false)
  })

  test("each calendar needs at least the level", () => {
    const actor = restricted({ a: "write", b: "read" })
    expect(
      calendarAccessCovers(actor, restricted({ a: "read", b: "read" }))
    ).toBe(true)
    expect(calendarAccessCovers(actor, restricted({ b: "write" }))).toBe(false)
    expect(calendarAccessCovers(actor, restricted({ c: "read" }))).toBe(false)
    expect(calendarAccessCovers(actor, restricted({}))).toBe(true)
  })
})

const owner: AccessHolder = {
  permissions: ALL_PERMISSIONS,
  calendarAccess: { full: true },
}
const manager = (
  permissions: PermissionMap,
  calendarAccess: CalendarAccess = { full: true }
): AccessHolder => ({ permissions, calendarAccess })

describe("holdsFullAccess", () => {
  test("needs every permission and every calendar", () => {
    expect(holdsFullAccess(owner)).toBe(true)
    expect(holdsFullAccess(manager({ ...ALL_PERMISSIONS, audit: [] }))).toBe(
      false
    )
    expect(
      holdsFullAccess({
        permissions: ALL_PERMISSIONS,
        calendarAccess: restricted({ a: "write" }),
      })
    ).toBe(false)
  })
})

/** The error code a call throws, or null when it does not throw. */
function codeOf(run: () => unknown) {
  try {
    run()
  } catch (error) {
    return error instanceof ApiError ? error.code : "other"
  }
  return null
}

describe("planMemberAccess", () => {
  const shared = [
    { id: "a", kind: "standard" },
    { id: "b", kind: "standard" },
    { id: "h", kind: "holidays" },
  ]
  const plan = (
    actor: AccessHolder,
    before: MemberAccess,
    next: MemberAccess
  ) => planMemberAccess({ actor, shared, before, next })

  test("the owner can set anything; unknown permission keys are dropped", () => {
    const next = {
      permissions: {
        audit: ["read"],
        // @ts-expect-error -- unknown resource from a stale client
        ac: ["create"],
      },
      calendarAccess: { restricted: false, levels: {} },
    } satisfies MemberAccess
    expect(plan(owner, ACCESS_PRESETS.basic, next).permissions).toEqual({
      audit: ["read"],
    })
  })

  test("adding a permission the actor lacks is refused", () => {
    const actor = manager({ member: ["update"] })
    expect(
      codeOf(() =>
        plan(actor, ACCESS_PRESETS.basic, stored({ audit: ["read"] }))
      )
    ).toBe("PERMISSION_NOT_GRANTABLE")
    expect(
      plan(actor, ACCESS_PRESETS.basic, stored({ member: ["update"] }))
        .permissions
    ).toEqual({ member: ["update"] })
  })

  test("removing a permission the actor lacks is refused too", () => {
    const actor = manager({ member: ["update"] })
    expect(
      codeOf(() =>
        plan(actor, stored({ audit: ["read"] }), ACCESS_PRESETS.basic)
      )
    ).toBe("PERMISSION_NOT_GRANTABLE")
  })

  test("what stays the same needs nothing from the actor", () => {
    const actor = manager({ member: ["update"] })
    const before = stored({ member: ["update"], audit: ["read"] })
    const result = plan(
      actor,
      before,
      stored({ member: ["update"], audit: ["read"], invitation: [] })
    )
    expect(result.permissions).toEqual({
      member: ["update"],
      audit: ["read"],
    })
    // Dropping `audit.read` is a change, and the actor lacks it.
    expect(
      codeOf(() => plan(actor, before, stored({ member: ["update"] })))
    ).toBe("PERMISSION_NOT_GRANTABLE")
  })

  test("a calendar permission makes the member unrestricted and clears the list", () => {
    const result = plan(
      owner,
      ACCESS_PRESETS.basic,
      stored({ calendar: ["create"] }, { a: "read" })
    )
    expect(result.calendarAccess).toEqual({ restricted: false, levels: {} })
  })

  test("calendar levels: only shared calendars, holidays capped at read", () => {
    const result = plan(
      owner,
      ACCESS_PRESETS.basic,
      stored({}, { a: "write", h: "write", zzz: "write" })
    )
    expect(result.calendarAccess).toEqual({
      restricted: true,
      levels: { a: "write", h: "read" },
    })
  })

  test("every calendar level change must be covered by the actor", () => {
    const actor = manager(
      { member: ["update"] },
      restricted({ a: "write", b: "read" })
    )
    const before = stored({}, { a: "read" })
    // Raising a to write: covered.
    expect(
      plan(actor, before, stored({}, { a: "write" })).calendarAccess.levels
    ).toEqual({ a: "write" })
    // Granting b at write: the actor only reads b.
    expect(
      codeOf(() => plan(actor, before, stored({}, { a: "read", b: "write" })))
    ).toBe("PERMISSION_NOT_GRANTABLE")
    // Granting b at read: covered.
    expect(
      plan(actor, before, stored({}, { a: "read", b: "read" })).calendarAccess
        .levels
    ).toEqual({ a: "read", b: "read" })
    // A calendar the actor cannot reach (h) is ignored, never granted.
    expect(
      plan(actor, before, stored({}, { a: "read", h: "read" })).calendarAccess
        .levels
    ).toEqual({ a: "read" })
  })

  test("lowering a level the actor does not fully hold is refused", () => {
    const actor = manager({ member: ["update"] }, restricted({ a: "read" }))
    expect(
      codeOf(() =>
        plan(actor, stored({}, { a: "write" }), stored({}, { a: "read" }))
      )
    ).toBe("PERMISSION_NOT_GRANTABLE")
  })

  test("calendars the actor cannot see keep their stored level", () => {
    const actor = manager({ member: ["update"] }, restricted({ a: "write" }))
    const result = plan(
      actor,
      stored({}, { a: "read", b: "write" }),
      // The editor never saw b, so it sends nothing for it (or a lie).
      stored({}, { a: "write", b: "read" })
    )
    expect(result.calendarAccess.levels).toEqual({ a: "write", b: "write" })
  })

  test("switching between every calendar and a list needs full access", () => {
    const actor = manager({ member: ["update"] }, restricted({ a: "write" }))
    expect(
      codeOf(() =>
        plan(actor, ACCESS_PRESETS.basic, stored({}, { a: "write" }))
      )
    ).toBe("PERMISSION_NOT_GRANTABLE")
    expect(
      codeOf(() =>
        plan(actor, stored({}, { a: "write" }), ACCESS_PRESETS.basic)
      )
    ).toBe("PERMISSION_NOT_GRANTABLE")
    const full = manager({ member: ["update"] })
    expect(
      plan(full, ACCESS_PRESETS.basic, stored({}, { a: "write" }))
        .calendarAccess.restricted
    ).toBe(true)
    expect(
      plan(full, stored({}, { a: "write" }), ACCESS_PRESETS.basic)
        .calendarAccess.restricted
    ).toBe(false)
  })

  test("a restricted save with no change by a restricted actor passes", () => {
    const actor = manager({ member: ["update"] }, restricted({ a: "read" }))
    const before = stored({ audit: [] }, { a: "write", b: "read" })
    expect(plan(actor, before, before).calendarAccess.levels).toEqual({
      a: "write",
      b: "read",
    })
  })
})

describe("assertCanTouch", () => {
  test("refuses someone who holds a permission the actor lacks", () => {
    const actor = manager({ member: ["delete"] })
    expect(
      codeOf(() => assertCanTouch(actor, stored({ audit: ["read"] })))
    ).toBe("PERMISSION_NOT_GRANTABLE")
    expect(
      codeOf(() => assertCanTouch(actor, stored({ member: ["delete"] })))
    ).toBeNull()
  })

  test("refuses someone who reaches calendars the actor does not", () => {
    const actor = manager({ member: ["delete"] }, restricted({ a: "write" }))
    expect(codeOf(() => assertCanTouch(actor, ACCESS_PRESETS.basic))).toBe(
      "PERMISSION_NOT_GRANTABLE"
    )
    expect(
      codeOf(() => assertCanTouch(actor, stored({}, { a: "read" })))
    ).toBeNull()
    expect(codeOf(() => assertCanTouch(actor, stored({}, { b: "read" })))).toBe(
      "PERMISSION_NOT_GRANTABLE"
    )
  })

  test("a holder of everything touches anyone", () => {
    expect(codeOf(() => assertCanTouch(owner, ACCESS_PRESETS.full))).toBeNull()
  })
})
