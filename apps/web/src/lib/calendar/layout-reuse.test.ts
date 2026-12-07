import { describe, expect, test } from "bun:test"

import { layoutDay, reuseOverflow, reusePlacements } from "./layout"

const day = new Date(2026, 5, 10)
const at = (hour: number, minutes = 0) => new Date(2026, 5, 10, hour, minutes)

function item(id: string, from: number, to: number) {
  return { id, start: at(from), end: at(to) }
}

describe("reusePlacements", () => {
  const a = item("a", 9, 10)
  const b = item("b", 11, 12)

  test("returns the previous array when nothing changed", () => {
    const first = layoutDay([a, b], day).placements
    const second = layoutDay([a, b], day).placements
    expect(second).not.toBe(first)
    expect(reusePlacements(first, second)).toBe(first)
  })

  test("keeps unchanged placements and takes the changed ones", () => {
    const first = layoutDay([a, b], day).placements
    const moved = item("b", 13, 14)
    const next = reusePlacements(first, layoutDay([a, moved], day).placements)
    expect(next).not.toBe(first)
    expect(next.find((p) => p.item.id === "a")).toBe(
      first.find((p) => p.item.id === "a")
    )
    expect(next.find((p) => p.item.id === "b")?.item).toBe(moved)
  })

  test("a new object for the same event is a change", () => {
    const first = layoutDay([a], day).placements
    const clone = { ...a }
    const next = reusePlacements(first, layoutDay([clone], day).placements)
    expect(next[0]?.item).toBe(clone)
  })

  test("overflow keeps identity while equal", () => {
    const first = [{ top: 60, height: 30, count: 2 }]
    expect(reuseOverflow(first, [{ top: 60, height: 30, count: 2 }])).toBe(
      first
    )
    expect(reuseOverflow(first, [{ top: 60, height: 30, count: 3 }])).not.toBe(
      first
    )
  })
})
