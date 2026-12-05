import {
  EXPORT_FORMAT_COPY,
  type ExportFormat,
  type ExportPeriod,
} from "./options"

const MAXIMUM_SLUG_LENGTH = 40

/** Letters NFD does not decompose into a base letter and a mark. */
const TRANSLITERATIONS: Record<string, string> = {
  ß: "ss",
  æ: "ae",
  Æ: "AE",
  œ: "oe",
  Œ: "OE",
  ø: "o",
  Ø: "O",
  ł: "l",
  Ł: "L",
  đ: "d",
  Đ: "D",
  þ: "th",
  Þ: "TH",
}

/**
 * "Família Müller" becomes "familia-muller": ASCII only, so the name is safe
 * in any file system, e-mail attachment or download header.
 */
function slugify(text: string): string {
  return text
    .replace(/[ßæœøłđþ]/gi, (letter) => TRANSLITERATIONS[letter] ?? letter)
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, MAXIMUM_SLUG_LENGTH)
    .replace(/-+$/g, "")
}

/**
 * "agenda-muller-2026-12-01-a-2026-12-31.pdf", or "agenda-muller-2026-12-05.pdf"
 * for one day. A name with nothing usable in it (only emoji, say) is left out.
 */
export function exportFileName(args: {
  spaceName: string
  period: ExportPeriod
  format: ExportFormat
}): string {
  const { spaceName, period, format } = args
  const slug = slugify(spaceName)
  const days =
    period.from === period.to ? period.from : `${period.from}-a-${period.to}`
  const base = slug === "" ? "agenda" : `agenda-${slug}`
  return `${base}-${days}.${EXPORT_FORMAT_COPY[format].extension}`
}
