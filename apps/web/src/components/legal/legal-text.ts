/**
 * Pure helpers for the legal pages: the inline markup parser and the small
 * formatters. No React here, so they are cheap to test.
 */

export type InlineNode =
  | { type: "text"; text: string }
  | { type: "bold"; children: InlineNode[] }
  | { type: "term"; label: string; key: string }
  | { type: "link"; label: string; href: string }

// In order: `[[label]]` / `[[label|key]]` (a glossary term), `**bold**` (which
// may hold terms and links), `[label](href)`. Hrefs hold no spaces or `)`.
const TOKEN =
  /\[\[([^\]|]+)(?:\|([^\]]+))?\]\]|\*\*([^*]+)\*\*|\[([^\]]+)\]\(([^)\s]+)\)/g

/** Splits the documents' inline markup into text, bold, term and link nodes. */
export function parseInline(text: string): InlineNode[] {
  const nodes: InlineNode[] = []
  let last = 0
  for (const match of text.matchAll(TOKEN)) {
    const start = match.index
    if (start > last) {
      nodes.push({ type: "text", text: text.slice(last, start) })
    }
    const [, termLabel, termKey, bold, linkLabel, href] = match
    if (termLabel !== undefined) {
      nodes.push({
        type: "term",
        label: termLabel,
        key: termKey ?? termLabel.toLowerCase(),
      })
    } else if (bold !== undefined) {
      nodes.push({ type: "bold", children: parseInline(bold) })
    } else {
      nodes.push({ type: "link", label: linkLabel ?? "", href: href ?? "" })
    }
    last = start + match[0].length
  }
  if (last < text.length) nodes.push({ type: "text", text: text.slice(last) })
  return nodes
}

type LinkTarget =
  | { kind: "route"; to: string; hash?: string }
  | { kind: "anchor"; id: string }
  | { kind: "mailto"; href: string }
  | { kind: "external"; href: string }

/** `/x` and `/x#y` are routes, `#y` the same page, the rest leaves the app. */
export function classifyHref(href: string): LinkTarget {
  if (href.startsWith("#")) return { kind: "anchor", id: href.slice(1) }
  if (href.startsWith("/")) {
    const [to = "/", hash] = href.split("#")
    return hash ? { kind: "route", to, hash } : { kind: "route", to }
  }
  if (href.startsWith("mailto:")) return { kind: "mailto", href }
  return { kind: "external", href }
}

const dateFormat = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "long",
  timeZone: "UTC",
})

/** "2026-12-07" -> "7 de dezembro de 2026". */
export function formatLegalDate(iso: string): string {
  return dateFormat.format(new Date(`${iso}T00:00:00Z`))
}

/**
 * A table cell that is an identifier (a cookie name), not prose: one token
 * with separators, like `sidebar_state` or `__Secure-better-auth.session_token`.
 */
export function isCodeCell(text: string): boolean {
  return (
    /^[A-Za-z0-9_.-]+$/.test(text) && /[_.-]/.test(text) && text.length >= 8
  )
}

/** The `ver` search param: only "resumo" is kept, "completo" is the default. */
export type LegalSearch = { ver?: "resumo" }

export function validateLegalSearch(
  search: Record<string, unknown>
): LegalSearch {
  return search.ver === "resumo" ? { ver: "resumo" } : {}
}
