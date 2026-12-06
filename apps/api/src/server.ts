import { readdirSync } from "node:fs"
import { stat } from "node:fs/promises"
import { extname, join, resolve, sep } from "node:path"
import { brotliCompressSync, constants } from "node:zlib"
import { Hono, type MiddlewareHandler } from "hono"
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

type Encoding = "br" | "gzip"
type Variants = { br: boolean; gzip: boolean }

const SUFFIX: Record<Encoding, string> = { br: ".br", gzip: ".gz" }
const JSON_MIN_SIZE = 1024
const NO_BODY_STATUS = new Set([101, 204, 206, 304])

// Picks the best encoding the client accepts: honours q-values (q=0 refuses)
// and "*", and prefers brotli over gzip on ties.
function negotiate(
  header: string | undefined | null,
  available: Encoding[]
): Encoding | null {
  if (!header) return null
  const q = new Map<string, number>()
  for (const part of header.split(",")) {
    const [name, ...params] = part.trim().toLowerCase().split(";")
    if (!name) continue
    let value = 1
    for (const param of params) {
      const [key, raw] = param.split("=").map((x) => x.trim())
      if (key === "q") {
        const parsed = Number(raw)
        value = Number.isFinite(parsed) ? parsed : 0
      }
    }
    q.set(name.trim(), value)
  }
  let best: Encoding | null = null
  let bestQ = 0
  for (const encoding of available) {
    const value = q.get(encoding) ?? q.get("*") ?? 0
    if (value > bestQ) {
      best = encoding
      bestQ = value
    }
  }
  return best
}

function scanVariants(root: string) {
  const variants = new Map<string, Variants>()
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name)
      if (entry.isDirectory()) walk(path)
      else if (entry.isFile()) {
        for (const encoding of ["br", "gzip"] as const) {
          const suffix = SUFFIX[encoding]
          if (!path.endsWith(suffix)) continue
          const base = path.slice(0, -suffix.length)
          const found = variants.get(base) ?? { br: false, gzip: false }
          found[encoding] = true
          variants.set(base, found)
        }
      }
    }
  }
  try {
    walk(root)
  } catch {
    // Missing dist: nothing to precompress, requests 404 as before.
  }
  return variants
}

function fileResponse(
  method: string,
  file: ReturnType<typeof Bun.file>,
  cacheControl: string,
  contentType = file.type,
  variants?: Variants,
  acceptEncoding?: string
) {
  const headers: Record<string, string> = {
    "Cache-Control": cacheControl,
    "Content-Type": contentType,
  }
  let body = file
  if (variants) {
    headers["Vary"] = "Accept-Encoding"
    const available: Encoding[] = []
    if (variants.br) available.push("br")
    if (variants.gzip) available.push("gzip")
    const encoding = negotiate(acceptEncoding, available)
    if (encoding) {
      body = Bun.file(file.name + SUFFIX[encoding])
      headers["Content-Encoding"] = encoding
    }
  }
  headers["Content-Length"] = String(body.size)
  return new Response(method === "HEAD" ? null : body, { headers })
}

// Compresses buffered JSON responses. Anything else (SSE, streams, small or
// already-encoded bodies) passes through untouched and is never buffered.
async function compressJson(
  method: string,
  acceptEncoding: string | undefined,
  res: Response
) {
  const type = res.headers.get("Content-Type") ?? ""
  if (
    method === "HEAD" ||
    !type.startsWith("application/json") ||
    type.startsWith("text/event-stream") ||
    res.headers.has("Content-Encoding") ||
    NO_BODY_STATUS.has(res.status) ||
    !res.body
  ) {
    return res
  }
  const encoding = negotiate(acceptEncoding, ["br", "gzip"])
  const declared = Number(res.headers.get("Content-Length"))
  if (!encoding || (declared > 0 && declared < JSON_MIN_SIZE)) return res

  const raw = new Uint8Array(await res.arrayBuffer())
  const headers = new Headers(res.headers)
  headers.append("Vary", "Accept-Encoding")
  let body: Uint8Array = raw
  if (raw.byteLength >= JSON_MIN_SIZE) {
    body =
      encoding === "br"
        ? brotliCompressSync(raw, {
            params: {
              [constants.BROTLI_PARAM_QUALITY]: 5,
              [constants.BROTLI_PARAM_SIZE_HINT]: raw.byteLength,
            },
          })
        : Bun.gzipSync(raw, { level: 6 })
    headers.set("Content-Encoding", encoding)
  }
  headers.set("Content-Length", String(body.byteLength))
  return new Response(body, {
    status: res.status,
    statusText: res.statusText,
    headers,
  })
}

export const compressJsonResponses: MiddlewareHandler = async (c, next) => {
  await next()
  c.res = await compressJson(
    c.req.method,
    c.req.header("Accept-Encoding"),
    c.res
  )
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
    .use("/api/*", compressJsonResponses)
    .route("/", app)
    // Unmatched API paths must never fall through to the SPA.
    .all("/api/*", (c) => c.json({ message: "Not Found" }, 404))
    .onError((err, c) => {
      console.error(err)
      return c.json({ message: "Internal Server Error" }, 500)
    })

  if (options.webDist) {
    const root = resolve(options.webDist)
    const variants = scanVariants(root)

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
          isAsset ? IMMUTABLE : NO_CACHE,
          undefined,
          variants.get(target),
          c.req.header("Accept-Encoding")
        )
      }

      // Missing assets and missing files with an extension stay 404.
      if (isAsset || extname(pathname) !== "") {
        return c.text("Not Found", 404)
      }

      // SPA fallback so client-side routes work.
      const index = join(root, "index.html")
      return fileResponse(
        c.req.method,
        Bun.file(index),
        NO_CACHE,
        "text/html; charset=utf-8",
        variants.get(index),
        c.req.header("Accept-Encoding")
      )
    })
  }

  return server
}
