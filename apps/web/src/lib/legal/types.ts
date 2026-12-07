/**
 * The shape of a legal document, kept as data so the page only lays it out.
 *
 * Inline text is a tiny markup, nothing more: `**bold**` and
 * `[label](href)`. An href starting with `/` is an in-app route, `#` a
 * section of the same page, anything else an external link.
 */
export type LegalSlug = "terms" | "privacy"

export type LegalBlock =
  | { type: "p"; text: string }
  | { type: "list"; items: readonly string[] }
  | {
      type: "table"
      caption: string
      columns: readonly string[]
      rows: readonly (readonly string[])[]
    }
  | { type: "note"; text: string }

export type LegalSection = {
  /** The anchor: stable, lowercase, no accents. */
  id: string
  title: string
  blocks: readonly LegalBlock[]
}

export type LegalDocument = {
  slug: LegalSlug
  title: string
  /** The opening paragraph under the title, and the meta description. */
  description: string
  /** ISO date (YYYY-MM-DD) the current version took effect. */
  updatedAt: string
  version: string
  sections: readonly LegalSection[]
}
