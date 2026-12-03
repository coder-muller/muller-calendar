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
    ["abc", ""],
    ["", ""],
  ])("%j -> %j", (raw, expected) => {
    expect(maskTimeInput(raw)).toBe(expected)
  })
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
