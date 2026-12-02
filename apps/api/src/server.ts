import { resolve } from "node:path"
import { Hono } from "hono"
import { serveStatic } from "hono/bun"
import { secureHeaders } from "hono/secure-headers"

import { app } from "./app"

const NO_CACHE = "no-cache"
const IMMUTABLE = "public, max-age=31536000, immutable"

export function createServer(options: { webDist?: string } = {}) {
  const server = new Hono()
    .use(
      secureHeaders({
        contentSecurityPolicy: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          // The theme provider injects a <style> element at runtime.
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", "data:"],
          fontSrc: ["'self'"],
          connectSrc: ["'self'"],
          objectSrc: ["'none'"],
          baseUri: ["'self'"],
          frameAncestors: ["'none'"],
          formAction: ["'self'"],
        },
      })
    )
    .route("/", app)
    // Unmatched API paths must never fall through to the SPA.
    .all("/api/*", (c) => c.json({ message: "Not Found" }, 404))
    .onError((err, c) => {
      console.error(err)
      return c.json({ message: "Internal Server Error" }, 500)
    })

  if (options.webDist) {
    const root = resolve(options.webDist)

    server.use(
      "*",
      serveStatic({
        root,
        onFound: (_path, c) => {
          c.header(
            "Cache-Control",
            c.req.path.startsWith("/assets/") ? IMMUTABLE : NO_CACHE
          )
        },
      })
    )

    // SPA fallback so client-side routes work. Missing hashed assets stay 404.
    server.use("*", async (c, next) => {
      if (c.req.path.startsWith("/assets/")) return next()
      return serveStatic({
        root,
        path: "index.html",
        onFound: (_path, ctx) => {
          ctx.header("Cache-Control", NO_CACHE)
        },
      })(c, next)
    })
  }

  return server
}
