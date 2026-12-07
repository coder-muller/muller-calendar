/**
 * A local TLS + HTTP/2 reverse proxy in front of the API (perf:browser --h2),
 * like Traefik in production: the browser multiplexes every request over one
 * connection, so request COUNT costs little and waterfall DEPTH is what shows.
 * The certificate is self-signed, generated at runtime with openssl into a
 * temp dir (Chromium runs with ignoreHTTPSErrors). Bodies are streamed and
 * headers (Set-Cookie, Content-Encoding, ETag...) pass through untouched; the
 * API still speaks HTTP/1.1 behind it.
 */
import { execFileSync } from "node:child_process"
import { mkdtempSync, readFileSync, rmSync } from "node:fs"
import { request as httpRequest } from "node:http"
import { createSecureServer, type Http2SecureServer } from "node:http2"
import { tmpdir } from "node:os"
import { join } from "node:path"

const HOP_BY_HOP = new Set([
  "connection",
  "keep-alive",
  "proxy-connection",
  "transfer-encoding",
  "upgrade",
  "te",
  "host",
])

export type H2Proxy = { origin: string; stop: () => Promise<void> }

export async function startH2Proxy(options: {
  /** Port the proxy listens on. */
  port: number
  /** Port of the API (plain HTTP/1.1, 127.0.0.1). */
  target: number
}): Promise<H2Proxy> {
  const dir = mkdtempSync(join(tmpdir(), "perf-h2-"))
  const key = join(dir, "key.pem")
  const cert = join(dir, "cert.pem")
  execFileSync(
    "openssl",
    [
      "req",
      "-x509",
      "-newkey",
      "rsa:2048",
      "-nodes",
      "-days",
      "1",
      "-keyout",
      key,
      "-out",
      cert,
      "-subj",
      "/CN=localhost",
      "-addext",
      "subjectAltName=DNS:localhost,IP:127.0.0.1",
    ],
    { stdio: "ignore" }
  )

  const server: Http2SecureServer = createSecureServer(
    { key: readFileSync(key), cert: readFileSync(cert), allowHTTP1: true },
    (req, res) => {
      const headers: Record<string, string | string[]> = {}
      for (const [name, value] of Object.entries(req.headers)) {
        if (name.startsWith(":") || HOP_BY_HOP.has(name) || value === undefined)
          continue
        headers[name] = value
      }
      headers.host = `localhost:${options.target}`
      const upstream = httpRequest(
        {
          host: "127.0.0.1",
          port: options.target,
          method: req.method,
          path: req.url,
          headers,
        },
        (response) => {
          const out: Record<string, string | string[]> = {}
          for (const [name, value] of Object.entries(response.headers)) {
            if (HOP_BY_HOP.has(name) || value === undefined) continue
            out[name] = value
          }
          res.writeHead(response.statusCode ?? 502, out)
          response.pipe(res)
        }
      )
      upstream.on("error", () => {
        if (!res.headersSent) res.writeHead(502)
        res.end()
      })
      // A browser that goes away (a closed tab, a cancelled stream such as the
      // realtime events) must free the API's side too, or it counts as open.
      res.on("close", () => {
        if (!res.writableFinished) upstream.destroy()
      })
      req.pipe(upstream)
    }
  )
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject)
    server.listen(options.port, "127.0.0.1", resolve)
  })

  return {
    origin: `https://localhost:${options.port}`,
    stop: () =>
      new Promise<void>((resolve) => {
        server.close(() => {
          rmSync(dir, { recursive: true, force: true })
          resolve()
        })
        server.closeAllConnections?.()
      }),
  }
}
