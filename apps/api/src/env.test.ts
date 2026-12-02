import { describe, expect, test } from "bun:test"

import { envSchema } from "./env"

const valid = {
  DATABASE_URL: "postgres://u@localhost:5432/db?schema=public",
  BETTER_AUTH_SECRET: "x".repeat(32),
  BETTER_AUTH_URL: "http://localhost:5173",
}

describe("envSchema", () => {
  test("applies defaults and strips the prisma-style schema param", () => {
    const parsed = envSchema.parse(valid)
    expect(parsed.DATABASE_URL).toBe("postgres://u@localhost:5432/db")
    expect(parsed.EMAIL_FROM).toBe("Müller Calendar <calendar@muller.sh>")
    expect(parsed.RESEND_API_KEY).toBeUndefined()
  })

  test("rejects a short secret", () => {
    expect(
      envSchema.safeParse({ ...valid, BETTER_AUTH_SECRET: "short" }).success
    ).toBe(false)
  })
})
