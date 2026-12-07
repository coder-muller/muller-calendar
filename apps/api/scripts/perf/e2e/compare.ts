/**
 * Compares two e2e runs: pixel-diffs the screenshots of the same step and
 * diffs the values each step observed (results.json `data`).
 *
 *   bun run perf:e2e-compare <labelA> <labelB> [--threshold 0.1] [--tolerance 3]
 *
 * No image dependency: both PNGs are decoded and compared on a canvas inside
 * headless Chromium (the one playwright-core already uses). A pixel differs
 * when any RGB channel differs by more than --tolerance (0-255, default 3).
 * Diff images (the first screenshot faded, differing pixels in red) go to
 * perf-results/e2e/diff-<A>-<B>/. Exit code 1 when a screenshot is over the
 * threshold (percent of pixels, default 0.1), is missing on one side, or a
 * step's status or observed data differ.
 */
/* oxlint-disable unicorn/consistent-function-scoping, unicorn/prefer-add-event-listener, typescript/no-unsafe-type-assertion, typescript/no-unnecessary-boolean-literal-compare, eslint/no-await-in-loop */
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs"
import { join } from "node:path"

import { chromium } from "playwright-core"

import { RESULTS_DIR, option } from "../lib-server"

const [labelA, labelB] = process.argv
  .slice(2)
  .filter((a, i, all) => !a.startsWith("--") && !all[i - 1]?.startsWith("--"))
if (!labelA || !labelB) {
  console.error(
    "usage: perf:e2e-compare <labelA> <labelB> [--threshold 0.1] [--tolerance 3]"
  )
  process.exit(2)
}
const THRESHOLD = Number(option("threshold", "0.1"))
const TOLERANCE = Number(option("tolerance", "3"))

const dirA = join(RESULTS_DIR, "e2e", labelA)
const dirB = join(RESULTS_DIR, "e2e", labelB)
const outDir = join(RESULTS_DIR, "e2e", `diff-${labelA}-${labelB}`)
for (const dir of [dirA, dirB]) {
  if (!existsSync(dir)) {
    console.error(`No run at ${dir}`)
    process.exit(2)
  }
}
mkdirSync(outDir, { recursive: true })

type Result = {
  id: string
  status: string
  data: Record<string, unknown>
  error?: string
}
const readResults = (dir: string): Result[] =>
  existsSync(join(dir, "results.json"))
    ? (
        JSON.parse(readFileSync(join(dir, "results.json"), "utf8")) as {
          steps: Result[]
        }
      ).steps
    : []

const pngs = (dir: string) =>
  readdirSync(dir)
    .filter((f) => f.endsWith(".png"))
    .toSorted((a, b) => a.localeCompare(b))
const namesA = pngs(dirA)
const namesB = new Set(pngs(dirB))
const all = [...new Set([...namesA, ...namesB])].toSorted((a, b) =>
  a.localeCompare(b)
)

type Pair = {
  name: string
  step: string
  status: "compared" | "missing"
  missingIn?: string
  width?: number
  height?: number
  differing?: number
  percent?: number
  bbox?: [number, number, number, number] | null
  flagged: boolean
}

/** Runs inside the page: decode both PNGs, count and paint the differences. */
async function diffInPage(input: { a: string; b: string; tolerance: number }) {
  const load = (b64: string) =>
    new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image()
      img.onload = () => resolve(img)
      img.onerror = () => reject(new Error("decode failed"))
      img.src = `data:image/png;base64,${b64}`
    })
  const [ia, ib] = await Promise.all([load(input.a), load(input.b)])
  const width = Math.max(ia.width, ib.width)
  const height = Math.max(ia.height, ib.height)
  const read = (img: HTMLImageElement) => {
    const c = document.createElement("canvas")
    c.width = width
    c.height = height
    const ctx = c.getContext("2d", { willReadFrequently: true })!
    ctx.fillStyle = "#ff00ff"
    ctx.fillRect(0, 0, width, height)
    ctx.drawImage(img, 0, 0)
    return ctx.getImageData(0, 0, width, height)
  }
  const da = read(ia)
  const db = read(ib)
  const out = document.createElement("canvas")
  out.width = width
  out.height = height
  const octx = out.getContext("2d")!
  const diff = octx.createImageData(width, height)
  let differing = 0
  let minX = width
  let minY = height
  let maxX = -1
  let maxY = -1
  for (let i = 0; i < da.data.length; i += 4) {
    const d = Math.max(
      Math.abs(da.data[i] - db.data[i]),
      Math.abs(da.data[i + 1] - db.data[i + 1]),
      Math.abs(da.data[i + 2] - db.data[i + 2])
    )
    if (d > input.tolerance) {
      differing++
      const p = i / 4
      const x = p % width
      const y = (p - x) / width
      if (x < minX) minX = x
      if (x > maxX) maxX = x
      if (y < minY) minY = y
      if (y > maxY) maxY = y
      diff.data[i] = 255
      diff.data[i + 1] = 0
      diff.data[i + 2] = 0
      diff.data[i + 3] = 255
    } else {
      const grey =
        255 - (255 - (da.data[i] + da.data[i + 1] + da.data[i + 2]) / 3) * 0.25
      diff.data[i] = grey
      diff.data[i + 1] = grey
      diff.data[i + 2] = grey
      diff.data[i + 3] = 255
    }
  }
  octx.putImageData(diff, 0, 0)
  return {
    width,
    height,
    sizeA: [ia.width, ia.height],
    sizeB: [ib.width, ib.height],
    differing,
    bbox: differing ? [minX, minY, maxX, maxY] : null,
    png: out.toDataURL("image/png").split(",")[1],
  }
}

async function main() {
  const browser = await chromium.launch({ headless: true })
  const page = await browser.newPage()
  await page.setContent("<!doctype html><title>diff</title>")
  const pairs: Pair[] = []
  for (const name of all) {
    const step = name.replace(/\.png$/, "").split("--")[0]
    if (!namesA.includes(name) || !namesB.has(name)) {
      pairs.push({
        name,
        step,
        status: "missing",
        missingIn: namesA.includes(name) ? labelB : labelA,
        flagged: true,
      })
      continue
    }
    const a = readFileSync(join(dirA, name)).toString("base64")
    const b = readFileSync(join(dirB, name)).toString("base64")
    const r = await page.evaluate(diffInPage, { a, b, tolerance: TOLERANCE })
    const sizeDiffers = r.sizeA.join("x") !== r.sizeB.join("x")
    const percent = sizeDiffers
      ? 100
      : (r.differing / (r.width * r.height)) * 100
    if (r.differing > 0 || sizeDiffers)
      writeFileSync(join(outDir, name), Buffer.from(r.png, "base64"))
    pairs.push({
      name,
      step,
      status: "compared",
      width: r.width,
      height: r.height,
      differing: r.differing,
      percent,
      bbox: r.bbox as Pair["bbox"],
      flagged: percent > THRESHOLD,
    })
  }
  await browser.close()

  // Observed values and statuses per step.
  const ra = readResults(dirA)
  const rb = new Map(readResults(dirB).map((r) => [r.id, r]))
  const dataDiffs: string[] = []
  for (const a of ra) {
    const b = rb.get(a.id)
    if (!b) {
      dataDiffs.push(`${a.id}: missing in ${labelB}`)
      continue
    }
    if (a.status !== b.status)
      dataDiffs.push(`${a.id}: status ${a.status} -> ${b.status}`)
    const keys = new Set([...Object.keys(a.data), ...Object.keys(b.data)])
    for (const key of keys) {
      const va = JSON.stringify(a.data[key])
      const vb = JSON.stringify(b.data[key])
      if (va !== vb) dataDiffs.push(`${a.id}.${key}: ${va} -> ${vb}`)
    }
  }
  for (const id of rb.keys())
    if (!ra.some((r) => r.id === id))
      dataDiffs.push(`${id}: missing in ${labelA}`)

  console.log(
    `Screenshots ${labelA} vs ${labelB} (tolerance ${TOLERANCE}/255 per channel, flag > ${THRESHOLD}% of pixels)\n`
  )
  console.log(
    "screenshot".padEnd(46),
    "diff px".padStart(8),
    "  %".padStart(8),
    "  bbox x0,y0-x1,y1"
  )
  for (const p of pairs) {
    if (p.status === "missing") {
      console.log(p.name.padEnd(46), `MISSING in ${p.missingIn}`)
      continue
    }
    const flag = p.flagged ? "  <-- FLAG" : ""
    console.log(
      p.name.padEnd(46),
      String(p.differing).padStart(8),
      p.percent!.toFixed(3).padStart(8),
      p.bbox ? `  ${p.bbox[0]},${p.bbox[1]}-${p.bbox[2]},${p.bbox[3]}` : "",
      flag
    )
  }
  const perStep = new Map<string, { n: number; worst: number }>()
  for (const p of pairs) {
    const e = perStep.get(p.step) ?? { n: 0, worst: 0 }
    e.n++
    e.worst = Math.max(e.worst, p.status === "missing" ? 100 : p.percent!)
    perStep.set(p.step, e)
  }
  console.log("\nPer step (worst screenshot):")
  for (const [step, e] of perStep)
    console.log(
      `  ${step.padEnd(26)} ${e.n} shot(s)  worst ${e.worst.toFixed(3)}%${e.worst > THRESHOLD ? "  <-- FLAG" : ""}`
    )
  console.log(
    dataDiffs.length
      ? `\nObserved data / status differences (${dataDiffs.length}):`
      : "\nObserved data and step statuses: identical"
  )
  for (const d of dataDiffs) console.log(`  ${d}`)

  const flagged = pairs.filter((p) => p.flagged)
  writeFileSync(
    join(outDir, "report.json"),
    JSON.stringify(
      {
        labelA,
        labelB,
        threshold: THRESHOLD,
        tolerance: TOLERANCE,
        pairs,
        dataDiffs,
      },
      null,
      2
    )
  )
  console.log(
    `\n${flagged.length} flagged screenshot(s), ${dataDiffs.length} data difference(s). Diff images: ${outDir}`
  )
  if (flagged.length > 0 || dataDiffs.length > 0) process.exit(1)
}

await main()
