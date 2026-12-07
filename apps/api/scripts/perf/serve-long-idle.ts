/**
 * Entry used by perf:snapshot instead of `src/index.ts`: imports the checkout's
 * server (`export default { port, fetch }`) and serves it with Bun.serve's
 * idleTimeout raised from 10 s to 255 s, so very slow endpoints of old
 * checkouts still answer instead of dropping the socket. Same for every root.
 */
import { resolve } from "node:path"

// perf:snapshot freezes "now" (PERF_FROZEN_NOW, ISO) because the search orders
// upcoming events before past ones relative to the current time: without it two
// snapshots taken minutes apart differ whenever an event starts in between.
const frozen = process.env.PERF_FROZEN_NOW
  ? new Date(process.env.PERF_FROZEN_NOW).getTime()
  : NaN
if (Number.isFinite(frozen)) {
  const RealDate = Date
  class FrozenDate extends RealDate {
    constructor(...args: unknown[]) {
      // @ts-expect-error spread into the overloaded Date constructor
      if (args.length === 0) super(frozen)
      // @ts-expect-error spread into the overloaded Date constructor
      else super(...args)
    }
    static override now() {
      return frozen
    }
  }
  // @ts-expect-error a class has no call signature, so it is not a DateConstructor; it behaves like one
  globalThis.Date = FrozenDate
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null

const mod: unknown = await import(resolve(process.cwd(), "src/index.ts"))
if (!isRecord(mod) || !isRecord(mod.default))
  throw new Error("src/index.ts must `export default` the server options")
Bun.serve({ idleTimeout: 255, ...mod.default })
