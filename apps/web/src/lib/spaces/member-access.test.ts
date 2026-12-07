import { expect, test } from "bun:test"
import type { MemberAccess } from "api/spaces-shared"

import {
  PERMISSION_GROUPS,
  REASON_ALL_CALENDARS,
  REASON_CALENDAR,
  REASON_PERMISSION,
  accessSummary,
  applyPreset,
  changeBlocker,
  customDetail,
  holdsFullAccess,
  levelOf,
  outranks,
  presetKeyOf,
  withAllCalendars,
  withCalendarLevel,
  withPermission,
  type CalendarRef,
  type Viewer,
} from "./member-access"

const CALENDARS: CalendarRef[] = [
  { id: "a", name: "Geral", color: "blue", kind: "standard" },
  { id: "b", name: "Prazos", color: "rose", kind: "standard" },
  { id: "h", name: "Feriados", color: "stone", kind: "holidays" },
]

const owner: Viewer = {
  isOwner: true,
  permissions: applyPreset("full").permissions,
  calendarAccess: { restricted: false, levels: {} },
}

const manager: Viewer = {
  isOwner: false,
  permissions: { member: ["update"], invitation: ["create"] },
  calendarAccess: { restricted: false, levels: {} },
}

const restrictedManager: Viewer = {
  ...manager,
  calendarAccess: { restricted: true, levels: { a: "write", b: "read" } },
}

test("every catalog action shows up in exactly one group", () => {
  const keys = PERMISSION_GROUPS.flatMap((group) =>
    group.items.map((item) => item.key)
  )
  expect(new Set(keys).size).toBe(keys.length)
  expect(keys).toContain("member.update")
  expect(keys).toContain("audit.read")
  expect(keys.length).toBe(11)
})

test("presets read back as themselves, anything else is custom", () => {
  expect(presetKeyOf(applyPreset("basic"))).toBe("basic")
  expect(presetKeyOf(applyPreset("full"))).toBe("full")

  const one = withPermission(applyPreset("basic"), "event.update", true)
  expect(presetKeyOf(one)).toBe("custom")
  expect(presetKeyOf(withPermission(one, "event.update", false))).toBe("basic")

  const listed = withAllCalendars(applyPreset("full"), CALENDARS, false)
  expect(presetKeyOf(listed)).toBe("custom")
})

test("the summary of a custom access names what is custom, once", () => {
  const access = withCalendarLevel(
    withPermission(
      withPermission(applyPreset("basic"), "event.update", true),
      "audit.read",
      true
    ),
    "a",
    "read"
  )
  expect(customDetail(access, CALENDARS)).toBe("2 permissões · 1 calendário")
  expect(accessSummary(access, CALENDARS)).toBe(
    "Personalizado · 2 permissões · 1 calendário"
  )
  expect(accessSummary(applyPreset("full"), CALENDARS)).toBe("Acesso total")

  const none = withCalendarLevel(
    withAllCalendars(applyPreset("basic"), CALENDARS, false),
    "a",
    "hidden"
  )
  const empty: MemberAccess = {
    permissions: {},
    calendarAccess: { restricted: true, levels: {} },
  }
  expect(customDetail(empty, CALENDARS)).toBe(
    "Sem permissões · Nenhum calendário"
  )
  expect(customDetail(none, CALENDARS)).toBe("Sem permissões · 2 calendários")
  expect(
    customDetail(
      withPermission(applyPreset("basic"), "audit.read", true),
      CALENDARS
    )
  ).toBe("1 permissão")
})

test("turning all calendars off starts from what is reached now", () => {
  const listed = withAllCalendars(applyPreset("basic"), CALENDARS, false)
  expect(listed.calendarAccess.restricted).toBe(true)
  expect(levelOf(listed, CALENDARS[0])).toBe("write")
  expect(levelOf(listed, CALENDARS[2])).toBe("read")

  const hidden = withCalendarLevel(listed, "b", "hidden")
  expect(levelOf(hidden, CALENDARS[1])).toBe("hidden")
  expect(withAllCalendars(hidden, CALENDARS, true).calendarAccess).toEqual({
    restricted: false,
    levels: {},
  })
})

test("managing calendars reaches them all and drops the list", () => {
  const listed = withAllCalendars(applyPreset("basic"), CALENDARS, false)
  const manages = withPermission(listed, "calendar.create", true)
  expect(manages.calendarAccess).toEqual({ restricted: false, levels: {} })
  expect(levelOf(manages, CALENDARS[1])).toBe("write")
})

test("the owner may change anything", () => {
  expect(
    changeBlocker(owner, CALENDARS, applyPreset("basic"), applyPreset("full"))
  ).toBeNull()
})

test("a manager only grants and removes what they hold", () => {
  const basic = applyPreset("basic")
  expect(
    changeBlocker(
      manager,
      CALENDARS,
      basic,
      withPermission(basic, "invitation.create", true)
    )
  ).toBeNull()
  expect(
    changeBlocker(
      manager,
      CALENDARS,
      basic,
      withPermission(basic, "event.delete", true)
    )
  ).toBe(REASON_PERMISSION)

  const full = applyPreset("full")
  // Removing what they lack is blocked too.
  expect(
    changeBlocker(
      manager,
      CALENDARS,
      full,
      withPermission(full, "event.delete", false)
    )
  ).toBe(REASON_PERMISSION)
  expect(changeBlocker(manager, CALENDARS, full, basic)).toBe(REASON_PERMISSION)
  expect(changeBlocker(manager, CALENDARS, basic, full)).toBe(REASON_PERMISSION)
})

test("only someone who reaches every calendar switches all and a list", () => {
  const basic = applyPreset("basic")
  const listed = withAllCalendars(basic, CALENDARS, false)
  expect(changeBlocker(manager, CALENDARS, basic, listed)).toBeNull()
  expect(changeBlocker(restrictedManager, CALENDARS, basic, listed)).toBe(
    REASON_ALL_CALENDARS
  )
  expect(changeBlocker(restrictedManager, CALENDARS, listed, basic)).toBe(
    REASON_ALL_CALENDARS
  )
})

test("a calendar level moves only within the viewer's own", () => {
  const listed = withAllCalendars(applyPreset("basic"), CALENDARS, false)
  const down = withCalendarLevel(listed, "b", "read")
  // The viewer only reads "b": cannot touch a member who writes there.
  expect(changeBlocker(restrictedManager, CALENDARS, listed, down)).toBe(
    REASON_CALENDAR
  )

  const small = withCalendarLevel(
    withCalendarLevel(listed, "a", "read"),
    "b",
    "hidden"
  )
  const up = withCalendarLevel(small, "b", "read")
  expect(changeBlocker(restrictedManager, CALENDARS, small, up)).toBeNull()
  const tooMuch = withCalendarLevel(small, "b", "write")
  expect(changeBlocker(restrictedManager, CALENDARS, small, tooMuch)).toBe(
    REASON_CALENDAR
  )
})

test("removing needs at least the access of the person removed", () => {
  expect(outranks(owner, applyPreset("full"))).toBe(true)
  expect(outranks(manager, applyPreset("basic"))).toBe(true)
  expect(outranks(manager, applyPreset("full"))).toBe(false)
  expect(
    outranks(
      manager,
      withPermission(applyPreset("basic"), "member.update", true)
    )
  ).toBe(true)

  const listed = withCalendarLevel(
    withAllCalendars(applyPreset("basic"), CALENDARS, false),
    "b",
    "write"
  )
  expect(outranks(restrictedManager, applyPreset("basic"))).toBe(false)
  expect(outranks(restrictedManager, listed)).toBe(false)
  expect(
    outranks(restrictedManager, {
      permissions: {},
      calendarAccess: { restricted: true, levels: { a: "read", b: "read" } },
    })
  ).toBe(true)
})

test("only full access hands out the Acesso total preset", () => {
  expect(holdsFullAccess(owner)).toBe(true)
  expect(holdsFullAccess(manager)).toBe(false)
  expect(
    holdsFullAccess({
      isOwner: false,
      permissions: applyPreset("full").permissions,
      calendarAccess: { restricted: false, levels: {} },
    })
  ).toBe(true)
})
