import { describe, expect, test } from "bun:test"

import { describeEventStatus } from "./event-status"

const at = (hour: number, minute = 0, second = 0) =>
  new Date(2026, 11, 5, hour, minute, second)
const timed = (start: Date, end: Date) => ({ allDay: false, start, end })

describe("describeEventStatus", () => {
  const event = timed(at(14), at(15))

  test("before it starts", () => {
    expect(describeEventStatus(event, at(13, 45))).toBe("Começa em 15 min")
    expect(describeEventStatus(event, at(12, 0))).toBe("Começa em 2 h")
  })

  test("a started minute still counts down, never reads 0 min", () => {
    expect(describeEventStatus(event, at(13, 59, 30))).toBe("Começa em 1 min")
  })

  test("while it runs", () => {
    expect(describeEventStatus(event, at(14, 0))).toBe("Agora · termina em 1 h")
    expect(describeEventStatus(event, at(14, 20))).toBe(
      "Agora · termina em 40 min"
    )
  })

  test("after it ends", () => {
    expect(describeEventStatus(event, at(15, 0))).toBe("Terminou agora")
    expect(describeEventStatus(event, at(15, 10))).toBe("Terminou há 10 min")
    expect(describeEventStatus(event, at(17, 0))).toBe("Terminou há 2 h")
  })

  test("only within twelve hours", () => {
    expect(describeEventStatus(event, at(2, 0))).toBe("Começa em 12 h")
    expect(describeEventStatus(event, at(1, 59))).toBeNull()
    const morning = timed(at(8), at(9))
    expect(describeEventStatus(morning, at(21, 0))).toBe("Terminou há 12 h")
    expect(describeEventStatus(morning, at(21, 1))).toBeNull()
  })

  test("never for all-day events", () => {
    const allDay = { allDay: true, start: at(0), end: at(23, 59) }
    expect(describeEventStatus(allDay, at(12))).toBeNull()
  })
})
