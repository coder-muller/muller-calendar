import type { ExportDocument } from "../document"
import type { ExportFormat } from "../options"

/**
 * Makes the file for a document. Each format is its own dynamic import, so
 * its library is its own chunk, downloaded only when that format is exported.
 */
export function renderExportDocument(doc: ExportDocument): Promise<Uint8Array> {
  if (doc.format === "pdf") return import("./pdf").then((m) => m.renderPdf(doc))
  if (doc.format === "xlsx")
    return import("./xlsx").then((m) => m.renderXlsx(doc))
  return import("./docx").then((m) => m.renderDocx(doc))
}

/** Downloads a format's code (and, for a PDF, its fonts) ahead of an export. */
export async function preloadRenderer(format: ExportFormat): Promise<void> {
  switch (format) {
    case "pdf": {
      const [, { loadPdfFonts }] = await Promise.all([
        import("./pdf"),
        import("./fonts"),
      ])
      await loadPdfFonts()
      return
    }
    case "xlsx":
      await import("./xlsx")
      return
    case "docx":
      await import("./docx")
      return
  }
}
