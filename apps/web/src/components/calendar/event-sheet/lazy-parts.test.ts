import { describe, expect, test } from "bun:test"

import { EVENT_TITLE_ID as formId } from "@/components/calendar/event-sheet/event-form"
import { HISTORY_TITLE_ID as historyId } from "@/components/calendar/event-sheet/history-card"

import { EVENT_TITLE_ID, HISTORY_TITLE_ID } from "./lazy-parts"

describe("sheet ids", () => {
  test("match the ids the lazy parts render", () => {
    expect(EVENT_TITLE_ID).toBe(formId)
    expect(HISTORY_TITLE_ID).toBe(historyId)
  })
})
