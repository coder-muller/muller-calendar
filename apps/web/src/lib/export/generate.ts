import type { ExportDocument } from "./document"
import type { ExportWorkerRequest, ExportWorkerResponse } from "./export.worker"
import { EXPORT_FORMAT_COPY, type ExportFormat } from "./options"
import { preloadRenderer, renderExportDocument } from "./render"

/**
 * Makes the export file in a Web Worker (created once, on first use) so the
 * page never freezes; where workers are missing or fail to start, the same
 * renderers run on the main thread instead.
 */

type Pending = {
  doc: ExportDocument
  signal?: AbortSignal
  resolve: (bytes: Uint8Array) => void
  reject: (error: unknown) => void
}

let worker: Worker | null = null
// A worker that failed before ever answering is not tried again in this
// page's life; one that broke later is simply replaced on the next export.
let workerUnavailable = false
let nextId = 1
const pending = new Map<number, Pending>()

function abortError() {
  return new DOMException("A exportação foi cancelada.", "AbortError")
}

function discardWorker() {
  worker?.terminate()
  worker = null
}

/**
 * Settles with the promise, or rejects with an AbortError as soon as the
 * signal aborts (the work may keep running; its result is dropped).
 */
function untilAborted<T>(
  promise: Promise<T>,
  signal?: AbortSignal
): Promise<T> {
  if (!signal) return promise
  return new Promise<T>((resolve, reject) => {
    if (signal.aborted) {
      reject(abortError())
      return
    }
    const onAbort = () => reject(abortError())
    signal.addEventListener("abort", onAbort, { once: true })
    promise.then(
      (value) => {
        signal.removeEventListener("abort", onAbort)
        resolve(value)
      },
      (error: unknown) => {
        signal.removeEventListener("abort", onAbort)
        reject(error)
      }
    )
  })
}

/** The worker could not run at all: its requests run here, on the main thread. */
function fallBack() {
  workerUnavailable = true
  discardWorker()
  const stranded = [...pending.values()]
  pending.clear()
  for (const request of stranded) {
    untilAborted(renderExportDocument(request.doc), request.signal).then(
      request.resolve,
      request.reject
    )
  }
}

/** The worker broke after working: its requests fail, the next export starts a new one. */
function replaceWorker() {
  discardWorker()
  const failed = [...pending.values()]
  pending.clear()
  for (const request of failed) {
    request.reject(new Error("Falha ao gerar o arquivo."))
  }
}

function getWorker(): Worker | null {
  if (workerUnavailable || typeof Worker === "undefined") return null
  if (worker) return worker
  try {
    const created = new Worker(new URL("./export.worker.ts", import.meta.url), {
      type: "module",
    })
    let answered = false
    created.addEventListener(
      "message",
      (event: MessageEvent<ExportWorkerResponse>) => {
        answered = true
        const message = event.data
        const request = pending.get(message.id)
        // Late answer of a cancelled export: nobody is waiting for it.
        if (!request) return
        pending.delete(message.id)
        if ("error" in message) request.reject(new Error(message.error))
        else request.resolve(message.bytes)
      }
    )
    const broke = () => {
      if (worker !== created) return
      // Before its first answer the worker never ran: stop using workers.
      if (answered) replaceWorker()
      else fallBack()
    }
    created.addEventListener("error", (event) => {
      event.preventDefault()
      broke()
    })
    created.addEventListener("messageerror", broke)
    worker = created
    return created
  } catch {
    workerUnavailable = true
    return null
  }
}

function render(
  doc: ExportDocument,
  signal?: AbortSignal
): Promise<Uint8Array> {
  const active = getWorker()
  if (!active) return untilAborted(renderExportDocument(doc), signal)
  return new Promise<Uint8Array>((resolve, reject) => {
    const id = nextId++
    pending.set(id, { doc, signal, resolve, reject })
    signal?.addEventListener(
      "abort",
      () => {
        if (!pending.delete(id)) return
        reject(abortError())
        // Nothing else running: stop the work instead of letting it finish.
        if (pending.size === 0) discardWorker()
      },
      { once: true }
    )
    const request: ExportWorkerRequest = { id, doc }
    try {
      // A Worker, not a window: there is no origin to name.
      // oxlint-disable-next-line unicorn/require-post-message-target-origin
      active.postMessage(request)
    } catch {
      // The document could not be cloned or the worker is gone.
      if (pending.has(id)) fallBack()
    }
  })
}

/** The finished file, typed with the format's mime. Rejects with an AbortError on abort. */
export async function generateExportFile(
  doc: ExportDocument,
  options: { signal?: AbortSignal } = {}
): Promise<Blob> {
  const { signal } = options
  if (signal?.aborted) throw abortError()
  const bytes = await render(doc, signal)
  if (signal?.aborted) throw abortError()
  // The renderers return plain ArrayBuffer-backed bytes: no copy needed.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  return new Blob([bytes as Uint8Array<ArrayBuffer>], {
    type: EXPORT_FORMAT_COPY[doc.format].mime,
  })
}

/** Warms the worker and that format's code, so the export itself starts fast. */
export function preloadExportRenderer(format: ExportFormat): void {
  const active = getWorker()
  if (active) {
    const request: ExportWorkerRequest = { warm: format }
    // oxlint-disable-next-line unicorn/require-post-message-target-origin
    active.postMessage(request)
    return
  }
  preloadRenderer(format).catch(() => {})
}
