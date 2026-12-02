import { describe, expect, test } from "bun:test"

import { app } from "./app"

describe("api", () => {
  test("GET /api/health", async () => {
    const res = await app.request("/api/health")
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ status: "ok" })
  })

  test("GET /api/hello", async () => {
    const res = await app.request("/api/hello")
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ message: "Hello World" })
  })
})

describe("auth mount", () => {
  test("rejects non GET/POST methods without touching the auth instance", async () => {
    const res = await app.request("/api/auth/sign-in/email", {
      method: "DELETE",
    })
    expect(res.status).toBe(404)
  })
})
