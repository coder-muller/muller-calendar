import { beforeAll, describe, expect, test } from "bun:test"

import { app } from "./app"

describe("api", () => {
  test("GET /api/health", async () => {
    const res = await app.request("/api/health")
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ status: "ok" })
  })

  test("GET /api/hello is gone", async () => {
    const res = await app.request("/api/hello")
    expect(res.status).toBe(404)
  })
})

describe("session required", () => {
  // Without a cookie better-auth answers before touching the database, but the
  // instance still needs a valid env to be created.
  beforeAll(() => {
    process.env.DATABASE_URL ??= "postgres://user:password@localhost:5432/test"
    process.env.BETTER_AUTH_SECRET ??=
      "test-secret-with-at-least-32-characters!!"
    process.env.BETTER_AUTH_URL ??= "http://localhost:5173"
    process.env.R2_ACCOUNT_ID ??= "test-account"
    process.env.R2_ACCESS_KEY_ID ??= "test-key"
    process.env.R2_SECRET_ACCESS_KEY ??= "test-secret"
    process.env.R2_BUCKET ??= "test-bucket"
  })

  const routes: [string, string][] = [
    ["GET", "/api/spaces/current"],
    ["DELETE", "/api/spaces/current"],
    ["POST", "/api/spaces/transfer-ownership"],
    ["GET", "/api/spaces/members"],
    ["PATCH", "/api/spaces/members/m1"],
    ["DELETE", "/api/spaces/members/m1"],
    ["POST", "/api/spaces/invitations"],
    ["POST", "/api/spaces/invitations/i1/resend"],
    ["DELETE", "/api/spaces/invitations/i1"],
    ["GET", "/api/spaces/roles"],
    ["POST", "/api/spaces/roles"],
    ["PATCH", "/api/spaces/roles/r1"],
    ["DELETE", "/api/spaces/roles/r1"],
    ["POST", "/api/account/confirmation-code"],
    ["GET", "/api/account/owned-spaces"],
    ["DELETE", "/api/account"],
    ["POST", "/api/account/photo/upload-url"],
    ["PUT", "/api/account/photo"],
    ["DELETE", "/api/account/photo"],
    ["POST", "/api/spaces/logo/upload-url"],
    ["PUT", "/api/spaces/logo"],
    ["DELETE", "/api/spaces/logo"],
    [
      "GET",
      "/api/images/users/u1/avatar/2b1f0c52-4b0e-4d6a-8f55-0d8a7b1c9e11.webp",
    ],
  ]

  test.each(routes)(
    "%s %s answers 401 without a session",
    async (method, path) => {
      const res = await app.request(path, {
        method,
        headers: { "Content-Type": "application/json" },
        body: method === "GET" ? undefined : "{}",
      })
      expect(res.status).toBe(401)
      expect(await res.json()).toEqual({
        code: "UNAUTHORIZED",
        message: "Unauthorized",
      })
    }
  )

  test.each([
    ["GET", "/api/me"],
    ["GET", "/api/account/owned-spaces"],
    ["DELETE", "/api/account"],
    ["GET", "/api/spaces/members"],
    ["GET", "/api/spaces/realtime"],
    ["GET", "/api/admin/users"],
  ])("%s %s is never cached, errors included", async (method, path) => {
    const res = await app.request(path, { method })
    expect(res.status).toBe(401)
    expect(res.headers.get("Cache-Control")).toBe("no-store")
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

describe("import body limit", () => {
  beforeAll(() => {
    process.env.DATABASE_URL ??= "postgres://user:password@localhost:5432/test"
    process.env.BETTER_AUTH_SECRET ??=
      "test-secret-with-at-least-32-characters!!"
    process.env.BETTER_AUTH_URL ??= "http://localhost:5173"
  })

  test("an anonymous 1 MB import answers 401, not 413", async () => {
    const res = await app.request("/api/spaces/imports/ics", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "x".repeat(1024 * 1024),
    })
    expect(res.status).toBe(401)
  })

  test("other paths keep the 64 KB limit", async () => {
    const res = await app.request("/api/spaces/roles", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "x".repeat(65 * 1024),
    })
    expect(res.status).toBe(413)
  })
})
