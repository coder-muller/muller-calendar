import type { ExportDocument } from "./document"
import type { ExportFormat } from "./options"
import { preloadRenderer, renderExportDocument } from "./render"

/**
 * The export worker: files are made off the main thread so the page stays
 * responsive, and the heavy libraries load here, only when someone exports.
 */

export type ExportWorkerRequest =
  | { id: number; doc: ExportDocument }
  | { warm: ExportFormat }

export type ExportWorkerResponse =
  | { id: number; bytes: Uint8Array }
  | { id: number; error: string }

function reply(message: ExportWorkerResponse, transfer: Transferable[] = []) {
  self.postMessage(message, { transfer })
}

self.addEventListener("message", (event: MessageEvent<ExportWorkerRequest>) => {
  const request = event.data
  if ("warm" in request) {
    // A failed warm-up only means the real export loads the code itself.
    preloadRenderer(request.warm).catch(() => {})
    return
  }
  renderExportDocument(request.doc).then(
    (bytes) => {
      // Hand the buffer over instead of copying it, unless it is shared.
      const own =
        bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength
          ? bytes
          : bytes.slice()
      reply({ id: request.id, bytes: own }, [own.buffer])
    },
    (error: unknown) => {
      reply({
        id: request.id,
        error:
          error instanceof Error ? error.message : "Falha ao gerar o arquivo.",
      })
    }
  )
})
