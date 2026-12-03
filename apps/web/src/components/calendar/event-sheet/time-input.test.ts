import { describe, expect, test } from "bun:test"

import {
  maskTimeInput,
  parseTimeInput,
} from "@/components/calendar/event-sheet/time-input"

describe("maskTimeInput", () => {
  test.each([
    ["930", "09:30"],
    ["0930", "09:30"],
    ["1", "1"],
    ["14", "14"],
    ["145", "14:5"],
    ["1460", "14:0"],
    ["9:30", "09:30"],
    ["9", "09"],
    ["25", "2"],
    ["2", "2"],
    ["09:", "09"],
    ["093", "09:3"],
    ["123456", "12:34"],
    ["1:30", "01:30"],
    ["1:", "01"],
    ["0:3", "00:3"],
    ["1h30", "01:30"],
    ["13:0", "13:0"],
    ["abc", ""],
    ["", ""],
  ])("%j -> %j", (raw, expected) => {
    expect(maskTimeInput(raw)).toBe(expected)
  })
})

test("typing a one-digit hour then a colon keeps the hour", () => {
  let field = ""
  for (const key of "1:30") field = maskTimeInput(field + key)
  expect(field).toBe("01:30")
})

describe("parseTimeInput", () => {
  test("reads one minute digit as the tens", () => {
    expect(parseTimeInput("09:3")).toBe(9 * 60 + 30)
    expect(parseTimeInput("14:5")).toBe(14 * 60 + 50)
    expect(parseTimeInput("9:6")).toBeNull()
  })

  test("keeps the accepted shapes", () => {
    expect(parseTimeInput("930")).toBe(570)
    expect(parseTimeInput("9h30")).toBe(570)
    expect(parseTimeInput("21h")).toBe(21 * 60)
    expect(parseTimeInput("14")).toBe(14 * 60)
    expect(parseTimeInput("09:30")).toBe(570)
    expect(parseTimeInput("24:00")).toBeNull()
  })
})
