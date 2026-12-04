import { describe, expect, test } from "bun:test"

import type { RolePermissions } from "../spaces/shared"
import {
  calendarLevel,
  canCreateCalendar,
  canCreateEventIn,
  canDeleteCalendar,
  canDeleteEvent,
  canEditCalendar,
  canEditEvent,
  canSeeCalendar,
  type CalendarRow,
} from "./access"
import type { CalendarAccess } from "./role-access"

const me = (
  permissions: RolePermissions = {},
  access: CalendarAccess = { full: true }
) => ({
  userId: "me",
  permissions,
  access,
})

const restricted = (
  levels: Record<string, "write" | "read">
): CalendarAccess => ({
  full: false,
  levels: new Map(Object.entries(levels)),
})

const shared: CalendarRow = {
  id: "c1",
  visibility: "space",
  ownerId: null,
  createdBy: "other",
}
const mine: CalendarRow = {
  id: "c2",
  visibility: "private",
  ownerId: "me",
  createdBy: "me",
}
const theirs: CalendarRow = {
  id: "c3",
  visibility: "private",
  ownerId: "other",
  createdBy: "other",
}

describe("calendar access", () => {
  test("private calendars are seen only by their owner", () => {
    expect(canSeeCalendar(shared, me())).toBe(true)
    expect(canSeeCalendar(mine, me())).toBe(true)
    expect(canSeeCalendar(theirs, me())).toBe(false)
  })

  test("anyone creates a private calendar; shared needs the permission", () => {
    expect(canCreateCalendar("private", me())).toBe(true)
    expect(canCreateCalendar("space", me())).toBe(false)
    expect(canCreateCalendar("space", me({ calendar: ["create"] }))).toBe(true)
  })

  test("editing a shared calendar needs the permission, a private one does not", () => {
    expect(canEditCalendar(mine, me())).toBe(true)
    expect(canEditCalendar(shared, me())).toBe(false)
    expect(canEditCalendar(shared, me({ calendar: ["update"] }))).toBe(true)
  })

  test("the last shared calendar cannot be deleted", () => {
    const deleter = me({ calendar: ["delete"] })
    expect(canDeleteCalendar(shared, deleter, false)).toBe(true)
    expect(canDeleteCalendar(shared, deleter, true)).toBe(false)
    expect(canDeleteCalendar(shared, me(), false)).toBe(false)
    expect(canDeleteCalendar(mine, me(), true)).toBe(true)
  })
})

describe("event access", () => {
  test("the author edits and deletes in a shared calendar", () => {
    expect(canEditEvent(shared, { createdBy: "me" }, me())).toBe(true)
    expect(canDeleteEvent(shared, { createdBy: "me" }, me())).toBe(true)
  })

  test("others' events need the event permission", () => {
    const event = { createdBy: "other" }
    expect(canEditEvent(shared, event, me())).toBe(false)
    expect(canDeleteEvent(shared, event, me())).toBe(false)
    expect(canEditEvent(shared, event, me({ event: ["update"] }))).toBe(true)
    expect(canDeleteEvent(shared, event, me({ event: ["update"] }))).toBe(false)
    expect(canDeleteEvent(shared, event, me({ event: ["delete"] }))).toBe(true)
  })

  test("an event whose author is gone needs the permission", () => {
    expect(canEditEvent(shared, { createdBy: null }, me())).toBe(false)
  })

  test("in my private calendar I always may", () => {
    expect(canEditEvent(mine, { createdBy: "me" }, me())).toBe(true)
    expect(canDeleteEvent(mine, { createdBy: "me" }, me())).toBe(true)
  })
})

const holidays: CalendarRow = {
  id: "h1",
  visibility: "space",
  ownerId: null,
  createdBy: null,
  kind: "holidays",
}

describe("restricted calendar access", () => {
  const writer = me({}, restricted({ c1: "write" }))
  const reader = me({}, restricted({ c1: "read", h1: "write" }))
  const nothing = me({}, restricted({}))

  test("a shared calendar is seen only where a level exists", () => {
    expect(canSeeCalendar(shared, writer)).toBe(true)
    expect(canSeeCalendar(shared, nothing)).toBe(false)
    expect(canSeeCalendar({ ...shared, id: "c9" }, writer)).toBe(false)
  })

  test("private calendars ignore restrictions", () => {
    expect(calendarLevel(mine, nothing)).toBe("write")
    expect(canSeeCalendar(theirs, writer)).toBe(false)
    expect(canEditEvent(mine, { createdBy: "me" }, nothing)).toBe(true)
  })

  test("holidays reach at most read", () => {
    expect(calendarLevel(holidays, reader)).toBe("read")
    expect(canCreateEventIn(holidays, me())).toBe(false)
  })

  test("creating needs write on the calendar", () => {
    expect(canCreateEventIn(shared, writer)).toBe(true)
    expect(canCreateEventIn(shared, reader)).toBe(false)
    expect(canCreateEventIn(shared, nothing)).toBe(false)
    expect(canCreateEventIn(mine, nothing)).toBe(true)
    expect(canCreateEventIn(theirs, me())).toBe(false)
  })

  test("read-only is read-only, even for the author or event permission", () => {
    const perms: RolePermissions = { event: ["update", "delete"] }
    const author = me(perms, restricted({ c1: "read" }))
    expect(canEditEvent(shared, { createdBy: "me" }, author)).toBe(false)
    expect(canDeleteEvent(shared, { createdBy: "me" }, author)).toBe(false)
    const writes = me(perms, restricted({ c1: "write" }))
    expect(canEditEvent(shared, { createdBy: "other" }, writes)).toBe(true)
    expect(canDeleteEvent(shared, { createdBy: "other" }, writes)).toBe(true)
    expect(canEditEvent(shared, { createdBy: "other" }, nothing)).toBe(false)
  })
})
