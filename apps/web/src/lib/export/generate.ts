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
  resolve: (bytes: Uint8Array) => void
  reject: (error: unknown) => void
}

let worker: Worker | null = null
// A worker that failed to start is not tried again in this page's life.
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

/** The worker could not run at all: its requests run here, on the main thread. */
function fallBack() {
  workerUnavailable = true
  discardWorker()
  const stranded = [...pending.values()]
  pending.clear()
  for (const request of stranded) {
    renderExportDocument(request.doc).then(request.resolve, request.reject)
  }
}

function getWorker(): Worker | null {
  if (workerUnavailable || typeof Worker === "undefined") return null
  if (worker) return worker
  try {
    const created = new Worker(new URL("./export.worker.ts", import.meta.url), {
      type: "module",
    })
    created.addEventListener(
      "message",
      (event: MessageEvent<ExportWorkerResponse>) => {
        const message = event.data
        const request = pending.get(message.id)
        // Late answer of a cancelled export: nobody is waiting for it.
        if (!request) return
        pending.delete(message.id)
        if ("error" in message) request.reject(new Error(message.error))
        else request.resolve(message.bytes)
      }
    )
    // An error event outside a request means the script did not even load.
    created.addEventListener("error", (event) => {
      event.preventDefault()
      if (worker === created) fallBack()
    })
    created.addEventListener("messageerror", () => {
      if (worker === created) fallBack()
    })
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
  if (!active) return renderExportDocument(doc)
  return new Promise<Uint8Array>((resolve, reject) => {
    const id = nextId++
    pending.set(id, { doc, resolve, reject })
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
  return new Blob([new Uint8Array(bytes)], {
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
