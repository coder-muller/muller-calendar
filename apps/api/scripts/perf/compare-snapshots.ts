/**
 * Deep-diffs two snapshots made by perf:snapshot.
 *
 *   bun run perf:compare <labelA> <labelB> [--max-paths 5]
 *
 * Prints OK/DIFF per file with the first differing paths; exit code 1 when
 * anything differs (or a file exists on one side only).
 */
import { existsSync, readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"

import { RESULTS_DIR, option } from "./lib-server"

const positional = process.argv
  .slice(2)
  .filter((a, i, all) => !a.startsWith("--") && !all[i - 1]?.startsWith("--"))
const [labelA, labelB] = positional
if (!labelA || !labelB) {
  console.error("usage: perf:compare <labelA> <labelB> [--max-paths N]")
  process.exit(2)
}
const MAX_PATHS = Number(option("max-paths", "5"))
const dirOf = (label: string) => join(RESULTS_DIR, "snapshots", label)
for (const l of [labelA, labelB]) {
  if (!existsSync(dirOf(l))) {
    console.error(`No snapshot at ${dirOf(l)}`)
    process.exit(2)
  }
}

const short = (v: unknown) => {
  const s = JSON.stringify(v)
  return s === undefined
    ? "undefined"
    : s.length > 90
      ? `${s.slice(0, 90)}...`
      : s
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v)

/** Collects up to `limit` differing paths (arrays compared index by index). */
function diff(
  a: unknown,
  b: unknown,
  path: string,
  out: string[],
  limit: number
) {
  if (out.length >= limit) return
  if (a === b) return
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length)
      out.push(`${path || "$"}.length: ${a.length} != ${b.length}`)
    const n = Math.min(a.length, b.length)
    for (let i = 0; i < n && out.length < limit; i++)
      diff(a[i], b[i], `${path}[${i}]`, out, limit)
    return
  }
  if (!isRecord(a) || !isRecord(b)) {
    out.push(`${path || "$"}: ${short(a)} != ${short(b)}`)
    return
  }
  const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])].toSorted()
  for (const k of keys) {
    if (out.length >= limit) return
    if (!(k in a)) out.push(`${path}.${k}: <missing> != ${short(b[k])}`)
    else if (!(k in b)) out.push(`${path}.${k}: ${short(a[k])} != <missing>`)
    else diff(a[k], b[k], `${path}.${k}`, out, limit)
  }
}

const list = (label: string) =>
  new Set(
    readdirSync(dirOf(label)).filter(
      (f) => f.endsWith(".json") && f !== "manifest.json"
    )
  )
const filesA = list(labelA)
const filesB = list(labelB)
const all = [...new Set([...filesA, ...filesB])].toSorted()

let diffs = 0
let ok = 0
for (const file of all) {
  if (!filesA.has(file) || !filesB.has(file)) {
    diffs++
    console.log(
      `DIFF  ${file}\n        only in ${filesA.has(file) ? labelA : labelB}`
    )
    continue
  }
  const a: unknown = JSON.parse(readFileSync(join(dirOf(labelA), file), "utf8"))
  const b: unknown = JSON.parse(readFileSync(join(dirOf(labelB), file), "utf8"))
  const paths: string[] = []
  diff(a, b, "", paths, MAX_PATHS)
  if (paths.length === 0) {
    ok++
    console.log(`OK    ${file}`)
  } else {
    diffs++
    console.log(`DIFF  ${file}`)
    for (const p of paths) console.log(`        ${p}`)
  }
}

// Status codes (the manifest's other fields, like the timestamp, always differ).
/** The `files` map of a manifest, keyed by file name. */
const manifestFiles = (label: string): Record<string, unknown> => {
  const parsed: unknown = JSON.parse(
    readFileSync(join(dirOf(label), "manifest.json"), "utf8")
  )
  const files = isRecord(parsed) ? parsed.files : undefined
  return isRecord(files) ? files : {}
}
const statusOf = (entry: unknown): unknown =>
  isRecord(entry) ? entry.status : undefined
try {
  const ma = manifestFiles(labelA)
  const mb = manifestFiles(labelB)
  const bad = Object.keys({ ...ma, ...mb }).filter(
    (k) => statusOf(ma[k]) !== statusOf(mb[k])
  )
  if (bad.length) {
    diffs++
    console.log(
      `DIFF  manifest status codes: ${bad.map((k) => `${k} ${String(statusOf(ma[k]))}->${String(statusOf(mb[k]))}`).join(", ")}`
    )
  } else {
    console.log("OK    manifest status codes")
  }
} catch {
  console.log("(manifest not comparable)")
}

console.log(`\n${ok} identical, ${diffs} different (${labelA} vs ${labelB})`)
process.exit(diffs ? 1 : 0)
