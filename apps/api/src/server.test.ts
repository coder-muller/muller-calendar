import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { createServer } from "./server"

const INDEX_HTML = '<!doctype html><div id="root"></div>'

let dir: string
let server: ReturnType<typeof createServer>

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "web-dist-"))
  await mkdir(join(dir, "assets"))
  await writeFile(join(dir, "index.html"), INDEX_HTML)
  await writeFile(join(dir, "assets", "app-abc123.js"), "console.log(1)")
  server = createServer({ webDist: dir })
})

afterAll(async () => {
  await rm(dir, { recursive: true, force: true })
})

describe("server with web build", () => {
  test("API routes still work", async () => {
    const res = await server.request("/api/hello")
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ message: "Hello World" })
  })

  test("unmatched /api path returns JSON 404", async () => {
    const res = await server.request("/api/x")
    expect(res.status).toBe(404)
    expect(res.headers.get("content-type")).toContain("application/json")
    expect(await res.json()).toEqual({ message: "Not Found" })
  })

  test("/ serves index.html with no-cache", async () => {
    const res = await server.request("/")
    expect(res.status).toBe(200)
    expect(await res.text()).toBe(INDEX_HTML)
    expect(res.headers.get("cache-control")).toBe("no-cache")
  })

  test("client routes fall back to index.html", async () => {
    const res = await server.request("/some/client/route")
    expect(res.status).toBe(200)
    expect(await res.text()).toBe(INDEX_HTML)
    expect(res.headers.get("cache-control")).toBe("no-cache")
  })

  test("hashed assets are immutable", async () => {
    const res = await server.request("/assets/app-abc123.js")
    expect(res.status).toBe(200)
    expect(await res.text()).toBe("console.log(1)")
    expect(res.headers.get("cache-control")).toBe(
      "public, max-age=31536000, immutable"
    )
  })

  test("missing assets are 404, not the SPA", async () => {
    const res = await server.request("/assets/missing.js")
    expect(res.status).toBe(404)
  })

  test("security headers include CSP", async () => {
    const res = await server.request("/")
    const csp = res.headers.get("content-security-policy")
    expect(csp).toContain("default-src 'self'")
    expect(csp).toContain("script-src 'self'")
    expect(csp).toContain("frame-ancestors 'none'")
    expect(res.headers.get("x-content-type-options")).toBe("nosniff")
    const api = await server.request("/api/health")
    expect(api.headers.get("content-security-policy")).toBe(csp)
  })

  test.each([
    "/..%2f..%2fetc/passwd",
    "/../../etc/passwd",
    "/assets/..%2f..%2f..%2fetc/passwd",
  ])("path traversal does not escape webDist: %s", async (path) => {
    const res = await server.request(path)
    const body = await res.text()
    expect(body).not.toContain("root:")
    expect(
      body === INDEX_HTML || res.status === 404 || res.status === 400
    ).toBe(true)
  })
})

describe("server without web build", () => {
  const apiOnly = createServer()

  test("/ is 404", async () => {
    const res = await apiOnly.request("/")
    expect(res.status).toBe(404)
  })

  test("API works", async () => {
    const res = await apiOnly.request("/api/health")
    expect(res.status).toBe(200)
  })
})
