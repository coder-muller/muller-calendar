/*
 * The legal pages (/terms, /privacy), after Linear's terms page: the header,
 * then one 624px column. No sidebar, no progress, no motion beyond a single
 * quiet entrance of the column on first mount (CSS `animate-rise`: opacity and
 * an 8px rise, 240ms, plain fade under reduced motion). Switching document is
 * a plain navigation.
 */
import { getRouteApi, useLocation } from "@tanstack/react-router"
import { useEffect } from "react"

import { cn } from "@workspace/ui/lib/utils"

import { LEGAL_DOCUMENTS } from "@/lib/legal/documents"
import type { LegalSlug } from "@/lib/legal/types"
import { LEGAL_CONTACT_EMAIL } from "@/lib/legal/contact"
import { siteName } from "@/lib/site"

import { LegalDocumentView } from "./legal-document"
import { LegalInline } from "./legal-inline"
import { LegalTopBar, PAGE_GUTTER } from "./legal-top-bar"

const route = getRouteApi("/_legal")

/** Title and description of the page, restored when the layout unmounts. */
function useDocumentMeta(slug: LegalSlug) {
  useEffect(() => {
    const doc = LEGAL_DOCUMENTS[slug]
    const previousTitle = document.title
    document.title = `${doc.title} · ${siteName}`

    let meta = document.head.querySelector<HTMLMetaElement>(
      'meta[name="description"]'
    )
    const created = !meta
    if (!meta) {
      meta = document.createElement("meta")
      meta.name = "description"
      document.head.append(meta)
    }
    const previousDescription = meta.content
    meta.content = doc.description.replace(/\*\*|\[([^\]]+)\]\([^)]*\)/g, "$1")

    return () => {
      document.title = previousTitle
      if (created) meta.remove()
      else meta.content = previousDescription
    }
  }, [slug])
}

export function LegalLayout() {
  // Only the path picks the document: a hash change must not re-render it.
  const pathname = useLocation({ select: (location) => location.pathname })
  const slug: LegalSlug = pathname.startsWith("/privacy") ? "privacy" : "terms"
  const { getSession } = route.useRouteContext()

  useDocumentMeta(slug)

  return (
    <div className="min-h-dvh overflow-x-clip bg-background text-foreground">
      <LegalTopBar getSessionLookup={getSession} />
      <main
        className={cn(
          "pt-16 pb-24 sm:pt-24 sm:pb-32 md:pt-36 lg:pt-[12.75rem]",
          PAGE_GUTTER
        )}
      >
        <div className="mx-auto w-full max-w-[624px] animate-rise [--rise:8px]">
          <LegalDocumentView slug={slug} />
          <footer className="mt-14 border-t border-border pt-6 text-sm leading-relaxed text-muted-foreground sm:mt-20">
            <LegalInline
              text={`Dúvidas? Escreva para [${LEGAL_CONTACT_EMAIL}](mailto:${LEGAL_CONTACT_EMAIL}).`}
            />
          </footer>
        </div>
      </main>
    </div>
  )
}
