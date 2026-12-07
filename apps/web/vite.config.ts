import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs"
import { extname, join, resolve } from "node:path"
import { brotliCompressSync, constants, gzipSync } from "node:zlib"
import tailwindcss from "@tailwindcss/vite"
import { tanstackRouter } from "@tanstack/router-plugin/vite"
import react from "@vitejs/plugin-react"
import { defineConfig, type HtmlTagDescriptor, type Plugin } from "vite"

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

// Paths whose first screen is the signed-in calendar (`/app` redirects there).
const AUTHED_ENTRY_PATHS = "^\\/(calendar|app)(\\/|$)"
const AUTHED_ROUTE_CHUNKS = new Set([
  "_authed",
  "_authed._shell",
  "_authed._shell.calendar",
])
const FIRST_PAINT_FONT = /(^|\/)funnel-sans-latin-wght-normal-[\w-]+\.woff2$/

// Vite only modulepreloads the entry's static imports, so the signed-in
// calendar's chunks are discovered level by level (entry, route chunks, their
// imports, the prefetch module). Once the HTML is parsed the path says which
// screen is coming: on /calendar the whole closure is requested in parallel
// by a tiny inline script; guests (landing, sign-in) download none of it. Also
// preloads the latin Funnel Sans file, which every page paints with and which
// would otherwise wait for the stylesheet to be parsed.
function preloadFirstScreen(): Plugin {
  return {
    name: "preload-first-screen",
    apply: "build",
    transformIndexHtml: {
      order: "post",
      handler(_html, context) {
        const bundle = context.bundle
        if (!bundle) return []
        const tags: HtmlTagDescriptor[] = []

        const font = Object.keys(bundle).find((name) =>
          FIRST_PAINT_FONT.test(name)
        )
        if (font) {
          tags.push({
            tag: "link",
            attrs: {
              rel: "preload",
              as: "font",
              type: "font/woff2",
              crossorigin: "",
              href: `/${font}`,
            },
            injectTo: "head",
          })
        }

        const chunks = Object.values(bundle).filter(
          (item) => item.type === "chunk"
        )
        const byFile = new Map(chunks.map((chunk) => [chunk.fileName, chunk]))
        const roots = chunks.filter(
          (chunk) =>
            AUTHED_ROUTE_CHUNKS.has(chunk.name) ||
            chunk.moduleIds.some((id) =>
              id.endsWith("/src/lib/calendar/prefetch.ts")
            )
        )
        // What the page already loads on its own: the entry and its imports.
        const loaded = new Set<string>()
        const visit = (file: string, into: Set<string>) => {
          if (into.has(file)) return
          into.add(file)
          for (const next of byFile.get(file)?.imports ?? []) visit(next, into)
        }
        for (const chunk of chunks) {
          if (chunk.isEntry) visit(chunk.fileName, loaded)
        }
        const wanted = new Set<string>()
        for (const root of roots) visit(root.fileName, wanted)
        const files = [...wanted].filter((file) => !loaded.has(file))

        if (files.length > 0) {
          const hrefs = JSON.stringify(files.map((file) => `/${file}`))
          tags.push({
            tag: "script",
            children:
              `if(/${AUTHED_ENTRY_PATHS}/.test(location.pathname))` +
              `for(const h of ${hrefs}){const l=document.createElement("link");` +
              `l.rel="modulepreload";l.href=h;document.head.appendChild(l)}`,
            injectTo: "head",
          })
        }
        return tags
      },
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
    preloadFirstScreen(),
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
  server: { proxy },
  preview: { proxy },
})
