import { describe, expect, test } from "bun:test"

import { freshnessOf, outdatedLabel } from "./freshness"

const loaded = {
  isError: false,
  isPaused: false,
  isPlaceholderData: false,
  data: [],
  dataUpdatedAt: new Date(2026, 11, 29, 11, 38).getTime(),
}

describe("freshnessOf", () => {
  test("a request that worked, or is still on its way, says nothing", () => {
    expect(freshnessOf(loaded)).toEqual({ kind: "fresh" })
    expect(freshnessOf({ ...loaded, data: undefined })).toEqual({
      kind: "fresh",
    })
  })

  test("a failure keeps the time of the data on screen", () => {
    const outdated = { kind: "outdated", since: new Date(2026, 11, 29, 11, 38) }
    expect(freshnessOf({ ...loaded, isError: true })).toEqual(outdated)
    expect(freshnessOf({ ...loaded, isPaused: true })).toEqual(outdated)
  })

  test("a period never loaded is missing, even with another one's data", () => {
    expect(freshnessOf({ ...loaded, isError: true, data: undefined })).toEqual({
      kind: "missing",
    })
    expect(
      freshnessOf({ ...loaded, isPaused: true, isPlaceholderData: true })
    ).toEqual({ kind: "missing" })
  })
})

test("the label names the day only when it was not today", () => {
  const now = new Date(2026, 11, 29, 15, 0)
  expect(outdatedLabel(new Date(2026, 11, 29, 11, 38), now)).toBe(
    "Sem atualizar desde 11:38"
  )
  expect(outdatedLabel(new Date(2026, 11, 28, 9, 5), now)).toBe(
    "Sem atualizar desde 28/12, 09:05"
  )
})
