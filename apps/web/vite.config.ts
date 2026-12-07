import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs"
import { extname, join, resolve } from "node:path"
import { brotliCompressSync, constants, gzipSync } from "node:zlib"
import tailwindcss from "@tailwindcss/vite"
import { tanstackRouter } from "@tanstack/router-plugin/vite"
import react from "@vitejs/plugin-react"
import { defineConfig, type Plugin } from "vite"

const COMPRESSIBLE = new Set([
  ".js",
  ".css",
  ".html",
  ".svg",
  ".json",
  ".webmanifest",
  ".txt",
])
const MIN_SIZE = 1024

function* walk(dir: string): Generator<string> {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) yield* walk(path)
    else if (entry.isFile()) yield path
  }
}

// Writes <file>.br and <file>.gz next to every compressible build output so the
// API server can serve them by Accept-Encoding with no per-request CPU cost.
function precompress(): Plugin {
  let outDir = "dist"
  return {
    name: "precompress",
    apply: "build",
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir)
    },
    closeBundle() {
      for (const file of walk(outDir)) {
        if (!COMPRESSIBLE.has(extname(file))) continue
        if (statSync(file).size < MIN_SIZE) continue
        const source = readFileSync(file)
        const br = brotliCompressSync(source, {
          params: {
            [constants.BROTLI_PARAM_QUALITY]: 11,
            [constants.BROTLI_PARAM_SIZE_HINT]: source.length,
          },
        })
        const gz = gzipSync(source, { level: 9 })
        if (br.length < source.length) writeFileSync(`${file}.br`, br)
        if (gz.length < source.length) writeFileSync(`${file}.gz`, gz)
      }
    },
  }
}

// The signed-in calendar's route modules (and the one that starts its requests
// early): everything they import statically is what /calendar needs before it
// can show events.
const CALENDAR_ROOT =
  /\/src\/(routes\/_authed(\._shell(\.calendar)?)?\.tsx|lib\/calendar\/prefetch\.ts)/
// The entry's and the guests' screens (landing, sign-in, sign-up, password
// reset, invitation): the calendar's chunk is kept out of their own static
// imports. A signed-out visit to /calendar still downloads it (calendar.html
// preloads it) before the redirect to sign-in; the other guest pages do not.
const ENTRY_ROOT = /\/src\/main\.tsx/
const GUEST_ROOT =
  /\/src\/routes\/(index|_auth|_auth\.[\w-]+|invite\.\$id)\.tsx/

// Groups the modules only the calendar's first screen needs (its static import
// closure, minus what the entry and the guest screens already load) into one
// chunk, instead of ~100 tiny ones: fewer round trips and requests. Lazy
// parts (event form, palette, export, auth client, members) are reached by
// dynamic import only, so they stay out.
type ChunkingContext = {
  getModuleInfo(id: string): { importers: string[] } | null
}

// Every module that reaches `id` through static imports (itself included).
const ancestors = (ctx: ChunkingContext, id: string) => {
  const seen = new Set([id])
  const queue = [id]
  for (let next = queue.pop(); next !== undefined; next = queue.pop()) {
    for (const parent of ctx.getModuleInfo(next)?.importers ?? []) {
      if (seen.has(parent)) continue
      seen.add(parent)
      queue.push(parent)
    }
  }
  return [...seen]
}

function calendarChunk() {
  return {
    // Membership is decided per module below (the static closure).
    includeDependenciesRecursively: false,
    name: (id: string, ctx: ChunkingContext) => {
      // The router plugin's per-route virtual modules stay in their own chunks.
      if (id.includes("tsr-split")) return null
      const from = ancestors(ctx, id)
      const reachedBy = (root: RegExp) =>
        from.some((module) => root.test(module))
      return reachedBy(CALENDAR_ROOT) &&
        !reachedBy(ENTRY_ROOT) &&
        !reachedBy(GUEST_ROOT)
        ? "calendar"
        : null
    },
  }
}

const FIRST_PAINT_FONT = /(^|\/)funnel-sans-latin-wght-normal-[\w-]+\.woff2$/
// Served by the API for the paths whose first screen is the calendar.
const CALENDAR_HTML = "calendar.html"

// Every page paints with the latin Funnel Sans file, which would otherwise
// wait for the stylesheet to be parsed: preload it from index.html.
function preloadFont(): Plugin {
  return {
    name: "preload-font",
    apply: "build",
    transformIndexHtml: {
      order: "post",
      handler(_html, context) {
        const font = Object.keys(context.bundle ?? {}).find((name) =>
          FIRST_PAINT_FONT.test(name)
        )
        if (!font) return []
        return [
          {
            tag: "link",
            attrs: {
              rel: "preload",
              as: "font",
              type: "font/woff2",
              crossorigin: "",
              href: `/${font}`,
            },
            injectTo: "head",
          },
        ]
      },
    },
  }
}

// Vite only modulepreloads the entry's static imports, so the signed-in
// calendar's chunks would be discovered level by level (entry, route chunks,
// their imports, the prefetch module). dist/calendar.html is index.html plus a
// static <link rel="modulepreload"> for that whole closure, so the browser
// requests it all in parallel with the entry. The API serves it for /calendar
// and /app only (no inline script: the CSP is `script-src 'self'`), so guests
// (landing, sign-in, invitations) download none of it.
function calendarHtml(): Plugin {
  let outDir = "dist"
  return {
    name: "calendar-html",
    apply: "build",
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir)
    },
    writeBundle(_options, bundle) {
      const chunks = Object.values(bundle).filter(
        (item) => item.type === "chunk"
      )
      const byFile = new Map(chunks.map((chunk) => [chunk.fileName, chunk]))
      const roots = chunks.filter((chunk) =>
        chunk.moduleIds.some((id) => CALENDAR_ROOT.test(id))
      )
      const visit = (file: string, into: Set<string>) => {
        if (into.has(file)) return
        into.add(file)
        for (const next of byFile.get(file)?.imports ?? []) visit(next, into)
      }
      // What index.html already loads on its own: the entry and its imports.
      const loaded = new Set<string>()
      for (const chunk of chunks) {
        if (chunk.isEntry) visit(chunk.fileName, loaded)
      }
      const wanted = new Set<string>()
      for (const root of roots) visit(root.fileName, wanted)
      const files = [...wanted].filter((file) => !loaded.has(file))

      const index = join(outDir, "index.html")
      const html = readFileSync(index, "utf8")
      // The session answer gates everything (the active space, then the
      // calendar's requests): ask for it while the chunks download. The app's
      // own fetch of it adopts this response.
      const session = `    <link rel="preload" as="fetch" crossorigin href="/api/auth/get-session">\n`
      const links = files
        .map(
          (file) =>
            `    <link rel="modulepreload" crossorigin href="/${file}">\n`
        )
        .join("")
      writeFileSync(
        join(outDir, CALENDAR_HTML),
        html.replace("</head>", `${session}${links}  </head>`)
      )
    },
  }
}

// Same-origin API access: the browser only talks to the Vite origin, so the
// Host header is preserved (changeOrigin: false) for auth/OAuth later on.
const proxy = {
  "/api": { target: "http://localhost:3000", changeOrigin: false },
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    // Before react(): it generates src/routeTree.gen.ts and splits each route.
    tanstackRouter({ target: "react", autoCodeSplitting: true }),
    react(),
    tailwindcss(),
    preloadFont(),
    calendarHtml(),
    precompress(),
  ],
  resolve: {
    alias: {
      "@": resolve(import.meta.dirname, "./src"),
    },
  },
  // Module workers: the export worker loads each file format as its own chunk
  // (dynamic import), which the default "iife" worker format cannot split.
  worker: { format: "es" },
  build: {
    rolldownOptions: {
      output: { codeSplitting: { groups: [calendarChunk()] } },
    },
  },
  server: { proxy },
  preview: { proxy },
})
