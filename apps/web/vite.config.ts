import {
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs"
import { extname, join, resolve } from "node:path"
import { brotliCompressSync, constants, gzipSync } from "node:zlib"
import tailwindcss from "@tailwindcss/vite"
import { tanstackRouter } from "@tanstack/router-plugin/vite"
import react from "@vitejs/plugin-react"
import { defineConfig, type Plugin } from "vite"

import {
  DEFAULT_DESCRIPTION,
  MATCH_ORDER,
  NOT_FOUND_TITLE,
  PAGES,
  pageSlug,
  SITE_URL,
  type Page,
} from "./src/lib/seo/pages.ts"

const COMPRESSIBLE = new Set([
  ".js",
  ".css",
  ".html",
  ".svg",
  ".json",
  ".webmanifest",
  ".txt",
  ".xml",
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
// The month grid is its own chunk (run only when the month is shown), but a
// calendar that opens on the month must not discover it level by level after
// the entry runs: calendar.html preloads it with the calendar's chunks.
const MONTH_VIEW = /\/src\/components\/calendar\/views\/month\/month-view\.tsx$/
// The entry's and the guests' screens (landing, sign-in, sign-up, password
// reset, invitation, legal pages): the calendar's chunk is kept out of their
// own static imports. A signed-out visit to /calendar still downloads it (calendar.html
// preloads it) before the redirect to sign-in; the other guest pages do not.
const ENTRY_ROOT = /\/src\/main\.tsx/
const GUEST_ROOT =
  /\/src\/routes\/(index|_auth|_auth\.[\w-]+|_legal|_legal\.[\w-]+|invite\.\$id)\.tsx/

// Groups the modules only the calendar's first screen needs (its static import
// closure, minus what the entry and the guest screens already load) into one
// chunk, instead of ~100 tiny ones: fewer round trips and requests. Lazy
// parts (event form, palette, export, auth client, members) are reached by
// dynamic import only, so they stay out.
type ChunkingContext = {
  getModuleInfo(
    id: string
  ): { importers: string[]; dynamicImporters: string[] } | null
}

// Every module that reaches `id` through static imports (itself included),
// and through dynamic ones too with `dynamic`.
const ancestors = (ctx: ChunkingContext, id: string, dynamic = false) => {
  const seen = new Set([id])
  const queue = [id]
  for (let next = queue.pop(); next !== undefined; next = queue.pop()) {
    const info = ctx.getModuleInfo(next)
    const parents = dynamic
      ? [...(info?.importers ?? []), ...(info?.dynamicImporters ?? [])]
      : (info?.importers ?? [])
    for (const parent of parents) {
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
      // A guest page's lazy parts (the landing's films, the sign-in's auth
      // client) must not import the calendar's chunk either: a module they
      // share with the calendar stays out of it (calendar.html still
      // preloads it, as one of the calendar chunk's static imports).
      // Walked last, and only when it decides the answer: it is the costly one.
      const reachedByGuest = () =>
        ancestors(ctx, id, true).some((module) => GUEST_ROOT.test(module))
      return reachedBy(CALENDAR_ROOT) &&
        !reachedBy(ENTRY_ROOT) &&
        !reachedByGuest()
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
        chunk.moduleIds.some(
          (id) => CALENDAR_ROOT.test(id) || MONTH_VIEW.test(id)
        )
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

const NOT_FOUND_PATH = "/404"

const escapeHtml = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")

// Swaps one tag of the base head for another; a missing tag fails the build
// instead of shipping a page that silently keeps the generic text.
function replaceTag(html: string, pattern: RegExp, tag: string) {
  if (!pattern.test(html)) throw new Error(`seo-pages: ${pattern} not found`)
  return html.replace(pattern, () => tag)
}

const metaTag = (key: "name" | "property", name: string) =>
  new RegExp(`<meta\\s+${key}="${name}"[^>]*>`)

function bakeHead(
  base: string,
  page: Pick<Page, "path" | "title" | "index"> & { description?: string }
) {
  const title = escapeHtml(page.title)
  const description = escapeHtml(page.description ?? DEFAULT_DESCRIPTION)
  const url = escapeHtml(`${SITE_URL}${page.path === "/" ? "/" : page.path}`)
  const swap = (
    html: string,
    key: "name" | "property",
    name: string,
    value: string
  ) =>
    replaceTag(
      html,
      metaTag(key, name),
      `<meta ${key}="${name}" content="${value}" />`
    )

  let html = replaceTag(
    base,
    /<title>[^<]*<\/title>/,
    `<title>${title}</title>`
  )
  html = swap(html, "name", "description", description)
  html = swap(html, "property", "og:title", title)
  html = swap(html, "property", "og:description", description)
  html = swap(html, "name", "twitter:title", title)
  html = swap(html, "name", "twitter:description", description)

  // Only pages with a fixed URL get one: a param route has no single address
  // and the 404 page has none at all.
  const fixed = !page.path.includes("$") && page.path !== NOT_FOUND_PATH
  const extra = [
    fixed ? `<meta property="og:url" content="${url}" />` : null,
    page.index && fixed ? `<link rel="canonical" href="${url}" />` : null,
    page.index ? null : `<meta name="robots" content="noindex" />`,
  ]
    .filter(Boolean)
    .map((tag) => `    ${tag}\n`)
    .join("")
  return html.replace(/ *<\/head>/, () => `${extra}  </head>`)
}

// Link scrapers (WhatsApp, Slack, Telegram) and many crawlers do not run JS,
// so each page's title, description, canonical and noindex must already be in
// the HTML the server sends. This writes one baked copy of the entry per page
// into dist/_pages (the API picks it by path, see _pages/manifest.json), plus
// a 404 page, robots.txt and sitemap.xml. Runs after calendarHtml (it bakes
// calendar.html for /calendar and /app) and before precompress.
function seoPages(): Plugin {
  let outDir = "dist"
  return {
    name: "seo-pages",
    apply: "build",
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir)
    },
    writeBundle() {
      const index = readFileSync(join(outDir, "index.html"), "utf8")
      const calendar = readFileSync(join(outDir, CALENDAR_HTML), "utf8")
      const dir = join(outDir, "_pages")
      mkdirSync(dir, { recursive: true })

      const write = (
        slug: string,
        base: string,
        page: Parameters<typeof bakeHead>[1]
      ) => {
        writeFileSync(join(dir, `${slug}.html`), bakeHead(base, page))
        return `${slug}.html`
      }
      // Same rule as the server's CALENDAR_PATH.
      const baseOf = (path: string) =>
        path === "/calendar" || path === "/app" ? calendar : index

      // In matching order (static paths before param ones) so the server can
      // take the first hit.
      const manifest = MATCH_ORDER.map((page) => ({
        path: page.path,
        file: write(pageSlug(page.path), baseOf(page.path), page),
        index: page.index,
      }))
      write("404", index, {
        path: NOT_FOUND_PATH,
        title: NOT_FOUND_TITLE,
        index: false,
      })
      writeFileSync(
        join(dir, "manifest.json"),
        JSON.stringify(manifest, null, 2) + "\n"
      )

      // The private pages stay crawlable on purpose: a crawler that cannot
      // fetch them never sees their noindex.
      writeFileSync(
        join(outDir, "robots.txt"),
        `User-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: ${SITE_URL}/sitemap.xml\n`
      )
      const urls = PAGES.filter((page) => page.sitemap).map((page) => {
        const lastmod = page.lastmod ? `<lastmod>${page.lastmod}</lastmod>` : ""
        return `  <url><loc>${escapeHtml(SITE_URL + page.path)}</loc>${lastmod}</url>\n`
      })
      writeFileSync(
        join(outDir, "sitemap.xml"),
        `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("")}</urlset>\n`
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
    seoPages(),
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
