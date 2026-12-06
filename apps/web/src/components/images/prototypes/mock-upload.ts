type MockUploadOptions = {
  onProgress: (progress: number) => void
  signal: AbortSignal
  /** Fails partway through, like a dropped connection. */
  fail?: boolean
}

function abortError() {
  return new DOMException("Aborted", "AbortError")
}

/** Resolves after `ms`, or rejects at once when the signal aborts. */
export function wait(ms: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(abortError())
      return
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort)
      resolve()
    }, ms)
    function onAbort() {
      clearTimeout(timer)
      reject(abortError())
    }
    signal?.addEventListener("abort", onAbort, { once: true })
  })
}

/**
 * Stands in for the signed PUT: about two seconds of uneven progress, then a
 * short "finalizing" beat at 100%. Aborting rejects with an AbortError, the
 * same as `putFile`.
 */
export async function mockUpload(
  _blob: Blob,
  { onProgress, signal, fail = false }: MockUploadOptions
) {
  const total = 1700
  const failAt = 0.62
  const started = performance.now()

  await new Promise<void>((resolve, reject) => {
    const timer = setInterval(() => {
      // Ease-in-out so the ring is not a metronome.
      const t = Math.min(1, (performance.now() - started) / total)
      onProgress(Math.round(t * t * (3 - 2 * t) * 100))
      if (fail && t >= failAt) {
        stop()
        reject(new Error("Não foi possível enviar o arquivo. Tente novamente."))
      } else if (t >= 1) {
        stop()
        resolve()
      }
    }, 60)

    function stop() {
      clearInterval(timer)
      signal.removeEventListener("abort", onAbort)
    }
    function onAbort() {
      stop()
      reject(abortError())
    }

    if (signal.aborted) onAbort()
    else signal.addEventListener("abort", onAbort, { once: true })
  })

  // Everything is sent; the server is still finalizing and cannot be aborted.
  await wait(350)
}
