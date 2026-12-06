import type { ExportDocument } from "./document"
import type { ExportWorkerRequest, ExportWorkerResponse } from "./export.worker"
import { EXPORT_FORMAT_COPY, type ExportFormat } from "./options"

/**
 * Makes the export file in a Web Worker (created once, on first use) so the
 * page never freezes. If the worker cannot start or breaks, the export fails
 * with a user-facing error; the next export starts a fresh worker.
 */

type Pending = {
  signal?: AbortSignal
  resolve: (bytes: Uint8Array) => void
  reject: (error: unknown) => void
}

let worker: Worker | null = null
let nextId = 1
const pending = new Map<number, Pending>()

const EXPORT_FAILED = "Falha ao gerar o arquivo."

function abortError() {
  return new DOMException("A exportação foi cancelada.", "AbortError")
}

function discardWorker() {
  worker?.terminate()
  worker = null
}

/** The worker broke: its requests fail, the next export starts a new one. */
function failWorker() {
  discardWorker()
  const failed = [...pending.values()]
  pending.clear()
  for (const request of failed) {
    request.reject(new Error(EXPORT_FAILED))
  }
}

function getWorker(): Worker {
  if (worker) return worker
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
  const broke = () => {
    if (worker !== created) return
    failWorker()
  }
  created.addEventListener("error", (event) => {
    event.preventDefault()
    broke()
  })
  created.addEventListener("messageerror", broke)
  worker = created
  return created
}

function render(
  doc: ExportDocument,
  signal?: AbortSignal
): Promise<Uint8Array> {
  return new Promise<Uint8Array>((resolve, reject) => {
    let active: Worker
    try {
      active = getWorker()
    } catch {
      reject(new Error(EXPORT_FAILED))
      return
    }
    const id = nextId++
    pending.set(id, { signal, resolve, reject })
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
      if (pending.delete(id)) {
        reject(new Error(EXPORT_FAILED))
        discardWorker()
      }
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
  try {
    const request: ExportWorkerRequest = { warm: format }
    // oxlint-disable-next-line unicorn/require-post-message-target-origin
    getWorker().postMessage(request)
  } catch {
    // The export itself reports a worker that cannot run.
  }
}
