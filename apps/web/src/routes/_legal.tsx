import { createFileRoute } from "@tanstack/react-router"

import { LegalLayout } from "@/components/legal/legal-layout"

/**
 * /terms and /privacy: public pages that share one layout (the header and the
 * document column), so the header stays mounted while the reader switches.
 */
export const Route = createFileRoute("/_legal")({
  component: LegalLayout,
})
