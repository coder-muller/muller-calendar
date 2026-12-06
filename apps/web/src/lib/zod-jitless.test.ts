import { expect, test } from "bun:test"

import "./zod-jitless"

test("the flag makes zod skip its eval probe", async () => {
  const { z } = await import("zod")
  expect(z.config().jitless).toBe(true)
})
