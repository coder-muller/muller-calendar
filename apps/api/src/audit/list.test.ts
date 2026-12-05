import { describe, expect, test } from "bun:test"

import { ApiError } from "../http/errors"
import { decodeCursor, encodeCursor } from "./list"

describe("audit cursor", () => {
  test("round-trips the time and id", () => {
    const at = new Date("2026-03-04T05:06:07.089Z")
    const cursor = encodeCursor({ at, id: "abc-123" })
    expect(cursor).toMatch(/^[A-Za-z0-9_-]+$/)
    expect(decodeCursor(cursor)).toEqual({ at, id: "abc-123" })
  })

  test("rejects anything it did not issue", () => {
    const bad = [
      "",
      "not a cursor",
      Buffer.from("nodate|id").toString("base64url"),
      Buffer.from("2026-03-04T05:06:07.089Z").toString("base64url"),
      Buffer.from("2026-03-04T05:06:07.089Z|a|b").toString("base64url"),
      Buffer.from("2026-03-04|id").toString("base64url"),
    ]
    for (const value of bad) {
      expect(() => decodeCursor(value)).toThrow(ApiError)
    }
  })
})
