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

  test("prints emails when no key is set, sends when one is", () => {
    expect(envSchema.parse(valid).EMAIL_DELIVERY).toBe("console")
    expect(
      envSchema.parse({ ...valid, RESEND_API_KEY: "re_x" }).EMAIL_DELIVERY
    ).toBe("resend")
  })

  test("EMAIL_DELIVERY=console wins over a key in development", () => {
    const parsed = envSchema.parse({
      ...valid,
      RESEND_API_KEY: "re_x",
      EMAIL_DELIVERY: "console",
    })
    expect(parsed.EMAIL_DELIVERY).toBe("console")
  })

  test("resend without a key is rejected", () => {
    expect(
      envSchema.safeParse({ ...valid, EMAIL_DELIVERY: "resend" }).success
    ).toBe(false)
  })

  test("production refuses console delivery", () => {
    expect(
      envSchema.safeParse({ ...valid, NODE_ENV: "production" }).success
    ).toBe(false)
    expect(
      envSchema.safeParse({
        ...valid,
        NODE_ENV: "production",
        RESEND_API_KEY: "re_x",
      }).success
    ).toBe(true)
  })

  test("rejects a short secret", () => {
    expect(
      envSchema.safeParse({ ...valid, BETTER_AUTH_SECRET: "short" }).success
    ).toBe(false)
  })
})
