import { describe, expect, test } from "bun:test"

import {
  allKeys,
  keysForTopics,
  parseChange,
  reconnectDelay,
} from "@/lib/realtime/invalidation"

describe("keysForTopics", () => {
  test("maps each topic to its query prefixes", () => {
    expect(keysForTopics("s1", ["calendars"])).toEqual([
      ["space", "s1", "calendars"],
      ["space", "s1", "holidays"],
      ["space", "s1", "event-activity"],
      ["space", "s1", "event-search"],
      ["space", "s1", "templates"],
      ["space", "s1", "audit"],
    ])
    expect(keysForTopics("s1", ["templates"])).toEqual([
      ["space", "s1", "templates"],
      ["space", "s1", "audit"],
    ])
    expect(keysForTopics("s1", ["events"])).toEqual([
      ["space", "s1", "events"],
      ["space", "s1", "export-events"],
      ["space", "s1", "event-search"],
      ["space", "s1", "event-activity"],
      ["space", "s1", "audit"],
    ])
    expect(keysForTopics("s1", ["space"])).toEqual([
      ["space", "s1", "current"],
      ["space", "s1", "members"],
      ["space", "s1", "event-search"],
      ["space", "s1", "event-activity"],
      ["space", "s1", "audit"],
      ["spaces", "mine"],
    ])
  })

  test("a full resync covers the whole space scope", () => {
    expect(allKeys("s1")).toEqual([
      ["space", "s1"],
      ["spaces", "mine"],
    ])
  })
})

describe("parseChange", () => {
  test("keeps known topics and the origin", () => {
    expect(
      parseChange('{"topics":["events","nope"],"at":1,"origin":"abc"}')
    ).toEqual({ topics: ["events"], origin: "abc" })
    expect(parseChange('{"topics":["space"],"origin":null}')).toEqual({
      topics: ["space"],
      origin: null,
    })
  })

  test("survives garbage", () => {
    expect(parseChange("nope")).toEqual({ topics: [], origin: null })
    expect(parseChange("null")).toEqual({ topics: [], origin: null })
  })
})

describe("reconnectDelay", () => {
  test("backs off with jitter up to the cap", () => {
    expect(reconnectDelay(0, 0)).toBe(2500)
    expect(reconnectDelay(0, 1)).toBe(5000)
    expect(reconnectDelay(30, 1)).toBe(120_000)
  })
})
