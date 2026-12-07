import { describe, expect, test } from "bun:test"

import { createEventsGate, createVisibleCache } from "@/lib/calendar/queries"
import type { Calendar, CalendarEvent } from "@/lib/calendar/types"

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

describe("createEventsGate", () => {
  test("runs the first request at once and the others after it settles", async () => {
    const gate = createEventsGate(1000)
    const order: string[] = []
    const first = gate(async () => {
      await sleep(10)
      order.push("first")
    })
    const second = gate(async () => {
      order.push("second")
    })
    await Promise.all([first, second])
    expect(order).toEqual(["first", "second"])
  })

  test("a failed first request still lets the others go", async () => {
    const gate = createEventsGate(1000)
    const first = gate(() => Promise.reject(new Error("boom")))
    const second = gate(() => Promise.resolve("ok"))
    await expect(first).rejects.toThrow("boom")
    expect(await second).toBe("ok")
  })

  test("a stalled first request releases the others after the bound", async () => {
    const gate = createEventsGate(30)
    void gate(() => new Promise<void>(() => {}))
    const started = Date.now()
    const second = await gate(() => Promise.resolve("later"))
    expect(second).toBe("later")
    expect(Date.now() - started).toBeGreaterThanOrEqual(25)
  })

  test("an aborted waiter does not run", async () => {
    const gate = createEventsGate(30)
    void gate(() => new Promise<void>(() => {}))
    const controller = new AbortController()
    const waiting = gate(() => Promise.resolve("ran"), controller.signal)
    controller.abort()
    await expect(waiting).rejects.toBeDefined()
  })
})

const calendar = (id: string): Calendar => ({
  id,
  name: id,
  color: "blue",
  visibility: "shared",
  kind: "standard",
  isMine: true,
  hidden: false,
  canEdit: true,
  canDelete: true,
  access: "edit",
})
const event = (id: string): CalendarEvent => ({
  id,
  eventId: id,
  calendarId: "c",
  title: id,
  description: null,
  allDay: false,
  links: [],
  start: new Date(0),
  end: new Date(1),
  createdBy: null,
  canEdit: true,
  canDelete: true,
  series: null,
})

describe("createVisibleCache", () => {
  test("reuses the object for the same event and calendar", () => {
    const toVisible = createVisibleCache()
    const a = event("a")
    const cal = calendar("c")
    const first = toVisible(a, cal)
    expect(first).toEqual({ ...a, calendar: cal })
    expect(toVisible(a, cal)).toBe(first)
  })

  test("makes a new one when the event or the calendar object changes", () => {
    const toVisible = createVisibleCache()
    const a = event("a")
    const cal = calendar("c")
    const first = toVisible(a, cal)
    const otherCal = calendar("c")
    const second = toVisible(a, otherCal)
    expect(second).not.toBe(first)
    expect(second.calendar).toBe(otherCal)
    expect(toVisible(event("a"), cal)).not.toBe(first)
  })
})
