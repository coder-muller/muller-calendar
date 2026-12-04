import { describe, expect, test } from "bun:test"

import { ApiError } from "../http/errors"
import {
  calendarAccessCovers,
  planCalendarAccess,
  resolveCalendarAccess,
  type CalendarAccess,
} from "./role-access"
import type { CalendarAccessLevel } from "./shared"

const roles = new Map([
  ["plain", { id: "r1", permissions: {} }],
  ["tight", { id: "r2", permissions: {} }],
  ["tight2", { id: "r3", permissions: {} }],
  ["boss", { id: "r4", permissions: { calendar: ["update" as const] } }],
])
const restrictedRoleIds = new Set(["r2", "r3", "r4"])
const grants = new Map<string, Map<string, CalendarAccessLevel>>([
  [
    "r2",
    new Map<string, CalendarAccessLevel>([
      ["a", "read"],
      ["b", "write"],
    ]),
  ],
  ["r3", new Map<string, CalendarAccessLevel>([["a", "write"]])],
])

const resolve = (roleKeys: string[], isOwner = false) =>
  resolveCalendarAccess({ isOwner, roleKeys, roles, restrictedRoleIds, grants })

const restricted = (levels: Record<string, CalendarAccessLevel>) =>
  ({ full: false, levels: new Map(Object.entries(levels)) }) as CalendarAccess

describe("resolveCalendarAccess", () => {
  test("the owner and unrestricted roles reach everything", () => {
    expect(resolve([], true)).toEqual({ full: true })
    expect(resolve(["plain"])).toEqual({ full: true })
  })

  test("a role that manages calendars is full even when stored restricted", () => {
    expect(resolve(["boss"])).toEqual({ full: true })
    expect(resolve(["tight", "boss"])).toEqual({ full: true })
  })

  test("a restricted role reaches only its grants", () => {
    expect(resolve(["tight"])).toEqual(restricted({ a: "read", b: "write" }))
  })

  test("several roles take the best level per calendar", () => {
    expect(resolve(["tight", "tight2"])).toEqual(
      restricted({ a: "write", b: "write" })
    )
    expect(resolve(["tight", "plain"])).toEqual({ full: true })
  })

  test("a role that no longer exists grants nothing", () => {
    expect(resolve(["gone"])).toEqual(restricted({}))
    expect(resolve(["gone", "tight"])).toEqual(
      restricted({ a: "read", b: "write" })
    )
    expect(resolve([])).toEqual(restricted({}))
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

describe("planCalendarAccess", () => {
  const visible = [
    { id: "a", kind: "standard" },
    { id: "h", kind: "holidays" },
  ]
  const plan = (
    actor: CalendarAccess,
    next: { restricted: boolean; levels: Record<string, CalendarAccessLevel> },
    currentlyRestricted = true
  ) => planCalendarAccess({ actor, visible, next, currentlyRestricted })

  test("a full actor replaces every grant, ignoring unknown calendars", () => {
    const result = plan(
      { full: true },
      { restricted: true, levels: { a: "write", h: "write", zzz: "write" } }
    )
    expect(result.restricted).toBe(true)
    expect(result.replace).toEqual(["a", "h"])
    // Holidays can only be read.
    expect(result.grants).toEqual(
      new Map([
        ["a", "write"],
        ["h", "read"],
      ])
    )
  })

  test("unrestricting clears every stored grant", () => {
    expect(plan({ full: true }, { restricted: false, levels: {} })).toEqual({
      restricted: false,
      replace: "all",
      grants: new Map(),
    })
  })

  test("nobody grants more than they have", () => {
    const actor = restricted({ a: "read", h: "read" })
    expect(() =>
      plan(actor, { restricted: true, levels: { a: "write" } })
    ).toThrow(ApiError)
    expect(
      plan(actor, { restricted: true, levels: { a: "read", h: "write" } })
        .grants
    ).toEqual(
      new Map([
        ["a", "read"],
        ["h", "read"],
      ])
    )
  })

  test("only full access may make a role unrestricted", () => {
    const actor = restricted({ a: "write" })
    expect(() => plan(actor, { restricted: false, levels: {} })).toThrow(
      ApiError
    )
    // Already unrestricted: saving it again changes nothing.
    expect(
      plan(actor, { restricted: false, levels: {} }, false).restricted
    ).toBe(false)
  })

  test("calendars the actor cannot see are left alone", () => {
    const actor = restricted({ a: "write" })
    const result = planCalendarAccess({
      actor,
      visible: [{ id: "a", kind: "standard" }],
      next: { restricted: true, levels: { a: "read", hidden: "write" } },
      currentlyRestricted: true,
    })
    expect(result.replace).toEqual(["a"])
    expect(result.grants).toEqual(new Map([["a", "read"]]))
  })
})
