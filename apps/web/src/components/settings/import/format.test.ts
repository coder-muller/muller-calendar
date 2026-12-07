import { describe, expect, test } from "bun:test"

import {
  groupSkipped,
  nameFromFile,
  quietNote,
  rangeLabel,
  skippedDate,
  sumTallies,
} from "@/components/settings/import/format"
import { createLimiter } from "@/components/settings/import/import-request"
import { pickColor } from "@/components/settings/import/plan"

const none = {
  titleTruncated: 0,
  descriptionTruncated: 0,
  linksDropped: 0,
  durationExtended: 0,
}

describe("rangeLabel", () => {
  test("months in pt-BR, or one month when it is the same", () => {
    expect(rangeLabel({ first: "2019-01-14", last: "2026-12-02" })).toBe(
      "jan. 2019 – dez. 2026"
    )
    expect(rangeLabel({ first: "2026-03-01", last: "2026-03-30" })).toBe(
      "mar. 2026"
    )
    expect(rangeLabel(null)).toBeNull()
  })
})

describe("skippedDate", () => {
  test("all-day keys are not shifted by the time zone", () => {
    expect(skippedDate("2026-03-01")).toContain("1")
    expect(skippedDate(null)).toBe("Sem data")
  })
})

describe("quietNote", () => {
  test("says only what happened", () => {
    expect(quietNote(sumTallies([{ cancelled: 0, adjustments: none }]))).toBe(
      ""
    )
    expect(
      quietNote(
        sumTallies([
          { cancelled: 1, adjustments: { ...none, titleTruncated: 1 } },
          { cancelled: 2, adjustments: { ...none, titleTruncated: 2 } },
        ])
      )
    ).toBe(
      "3 eventos cancelados ficaram de fora. 3 títulos longos foram encurtados."
    )
  })
})

describe("groupSkipped", () => {
  test("groups by reason in a stable order", () => {
    const groups = groupSkipped([
      { title: "a", start: null, reason: "too_long" },
      { title: "b", start: null, reason: "unsupported_recurrence" },
      { title: "c", start: null, reason: "too_long" },
    ])
    expect(groups.map((group) => [group.reason, group.items.length])).toEqual([
      ["unsupported_recurrence", 1],
      ["too_long", 2],
    ])
  })
})

describe("nameFromFile", () => {
  test("drops Google's id tail and the extension", () => {
    expect(nameFromFile("Trabalho_abc123@group.calendar.google.com.ics")).toBe(
      "Trabalho"
    )
    expect(nameFromFile("usuario@gmail.com.ics")).toBe("usuario@gmail.com")
    expect(nameFromFile("Férias")).toBe("Férias")
  })
})

describe("pickColor", () => {
  test("takes the least used colour", () => {
    expect(pickColor(new Map())).toBe("blue")
    expect(pickColor(new Map([["blue", 1]]))).toBe("teal")
  })
})

describe("createLimiter", () => {
  test("never runs more than the limit at once", async () => {
    const limit = createLimiter(2)
    let running = 0
    let peak = 0
    await Promise.all(
      Array.from({ length: 6 }, () =>
        limit(async () => {
          running += 1
          peak = Math.max(peak, running)
          await new Promise((resolve) => setTimeout(resolve, 5))
          running -= 1
        })
      )
    )
    expect(peak).toBe(2)
  })
})
