import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { createServer } from "./server"

const INDEX_HTML = '<!doctype html><div id="root"></div>'

const SECRET = "sentinel-5f0c9a1e-outside-web-dist"

let parent: string
let dir: string
let server: ReturnType<typeof createServer>

beforeAll(async () => {
  parent = await mkdtemp(join(tmpdir(), "web-parent-"))
  dir = join(parent, "dist")
  await mkdir(join(dir, "assets"), { recursive: true })
  await writeFile(join(parent, "secret.txt"), SECRET)
  await writeFile(join(dir, "index.html"), INDEX_HTML)
  await writeFile(join(dir, "assets", "app-abc123.js"), "console.log(1)")
  server = createServer({ webDist: dir })
})

afterAll(async () => {
  await rm(parent, { recursive: true, force: true })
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
    "/../secret.txt",
    "/%2e%2e/secret.txt",
    "/..%2fsecret.txt",
    "/..%5csecret.txt",
    "/assets/../../secret.txt",
    "//secret.txt",
  ])("path traversal does not escape webDist: %s", async (path) => {
    const res = await server.request(path)
    const body = await res.text()
    expect(body).not.toContain("root:")
    expect(body).not.toContain(SECRET)
    expect(
      body === INDEX_HTML || res.status === 404 || res.status === 400
    ).toBe(true)
  })

  test("malformed percent-encoding is not a server error", async () => {
    const res = await server.request("/%E0%A4%A")
    expect(res.status).toBeLessThan(500)
  })

  test.each(["/missing.js", "/favicon.ico", "/assets/"])(
    "missing file %s is a plain 404",
    async (path) => {
      const res = await server.request(path)
      expect(res.status).toBe(404)
      expect(res.headers.get("content-type")).not.toContain("text/html")
    }
  )

  test("HEAD / returns headers without a body", async () => {
    const res = await server.request("/", { method: "HEAD" })
    expect(res.status).toBe(200)
    expect(res.headers.get("content-type")).toContain("text/html")
    expect(await res.text()).toBe("")
  })

  test("POST / is not served as HTML", async () => {
    const res = await server.request("/", { method: "POST" })
    expect(res.status).not.toBe(200)
    expect(await res.text()).not.toBe(INDEX_HTML)
  })
})

describe("content security policy for uploads", () => {
  const origin = "https://acc.r2.cloudflarestorage.com"

  test("connect-src allows the R2 origin when given, img-src allows blob:", async () => {
    const res = await createServer({ uploadOrigin: origin }).request(
      "/api/health"
    )
    const csp = res.headers.get("content-security-policy") ?? ""
    expect(csp).toContain(`connect-src 'self' ${origin}`)
    expect(csp).toContain("img-src 'self' data: blob: https:")
  })

  test("connect-src stays same-origin without it", async () => {
    const res = await createServer().request("/api/health")
    const csp = res.headers.get("content-security-policy") ?? ""
    expect(csp).toContain("connect-src 'self';")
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
