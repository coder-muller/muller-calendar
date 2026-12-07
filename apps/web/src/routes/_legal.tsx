import { createFileRoute } from "@tanstack/react-router"

import { LegalLayout } from "@/components/legal/legal-layout"
import { validateLegalSearch } from "@/components/legal/legal-text"

/**
 * /terms and /privacy: public pages that share one layout, so the top bar and
 * the document tabs stay mounted while the reader switches. The layout reads
 * the path itself (a crossfade needs the leaving document to keep its props),
 * and `ver=resumo` is the short reading mode.
 */
export const Route = createFileRoute("/_legal")({
  validateSearch: validateLegalSearch,
  component: LegalLayout,
})
