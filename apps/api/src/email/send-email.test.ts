import { describe, expect, test } from "bun:test"

import { formatEmailLog } from "./send-email"

describe("formatEmailLog", () => {
  test("includes timestamp, recipient, subject and the full text body", () => {
    const block = formatEmailLog(
      { to: "a@b.co", subject: "Seu código", text: "Código: 123456\n" },
      new Date("2026-01-02T03:04:05.000Z")
    )
    expect(block).toContain("2026-01-02T03:04:05.000Z")
    expect(block).toContain("To: a@b.co")
    expect(block).toContain("Subject: Seu código")
    expect(block).toContain("Código: 123456")
    expect(block.endsWith("\n\n")).toBe(true)
  })

  test("keeps each header on one line", () => {
    const block = formatEmailLog({
      to: "a@b.co",
      subject: "Ana\nTo: x@y.co",
      text: "corpo",
    })
    expect(block).toContain("Subject: Ana To: x@y.co")
    expect(block.match(/^To: /gm)).toHaveLength(1)
  })
})
