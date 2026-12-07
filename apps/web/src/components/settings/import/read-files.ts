import { MAXIMUM_IMPORT_ICS_CHARS } from "api/calendar-import"
import { strFromU8, unzip } from "fflate"

/** What every .zip may inflate to, all files together. */
const MAXIMUM_ZIP_BYTES = 200 * 1024 * 1024

/** One .ics found in what the person picked, or why it could not be read. */
export type ImportSource = {
  /** File name without the folder and the extension. */
  name: string
  ics: string | null
  /** Plain pt-BR sentence, set exactly when `ics` is null. */
  error: string | null
}

const TOO_LARGE = "Este arquivo é grande demais para importar."
const UNREADABLE = "Não deu para abrir este arquivo."

/** Zips from Windows tools may separate folders with a backslash. */
function segmentsOf(path: string): string[] {
  return path.split(/[\\/]/)
}

function baseName(path: string): string {
  return (segmentsOf(path).pop() ?? path).replace(/\.(ics|zip)$/i, "")
}

/** A real .ics: not a folder, not macOS junk, not a dotfile. */
export function isIcsPath(path: string): boolean {
  if (!/\.ics$/i.test(path)) return false
  return segmentsOf(path).every(
    (segment) =>
      segment !== "" && segment !== "__MACOSX" && !segment.startsWith(".")
  )
}

function decode(bytes: Uint8Array): string {
  const text = strFromU8(bytes)
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text
}

function toSource(name: string, bytes: Uint8Array): ImportSource {
  if (bytes.byteLength > MAXIMUM_IMPORT_ICS_CHARS) {
    return { name, ics: null, error: TOO_LARGE }
  }
  const ics = decode(bytes)
  if (ics.length > MAXIMUM_IMPORT_ICS_CHARS) {
    return { name, ics: null, error: TOO_LARGE }
  }
  return { name, ics, error: null }
}

/** The .ics files of a .zip, inflated off the main thread. */
async function readZip(file: File): Promise<ImportSource[]> {
  const data = new Uint8Array(await file.arrayBuffer())
  const oversized: string[] = []
  let total = 0
  let overflow = false

  const entries = await new Promise<Record<string, Uint8Array>>(
    (resolve, reject) => {
      unzip(
        data,
        {
          // Decided from the headers, before anything is inflated.
          filter: (entry) => {
            if (!isIcsPath(entry.name)) return false
            if (entry.originalSize > MAXIMUM_IMPORT_ICS_CHARS) {
              oversized.push(entry.name)
              return false
            }
            total += entry.originalSize
            if (total > MAXIMUM_ZIP_BYTES) {
              overflow = true
              return false
            }
            return true
          },
        },
        (error, files) => (error ? reject(error) : resolve(files))
      )
    }
  )

  if (overflow)
    return [{ name: baseName(file.name), ics: null, error: TOO_LARGE }]

  const sources = Object.entries(entries)
    .toSorted(([a], [b]) => a.localeCompare(b, "pt-BR"))
    .map(([path, bytes]) => toSource(baseName(path), bytes))
  for (const path of oversized) {
    sources.push({ name: baseName(path), ics: null, error: TOO_LARGE })
  }

  if (sources.length === 0) {
    return [
      {
        name: baseName(file.name),
        ics: null,
        error: "Este .zip não tem nenhum arquivo .ics dentro.",
      },
    ]
  }
  return sources
}

/**
 * Everything the person picked or dropped, as .ics texts: a .zip is opened
 * (only its .ics files count), a plain .ics is read as it is. A file that
 * fails stays in the list with its reason, so the others still go on.
 */
export async function readImportFiles(
  files: readonly File[]
): Promise<ImportSource[]> {
  const sources: ImportSource[] = []

  for (const file of files) {
    // Files are read one by one so only one is ever inflated in memory.
    try {
      if (/\.zip$/i.test(file.name)) {
        // oxlint-disable-next-line no-await-in-loop
        sources.push(...(await readZip(file)))
      } else if (/\.ics$/i.test(file.name)) {
        if (file.size > MAXIMUM_IMPORT_ICS_CHARS) {
          sources.push({
            name: baseName(file.name),
            ics: null,
            error: TOO_LARGE,
          })
        } else {
          // oxlint-disable-next-line no-await-in-loop
          const bytes = new Uint8Array(await file.arrayBuffer())
          sources.push(toSource(baseName(file.name), bytes))
        }
      }
    } catch {
      sources.push({ name: baseName(file.name), ics: null, error: UNREADABLE })
    }
  }

  return sources
}
