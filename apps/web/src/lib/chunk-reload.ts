/*
 * After a deploy the old build's hashed chunks are gone, so a tab that was
 * already open fails the next lazy import (a route, the event form...). That
 * is not a connection problem: the new build is one reload away. Reload once,
 * and only once in a short window, so a chunk that is really missing (or a
 * server that is down) cannot turn into a reload loop.
 */

const STORAGE_KEY = "chunk-reload-at"
/** A second failure inside this window means the reload did not fix it. */
const LOOP_WINDOW_MS = 10_000

// Wording differs per engine: Chrome/Edge, Safari, Firefox.
const CHUNK_ERROR =
  /failed to fetch dynamically imported module|importing a module script failed|error loading dynamically imported module/i

export function isChunkLoadError(error: unknown) {
  return (
    error instanceof Error &&
    (error instanceof TypeError || error.name === "ChunkLoadError") &&
    CHUNK_ERROR.test(error.message)
  )
}

type Env = {
  now: () => number
  reload: () => void
  storage: Pick<Storage, "getItem" | "setItem"> | null
}

const browser = (): Env => {
  let storage: Env["storage"] = null
  try {
    storage = window.sessionStorage
  } catch {
    // Blocked storage: the reload below still happens, without the guard.
  }
  return {
    now: Date.now,
    reload: () => window.location.reload(),
    storage,
  }
}

/** Reloads unless it already did a moment ago. True when it reloaded. */
function reloadOnce(env: Env = browser()) {
  const now = env.now()
  try {
    const last = Number(env.storage?.getItem(STORAGE_KEY))
    if (Number.isFinite(last) && now - last < LOOP_WINDOW_MS) return false
    env.storage?.setItem(STORAGE_KEY, String(now))
  } catch {
    // Storage threw (private mode, quota): reload anyway, once per call.
  }
  env.reload()
  return true
}

/** For error boundaries: reloads when `error` is a missing-chunk failure. */
export function reloadOnChunkError(error: unknown, env?: Env) {
  return isChunkLoadError(error) && reloadOnce(env)
}

/** Vite fires `vite:preloadError` when a dynamic import's chunk fails. */
export function watchChunkLoadErrors() {
  window.addEventListener("vite:preloadError", (event) => {
    // Swallow the error only when the reload takes over; otherwise it
    // propagates to the route's error screen as usual.
    if (reloadOnce()) event.preventDefault()
  })
}
