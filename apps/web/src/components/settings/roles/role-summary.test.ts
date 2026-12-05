import { describe, expect, test } from "bun:test"

import { PERMISSION_CATALOG } from "api/spaces-shared"

import {
  summarizeCalendarAccess,
  summarizePermissions,
} from "@/components/settings/roles/role-summary"
import type { RoleCalendar } from "@/lib/spaces/types"

const calendars: RoleCalendar[] = [
  {
    id: "a",
    name: "Agenda",
    color: "blue",
    kind: "standard",
    myAccess: "write",
  },
  {
    id: "b",
    name: "Equipe",
    color: "green",
    kind: "standard",
    myAccess: "write",
  },
  {
    id: "h",
    name: "Feriados",
    color: "rose",
    kind: "holidays",
    myAccess: "read",
  },
]

describe("summarizeCalendarAccess", () => {
  test("nothing visible", () => {
    expect(
      summarizeCalendarAccess(calendars, { restricted: true, levels: {} })
    ).toBe("Não vê nenhum calendário do espaço.")
  })

  test("reads and writes, plural", () => {
    expect(
      summarizeCalendarAccess(calendars, {
        restricted: true,
        levels: { a: "write", b: "read" },
      })
    ).toBe("Vê 2 de 3 calendários e cria eventos em 1.")
  })

  test("read only", () => {
    expect(
      summarizeCalendarAccess(calendars, {
        restricted: true,
        levels: { b: "read", h: "read" },
      })
    ).toBe("Vê 2 de 3 calendários, sem criar eventos.")
  })

  test("a stored write on holidays counts as read", () => {
    expect(
      summarizeCalendarAccess(calendars, {
        restricted: true,
        levels: { h: "write" },
      })
    ).toBe("Vê 1 de 3 calendários, sem criar eventos.")
  })

  test("singular total", () => {
    expect(
      summarizeCalendarAccess([calendars[0]!], {
        restricted: true,
        levels: { a: "write" },
      })
    ).toBe("Vê 1 de 1 calendário e cria eventos em 1.")
  })
})

describe("summarizePermissions with calendars", () => {
  const open = { restricted: false, levels: {} }

  test("unrestricted adds nothing", () => {
    expect(
      summarizePermissions(
        { isOwner: false, permissions: {}, calendarAccess: open },
        []
      )
    ).toBe("Só acesso")
  })

  test("restricted, none or some", () => {
    expect(
      summarizePermissions(
        {
          isOwner: false,
          permissions: {},
          calendarAccess: { restricted: true, levels: {} },
        },
        []
      )
    ).toBe("Não vê calendários")
    expect(
      summarizePermissions(
        {
          isOwner: false,
          permissions: {},
          calendarAccess: { restricted: true, levels: { a: "read" } },
        },
        []
      )
    ).toBe("Vê 1 calendário")
  })

  test("the audit log is named", () => {
    const catalog = PERMISSION_CATALOG.filter(
      (entry) => entry.resource === "audit" || entry.resource === "organization"
    )
    expect(
      summarizePermissions(
        {
          isOwner: false,
          permissions: { audit: ["read"] },
          calendarAccess: open,
        },
        catalog
      )
    ).toBe("Vê a auditoria")
    expect(
      summarizePermissions(
        {
          isOwner: false,
          permissions: { organization: ["update"], audit: ["read"] },
          calendarAccess: open,
        },
        catalog
      )
    ).toBe("Pode tudo")
  })

  test("a calendar manager is never restricted", () => {
    expect(
      summarizePermissions(
        {
          isOwner: false,
          permissions: { calendar: ["create"] },
          calendarAccess: { restricted: true, levels: {} },
        },
        []
      )
    ).toBe("Só acesso")
  })
})
