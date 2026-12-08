import { describe, expect, test } from "bun:test"

import {
  templateAuditCalendars,
  type TemplateCalendar,
} from "../calendar/templates-routes"
import { ApiError } from "../http/errors"
import type { Executor } from "../spaces/db"
import { decodeCursor, encodeCursor } from "./list"
import { recordAudit } from "./record"

describe("audit cursor", () => {
  test("round-trips the time and id", () => {
    const at = new Date("2026-03-04T05:06:07.089Z")
    const cursor = encodeCursor({ at, id: "abc-123" })
    expect(cursor).toMatch(/^[A-Za-z0-9_-]+$/)
    expect(decodeCursor(cursor)).toEqual({ at, id: "abc-123" })
  })

  test("rejects anything it did not issue", () => {
    const bad = [
      "",
      "not a cursor",
      Buffer.from("nodate|id").toString("base64url"),
      Buffer.from("2026-03-04T05:06:07.089Z").toString("base64url"),
      Buffer.from("2026-03-04T05:06:07.089Z|a|b").toString("base64url"),
      Buffer.from("2026-03-04|id").toString("base64url"),
    ]
    for (const value of bad) {
      expect(() => decodeCursor(value)).toThrow(ApiError)
    }
  })
})

const shared = (id: string): TemplateCalendar => ({
  id,
  name: id,
  color: "blue",
  visibility: "space",
  ownerId: null,
})

/** The entry's stored scope, read back the way `visibleToViewer` does. */
async function scopeOf(calendars: TemplateCalendar[]) {
  let stored: { calendarIds: string[] } | undefined
  const executor = {
    insert: () => ({
      values: (row: { calendarIds: string[] }) => {
        stored = row
        return Promise.resolve()
      },
    }),
  }
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a stub that keeps the row
  await recordAudit(executor as unknown as Executor, {
    organizationId: "org",
    actor: null,
    action: "template.update",
    calendars,
  })
  return stored?.calendarIds ?? []
}

// `audit_log.calendar_ids <@ <the viewer's calendars>`
const sees = (calendarIds: string[], allowed: string[]) =>
  calendarIds.every((id) => allowed.includes(id))

describe("template audit scope", () => {
  test("hides a template.update from a viewer restricted from either calendar it names", async () => {
    const moved = await scopeOf(
      templateAuditCalendars(shared("x"), shared("y"), shared("x"), null)
    )
    expect(moved.toSorted()).toEqual(["x", "y"])
    expect(sees(moved, ["y"])).toBe(false)
    expect(sees(moved, ["x"])).toBe(false)
    expect(sees(moved, ["x", "y"])).toBe(true)

    const other = await scopeOf(templateAuditCalendars(shared("y")))
    expect(sees(other, ["y"])).toBe(true)
  })
})
