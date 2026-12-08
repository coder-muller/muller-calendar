/*
 * Every page's title, description and indexing policy, in one pure module.
 * Three consumers read it: the build (vite.config.ts bakes a <head> per page
 * into dist/_pages, because link scrapers and crawlers do not run JS), the
 * router (document.title on navigation) and the tests. No DOM and no "@/"
 * imports on purpose: the Vite config loads it outside the app's aliases.
 */

export const SITE_URL = "https://calendar.muller.sh"

export const DEFAULT_DESCRIPTION =
  "Agenda compartilhada para equipes: calendários por espaço, acesso por membro e o histórico de cada evento."

export type Page = {
  /** TanStack path; `$param` is one non-empty segment. */
  path: string
  /** The full document title. */
  title: string
  description?: string
  /** False adds noindex (meta tag and X-Robots-Tag header). */
  index: boolean
  /** Listed in sitemap.xml. */
  sitemap?: boolean
  /** ISO date of the last substantive change (sitemap lastmod). */
  lastmod?: string
}

const titled = (name: string) => `${name} · Müller Calendar`

export const NOT_FOUND_TITLE = titled("Página não encontrada")

export const PAGES: readonly Page[] = [
  {
    path: "/",
    title: "Müller Calendar · Agenda compartilhada para equipes",
    description: DEFAULT_DESCRIPTION,
    index: true,
    sitemap: true,
  },
  {
    path: "/terms",
    title: titled("Termos de Uso"),
    description:
      "As regras para usar o Müller Calendar: sua conta, seus espaços, o que é permitido e o que esperar do serviço.",
    index: true,
    sitemap: true,
    // Same as LEGAL_DOCUMENTS.terms.updatedAt (pages.test.ts keeps them equal).
    lastmod: "2026-12-07",
  },
  {
    path: "/privacy",
    title: titled("Política de Privacidade"),
    description:
      "Quais dados pessoais o Müller Calendar trata, por quê, por quanto tempo e como você exerce seus direitos.",
    index: true,
    sitemap: true,
    lastmod: "2026-12-07",
  },
  {
    path: "/sign-in",
    title: titled("Entrar"),
    description:
      "Entre no Müller Calendar com e-mail e senha ou com uma passkey e abra a agenda da sua equipe.",
    index: true,
  },
  {
    path: "/sign-up",
    title: titled("Criar conta"),
    description:
      "Crie sua conta no Müller Calendar e monte uma agenda compartilhada para a sua equipe.",
    index: true,
  },
  { path: "/forgot-password", title: titled("Recuperar senha"), index: false },
  { path: "/reset-password", title: titled("Nova senha"), index: false },
  { path: "/calendar", title: titled("Calendário"), index: false },
  { path: "/app", title: titled("Calendário"), index: false },
  { path: "/onboarding", title: titled("Primeiros passos"), index: false },
  { path: "/admin", title: titled("Administração"), index: false },
  { path: "/invite/$id", title: titled("Convite"), index: false },
  { path: "/settings", title: titled("Configurações"), index: false },
  { path: "/settings/space", title: titled("Geral"), index: false },
  { path: "/settings/members", title: titled("Membros"), index: false },
  // The old roles screen redirects to the members list.
  { path: "/settings/roles", title: titled("Membros"), index: false },
  { path: "/settings/invitations", title: titled("Convites"), index: false },
  { path: "/settings/account", title: titled("Conta"), index: false },
  { path: "/settings/audit", title: titled("Auditoria"), index: false },
  { path: "/settings/import", title: titled("Importar"), index: false },
  { path: "/settings/templates", title: titled("Modelos"), index: false },
]

const segmentsOf = (path: string) => path.split("/").filter(Boolean)

const isParam = (segment: string) => segment.startsWith("$")

/** Static segments beat `$param` ones, position by position. */
const specificity = (page: Page) =>
  segmentsOf(page.path).map((segment) => (isParam(segment) ? 1 : 0))

const compareSpecificity = (a: Page, b: Page) => {
  const left = specificity(a)
  const right = specificity(b)
  for (let i = 0; i < Math.min(left.length, right.length); i++) {
    if (left[i] !== right[i]) return left[i] - right[i]
  }
  return left.length - right.length
}

/** The pages in matching order: a static path always wins over a param one. */
export const MATCH_ORDER: readonly Page[] = PAGES.toSorted(compareSpecificity)

const matches = (page: Page, segments: string[]) => {
  const expected = segmentsOf(page.path)
  return (
    expected.length === segments.length &&
    expected.every((part, i) => isParam(part) || part === segments[i])
  )
}

/** The page for a URL pathname (trailing slash tolerant), if there is one. */
export function matchPage(pathname: string): Page | undefined {
  const segments = segmentsOf(pathname)
  return MATCH_ORDER.find((page) => matches(page, segments))
}

/** A file-name-safe name for the page's baked HTML (dist/_pages/<slug>.html). */
export function pageSlug(path: string) {
  const slug = segmentsOf(path)
    .map((segment) => segment.replace("$", "_"))
    .join("-")
  return slug || "index"
}
