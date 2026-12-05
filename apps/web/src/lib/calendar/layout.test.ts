import { describe, expect, test } from "bun:test"

import {
  isLaneItem,
  itemsOnDay,
  layoutDay,
  layoutLanes,
  layoutTimedDay,
} from "./layout"

const day = new Date(2026, 11, 3)

function byFirst(
  x: (string | number | undefined)[],
  y: (string | number | undefined)[]
) {
  return String(x[0]).localeCompare(String(y[0]))
}

function at(hours: number, minutes = 0, offsetDays = 0) {
  return new Date(2026, 11, 3 + offsetDays, hours, minutes)
}

function item(id: string, start: Date, end: Date, allDay = false) {
  return { id, start, end, allDay }
}

const visuallyOverlap = (
  a: { top: number; height: number },
  b: { top: number; height: number }
) => a.top < b.top + b.height && b.top < a.top + a.height
const footprintsIntersect = (
  a: { column: number; span: number },
  b: { column: number; span: number }
) => a.column < b.column + b.span && b.column < a.column + a.span

describe("layoutDay in a narrow column", () => {
  const four = [
    item("a", at(9), at(11)),
    item("b", at(9), at(11)),
    item("c", at(9, 30), at(10, 30)),
    item("d", at(10), at(12)),
  ]

  test("two overlapping events stay side by side, nothing is cut", () => {
    const { placements, overflow } = layoutDay(four.slice(0, 2), day, {
      narrow: true,
    })
    expect(overflow).toEqual([])
    expect(placements.map((p) => [p.column, p.columns, p.reserved])).toEqual([
      [0, 2, false],
      [1, 2, false],
    ])
    expect(placements.every((p) => p.narrow)).toBe(true)
  })

  test("a cluster over two columns keeps two and counts the rest", () => {
    const { placements, overflow } = layoutDay(four, day, { narrow: true })
    expect(placements).toHaveLength(2)
    expect(placements.every((p) => p.columns === 2 && p.reserved)).toBe(true)
    expect(overflow).toEqual([{ top: 540, height: 180, count: 2 }])
  })

  test("a wide column is untouched", () => {
    const { placements, overflow } = layoutDay(four, day)
    expect(placements).toHaveLength(4)
    expect(overflow).toEqual([])
  })

  test("a quiet cluster later in the day is not reserved", () => {
    const { placements } = layoutDay(
      [...four, item("e", at(15), at(16))],
      day,
      { narrow: true }
    )
    const last = placements.find((p) => p.item.id === "e")
    expect(last).toMatchObject({ columns: 1, reserved: false })
  })
})

describe("layoutTimedDay", () => {
  test("a lone event takes the full width", () => {
    const [placed] = layoutTimedDay([item("a", at(9), at(10))], day)
    expect(placed).toMatchObject({
      top: 540,
      height: 60,
      column: 0,
      columns: 1,
      span: 1,
    })
  })

  test("three overlapping events get three columns", () => {
    const placed = layoutTimedDay(
      [
        item("a", at(9), at(11)),
        item("b", at(9, 30), at(10, 30)),
        item("c", at(10), at(12)),
      ],
      day
    )
    const byId = Object.fromEntries(placed.map((p) => [p.item.id, p]))
    expect(byId.a?.column).toBe(0)
    expect(byId.b?.column).toBe(1)
    expect(byId.c?.column).toBe(2)
    expect(placed.every((p) => p.columns === 3)).toBe(true)
  })

  test("a nested event shares the cluster and the long one stays first", () => {
    const placed = layoutTimedDay(
      [item("inner", at(10), at(11)), item("outer", at(9), at(13))],
      day
    )
    const byId = Object.fromEntries(placed.map((p) => [p.item.id, p]))
    expect(byId.outer).toMatchObject({ column: 0, columns: 2, span: 1 })
    expect(byId.inner).toMatchObject({ column: 1, columns: 2, span: 1 })
  })

  test("a chain reuses columns and spans into free ones", () => {
    // a overlaps b, b overlaps c, a and c do not overlap: one cluster, two columns.
    const placed = layoutTimedDay(
      [
        item("a", at(9), at(10)),
        item("b", at(9, 30), at(11)),
        item("c", at(10, 30), at(12)),
      ],
      day
    )
    const byId = Object.fromEntries(placed.map((p) => [p.item.id, p]))
    expect(byId.a).toMatchObject({ column: 0, columns: 2, span: 1 })
    expect(byId.b).toMatchObject({ column: 1, columns: 2, span: 1 })
    expect(byId.c).toMatchObject({ column: 0, columns: 2, span: 1 })
  })

  test("a block widens across columns with nothing overlapping it", () => {
    const placed = layoutTimedDay(
      [
        item("long", at(9), at(12)),
        item("x", at(9), at(10)),
        item("y", at(9), at(10)),
        item("late", at(11), at(12)),
      ],
      day
    )
    const late = placed.find((p) => p.item.id === "late")
    // "late" sits in the first free column and spans over the idle ones.
    expect(late?.columns).toBe(3)
    expect((late?.column ?? 0) + (late?.span ?? 0)).toBe(3)
  })

  test("separate clusters do not share columns", () => {
    const placed = layoutTimedDay(
      [item("a", at(9), at(10)), item("b", at(10), at(11))],
      day
    )
    expect(placed.every((p) => p.columns === 1 && p.column === 0)).toBe(true)
  })

  test("tiny events a tap-floor apart share the width", () => {
    // 09:00-09:05 lasts 15 min on the grid, so 09:15 is the first free minute.
    const placed = layoutTimedDay(
      [item("a", at(9), at(9, 5)), item("b", at(9, 15), at(9, 20))],
      day
    )
    expect(placed.map((p) => [p.height, p.column, p.columns])).toEqual([
      [15, 0, 1],
      [20, 0, 1],
    ])
  })

  test("a 10 min event followed right away goes side by side", () => {
    const placed = layoutTimedDay(
      [item("a", at(9), at(9, 10)), item("b", at(9, 10), at(10))],
      day
    )
    expect(placed.map((p) => p.columns)).toEqual([2, 2])
    expect(placed.map((p) => p.column)).toEqual([0, 1])
  })

  test("a short event before a back-to-back one is capped, not split", () => {
    const placed = layoutTimedDay(
      [item("a", at(14, 15), at(14, 30)), item("b", at(14, 30), at(15, 30))],
      day
    )
    const byId = Object.fromEntries(placed.map((p) => [p.item.id, p]))
    expect(byId.a).toMatchObject({ column: 0, columns: 1, height: 15 })
    expect(byId.b).toMatchObject({ column: 0, columns: 1, height: 60 })
  })

  test("a block never draws over one that widens into its column", () => {
    for (const [hEnd, eStart] of [
      [at(9, 3), at(9, 6)],
      // E starts in column 0 and spans over F's column 1.
      [at(9, 10), at(9, 15)],
    ] as const) {
      const placed = layoutTimedDay(
        [
          item("H", at(8), hEnd),
          item("F", at(9), at(9, 5)),
          item("J", at(9, 1), at(10)),
          item("E", eStart, at(10)),
        ],
        day
      )
      const byId = Object.fromEntries(placed.map((p) => [p.item.id, p]))
      const f = byId.F
      const e = byId.E
      if (!f || !e) {
        throw new Error("missing placement")
      }
      if (footprintsIntersect(f, e)) {
        expect(f.top + f.height).toBeLessThanOrEqual(e.top)
      }
      for (const a of placed) {
        for (const b of placed) {
          if (a !== b && footprintsIntersect(a, b) && visuallyOverlap(a, b)) {
            throw new Error(`${a.item.id} overlaps ${b.item.id}`)
          }
        }
      }
    }
  })

  test("a lone 5 min event still gets the minimum height", () => {
    const [placed] = layoutTimedDay([item("a", at(9), at(9, 5))], day)
    expect(placed?.height).toBe(20)
  })

  test("a lone zero-length event is as tall as the minimum", () => {
    const [placed] = layoutTimedDay([item("z", at(9), at(9))], day)
    expect(placed?.height).toBe(20)
  })

  test("a zero-length event collides with one starting at the same minute", () => {
    const placed = layoutTimedDay(
      [item("z", at(9), at(9)), item("b", at(9), at(10))],
      day
    )
    expect(placed.every((p) => p.columns === 2)).toBe(true)
    expect(placed.map((p) => p.column).toSorted((a, b) => a - b)).toEqual([
      0, 1,
    ])
  })

  test("a 10 min event overlapping another in real time goes beside it", () => {
    const placed = layoutTimedDay(
      [item("a", at(9), at(10)), item("b", at(9, 30), at(9, 40))],
      day
    )
    const byId = Object.fromEntries(placed.map((p) => [p.item.id, p]))
    expect(byId.a).toMatchObject({ column: 0, columns: 2 })
    expect(byId.b).toMatchObject({ column: 1, columns: 2, height: 20 })
  })

  test("a midnight crossing is clipped on each day", () => {
    const crossing = item("night", at(22), at(2, 0, 1))
    const first = layoutTimedDay([crossing], day)[0]
    const second = layoutTimedDay([crossing], new Date(2026, 11, 4))[0]
    expect(first).toMatchObject({
      top: 1320,
      height: 120,
      continuesBefore: false,
      continuesAfter: true,
    })
    expect(second).toMatchObject({
      top: 0,
      height: 120,
      continuesBefore: true,
      continuesAfter: false,
    })
    expect(layoutTimedDay([crossing], new Date(2026, 11, 5))).toHaveLength(0)
  })

  test("ending exactly at midnight does not leak into the next day", () => {
    const evening = item("e", at(23), at(0, 0, 1))
    const [placed] = layoutTimedDay([evening], day)
    expect(placed).toMatchObject({
      top: 1380,
      height: 60,
      continuesAfter: false,
    })
    expect(layoutTimedDay([evening], new Date(2026, 11, 4))).toHaveLength(0)
  })

  test("order of the input does not change the result", () => {
    const a = item("a", at(9), at(10))
    const b = item("b", at(9), at(10))
    const forward = layoutTimedDay([a, b], day).map((p) => [
      p.item.id,
      p.column,
    ])
    const backward = layoutTimedDay([b, a], day).map((p) => [
      p.item.id,
      p.column,
    ])
    expect(forward.toSorted(byFirst)).toEqual(backward.toSorted(byFirst))
  })
})

describe("isLaneItem", () => {
  test("all-day and 24h+ events go to the strip", () => {
    expect(isLaneItem(item("a", at(0), at(0, 0, 1), true))).toBe(true)
    expect(isLaneItem(item("b", at(9), at(9, 0, 1)))).toBe(true)
    expect(isLaneItem(item("c", at(9), at(17)))).toBe(false)
  })
})

describe("layoutLanes", () => {
  const week = Array.from({ length: 7 }, (_, i) => new Date(2026, 10, 29 + i))

  test("packs overlapping bars into separate lanes, longer first", () => {
    const placed = layoutLanes(
      [
        item("short", new Date(2026, 10, 30), new Date(2026, 11, 1), true),
        item("long", new Date(2026, 10, 30), new Date(2026, 11, 4), true),
        item("later", new Date(2026, 11, 1), new Date(2026, 11, 2), true),
      ],
      week
    )
    const byId = Object.fromEntries(placed.map((p) => [p.item.id, p]))
    expect(byId.long).toMatchObject({ startIndex: 1, endIndex: 4, lane: 0 })
    expect(byId.short).toMatchObject({ startIndex: 1, endIndex: 1, lane: 1 })
    expect(byId.later).toMatchObject({ startIndex: 2, endIndex: 2, lane: 1 })
  })

  test("clips to the row and flags continuation", () => {
    const [placed] = layoutLanes(
      [item("trip", new Date(2026, 10, 20), new Date(2026, 11, 20), true)],
      week
    )
    expect(placed).toMatchObject({
      startIndex: 0,
      endIndex: 6,
      continuesBefore: true,
      continuesAfter: true,
    })
  })

  test("skips items outside the row", () => {
    expect(
      layoutLanes(
        [item("x", new Date(2026, 11, 10), new Date(2026, 11, 11), true)],
        week
      )
    ).toHaveLength(0)
  })
})

describe("itemsOnDay", () => {
  test("lists lane items first, then by start", () => {
    const list = itemsOnDay(
      [
        item("late", at(15), at(16)),
        item("early", at(8), at(9)),
        item("allday", at(0), at(0, 0, 1), true),
        item("other", at(8, 0, 2), at(9, 0, 2)),
      ],
      day
    )
    expect(list.map((i) => i.id)).toEqual(["allday", "early", "late"])
  })
})
