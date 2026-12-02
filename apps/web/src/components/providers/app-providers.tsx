import type { ReactNode } from "react"
import { QueryClientProvider } from "@tanstack/react-query"

import { AppToaster } from "@/components/shell/app-toaster"
import { queryClient } from "@/lib/query-client"

/**
 * What every signed-in screen and the public invite page share: the query
 * cache and the toaster. Mounted by the `_authed` and `invite` route chunks
 * (never both at once), so guest pages do not download either.
 */
export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>
      {children}
      <AppToaster />
    </QueryClientProvider>
  )
}
