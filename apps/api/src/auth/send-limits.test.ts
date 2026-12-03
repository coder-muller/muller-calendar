import { describe, expect, test } from "bun:test"

import { otpSendBucket } from "./send-limits"

describe("otpSendBucket", () => {
  test("ignores case and surrounding spaces", () => {
    expect(otpSendBucket("  Ana@Example.COM ")).toBe(
      otpSendBucket("ana@example.com")
    )
  })

  test("keeps addresses apart", () => {
    expect(otpSendBucket("a@example.com")).not.toBe(
      otpSendBucket("b@example.com")
    )
  })
})
