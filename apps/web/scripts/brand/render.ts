/**
 * Renders the brand images in `public/` (share image and app icons) from the
 * HTML below, with headless Chrome. The PNGs are committed: the build never
 * needs Chrome, and the images only change when this file does.
 *
 *   bun apps/web/scripts/brand/render.ts
 *
 * Set CHROME to the browser binary when it is not in the macOS default place.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"

const web = resolve(import.meta.dirname, "../..")
const publicDir = join(web, "public")
const uiPackage = resolve(web, "../../packages/ui")
const chrome =
  process.env.CHROME ??
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"

/** The theme's ink, paper and now line (globals.css, light), as sRGB. */
const INK = "oklch(0.205 0 0)"
const PAPER = "oklch(0.985 0 0)"
const MUTED = "oklch(0.51 0 0)"
const RULE = "oklch(0.93 0 0)"
const NOW = "oklch(0.66 0.12 25)"

// Fonts are inlined, so the page needs no file access and renders the same
// on every machine that has the workspace installed.
function font(pkg: string, file: string) {
  const path = Bun.resolveSync(
    `@fontsource-variable/${pkg}/files/${file}`,
    uiPackage
  )
  return `data:font/woff2;base64,${readFileSync(path).toString("base64")}`
}

const fonts = `
@font-face { font-family: "Funnel Display"; font-weight: 300 800; src: url(${font("funnel-display", "funnel-display-latin-wght-normal.woff2")}) format("woff2"); }
@font-face { font-family: "Funnel Sans"; font-weight: 300 800; src: url(${font("funnel-sans", "funnel-sans-latin-wght-normal.woff2")}) format("woff2"); }
`

/** The "Agora" mark (components/logo.tsx): the day cut by the now line. */
const mark = (fill: string) => `
<svg viewBox="18 18 64 64" xmlns="http://www.w3.org/2000/svg">
  <mask id="cut" maskUnits="userSpaceOnUse" x="18" y="18" width="64" height="64">
    <rect x="18" y="18" width="64" height="64" fill="#fff" />
    <rect x="0" y="55" width="64" height="5.5" rx="2.75" fill="#000" />
  </mask>
  <circle cx="50" cy="50" r="32" fill="${fill}" mask="url(#cut)" />
</svg>`

const page = (width: number, height: number, style: string, body: string) => `
<!doctype html>
<html><head><meta charset="utf-8"><style>
${fonts}
* { margin: 0; box-sizing: border-box; }
html, body { width: ${width}px; height: ${height}px; overflow: hidden; }
${style}
</style></head><body>${body}</body></html>`

// 1200×630, the size every link preview (WhatsApp, Slack, X, LinkedIn) asks
// for. Everything sits in the centre, so the square crop some apps make of it
// still shows the mark and the name.
const MARK = 168
// Where the mark's cut sits, in the mark's own box (viewBox 18..82, cut 55..60.5).
const CUT_TOP = ((55 - 18) / 64) * MARK
const CUT_HEIGHT = (5.5 / 64) * MARK
// Where the circle's edge meets the cut, so the line stops on the edge, with a
// small gap: the circle (r 32, centre 50) at the cut's middle row (57.75).
const CUT_INSET =
  ((50 - Math.sqrt(32 ** 2 - (57.75 - 50) ** 2) - 18) / 64) * MARK - 10

const og = page(
  1200,
  630,
  `
body { background: ${PAPER}; color: ${INK}; font-family: "Funnel Sans"; display: grid; place-items: center; position: relative; }
.rules { position: absolute; inset: 0; background: repeating-linear-gradient(to bottom, transparent 0 69px, ${RULE} 69px 70px); mask: radial-gradient(ellipse 62% 74% at 50% 46%, #000 20%, transparent 72%); }
.stack { position: relative; display: flex; flex-direction: column; align-items: center; transform: translateY(-6px); }
.mark { width: ${MARK}px; height: ${MARK}px; position: relative; }
.mark svg { display: block; width: 100%; height: 100%; }
/* The now line runs in from the left up to the mark, whose cut carries it on. */
.now { position: absolute; right: calc(100% - ${CUT_INSET}px); top: ${CUT_TOP + CUT_HEIGHT / 2 - 1.5}px; width: 480px; height: 3px; border-radius: 3px; background: linear-gradient(90deg, transparent, ${NOW} 70%); }
.name { font-family: "Funnel Display"; font-weight: 600; font-size: 66px; letter-spacing: -0.025em; line-height: 1; margin-top: 52px; }
.line { font-size: 27px; color: ${MUTED}; margin-top: 18px; letter-spacing: -0.005em; }
`,
  `<div class="rules"></div>
<div class="stack">
  <div class="mark"><div class="now"></div>${mark(INK)}</div>
  <div class="name">Müller Calendar</div>
  <div class="line">Agenda compartilhada para equipes</div>
</div>`
)

/**
 * An app icon: the white mark on ink. `rounded` draws the squircle corner of
 * the favicon; home screens that mask icons themselves (iOS, maskable) get a
 * full-bleed square. `scale` is the circle's share of the icon's width.
 */
const icon = (size: number, scale: number, rounded: boolean) =>
  page(
    size,
    size,
    `
body { background: ${rounded ? "transparent" : INK}; display: grid; place-items: center; }
.tile { width: ${size}px; height: ${size}px; background: ${INK}; border-radius: ${rounded ? "22.37%" : "0"}; display: grid; place-items: center; }
.tile svg { width: ${size * scale}px; height: ${size * scale}px; display: block; }
`,
    `<div class="tile">${mark("#ffffff")}</div>`
  )

// The favicon's circle fills 64% of its tile; masked icons keep the circle in
// the 80% safe zone with room to spare.
const targets: { file: string; width: number; height: number; html: string }[] =
  [
    { file: "og.png", width: 1200, height: 630, html: og },
    {
      file: "apple-touch-icon.png",
      width: 180,
      height: 180,
      html: icon(180, 0.58, false),
    },
    {
      file: "icon-192.png",
      width: 192,
      height: 192,
      html: icon(192, 0.64, true),
    },
    {
      file: "icon-512.png",
      width: 512,
      height: 512,
      html: icon(512, 0.64, true),
    },
    {
      file: "icon-maskable-512.png",
      width: 512,
      height: 512,
      html: icon(512, 0.5, false),
    },
  ]

const work = mkdtempSync(join(tmpdir(), "brand-"))
try {
  for (const target of targets) {
    const html = join(work, `${target.file}.html`)
    writeFileSync(html, target.html)
    const out = join(publicDir, target.file)
    const run = Bun.spawnSync([
      chrome,
      "--headless=new",
      "--disable-gpu",
      "--hide-scrollbars",
      "--force-device-scale-factor=1",
      "--default-background-color=00000000",
      `--window-size=${target.width},${target.height}`,
      `--screenshot=${out}`,
      `file://${html}`,
    ])
    if (run.exitCode !== 0) {
      throw new Error(
        `Chrome failed on ${target.file}: ${run.stderr.toString()}`
      )
    }
    console.log(`wrote public/${target.file}`)
  }
} finally {
  rmSync(work, { recursive: true, force: true })
}
