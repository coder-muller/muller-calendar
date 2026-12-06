import { stat } from "node:fs/promises"
import { extname, join, resolve, sep } from "node:path"
import { Hono } from "hono"
import { secureHeaders } from "hono/secure-headers"

import { app } from "./app"

const NO_CACHE = "no-cache"
const IMMUTABLE = "public, max-age=31536000, immutable"

async function isRegularFile(path: string) {
  try {
    return (await stat(path)).isFile()
  } catch {
    return false
  }
}

function fileResponse(
  method: string,
  file: ReturnType<typeof Bun.file>,
  cacheControl: string,
  contentType = file.type
) {
  const headers = {
    "Cache-Control": cacheControl,
    "Content-Type": contentType,
    "Content-Length": String(file.size),
  }
  return new Response(method === "HEAD" ? null : file, { headers })
}

export function createServer(
  options: {
    webDist?: string
    /** Where the browser PUTs uploads (R2); passed in so tests need no env. */
    uploadOrigin?: string
  } = {}
) {
  const server = new Hono()
    .use(
      secureHeaders({
        contentSecurityPolicy: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          // The theme provider injects a <style> element at runtime.
          styleSrc: ["'self'", "'unsafe-inline'"],
          // https: covers legacy photo URLs, DiceBear and the R2 redirects;
          // blob: is the local preview of a photo being cropped.
          imgSrc: ["'self'", "data:", "blob:", "https:"],
          fontSrc: ["'self'"],
          // Uploads go straight from the browser to R2.
          connectSrc: [
            "'self'",
            ...(options.uploadOrigin ? [options.uploadOrigin] : []),
          ],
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

    server.use("*", async (c, next) => {
      if (c.req.method !== "GET" && c.req.method !== "HEAD") return next()

      let pathname: string
      try {
        pathname = decodeURIComponent(c.req.path)
      } catch {
        return c.text("Bad Request", 400)
      }
      if (pathname.includes("\0") || pathname.includes("\\")) {
        return c.text("Bad Request", 400)
      }

      const isAsset = pathname.startsWith("/assets/")
      // Prefixing "." keeps leading slashes from making the path absolute.
      const target = resolve(root, `.${pathname}`)
      const inside = target === root || target.startsWith(root + sep)

      if (inside && (await isRegularFile(target))) {
        return fileResponse(
          c.req.method,
          Bun.file(target),
          isAsset ? IMMUTABLE : NO_CACHE
        )
      }

      // Missing assets and missing files with an extension stay 404.
      if (isAsset || extname(pathname) !== "") {
        return c.text("Not Found", 404)
      }

      // SPA fallback so client-side routes work.
      return fileResponse(
        c.req.method,
        Bun.file(join(root, "index.html")),
        NO_CACHE,
        "text/html; charset=utf-8"
      )
    })
  }

  return server
}
