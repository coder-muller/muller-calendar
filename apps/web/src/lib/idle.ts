/**
 * Runs `task` once the browser is idle (or after `timeoutMs` at the latest, so
 * a busy page still gets it). Safari has no `requestIdleCallback`: a timer
 * stands in. Returns a cancel function. Used to preload code that a click or a
 * key will need, after the first paint.
 */
export function whenIdle(task: () => void, timeoutMs = 2000): () => void {
  if (typeof window.requestIdleCallback === "function") {
    const handle = window.requestIdleCallback(task, { timeout: timeoutMs })
    return () => window.cancelIdleCallback(handle)
  }
  const handle = window.setTimeout(task, Math.min(timeoutMs, 300))
  return () => window.clearTimeout(handle)
}
