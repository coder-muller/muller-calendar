/**
 * The fonts the PDF embeds: the app's own typefaces (Funnel Sans for text,
 * Geist Mono for times), both SIL OFL, kept next to their licences in
 * ./fonts. `new URL(…, import.meta.url)` is how Vite emits each file as an
 * asset fetched only when a PDF is made; the same line also reads the file
 * from disk under `bun test`.
 */
export type PdfFontBytes = {
  regular: Uint8Array
  semibold: Uint8Array
  mono: Uint8Array
}

async function load(url: URL): Promise<Uint8Array> {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`Fonte indisponível (${response.status}).`)
  return new Uint8Array(await response.arrayBuffer())
}

let cached: Promise<PdfFontBytes> | null = null

export function loadPdfFonts(): Promise<PdfFontBytes> {
  cached ??= Promise.all([
    load(new URL("./fonts/FunnelSans-Regular.ttf", import.meta.url)),
    load(new URL("./fonts/FunnelSans-SemiBold.ttf", import.meta.url)),
    load(new URL("./fonts/GeistMono-Regular.ttf", import.meta.url)),
  ]).then(([regular, semibold, mono]) => ({ regular, semibold, mono }))
  // A failed download must be retried by the next export.
  cached.catch(() => {
    cached = null
  })
  return cached
}
