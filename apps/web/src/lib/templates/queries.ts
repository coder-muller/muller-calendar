import { queryOptions, useQuery, useQueryClient } from "@tanstack/react-query"
import { useEffect } from "react"

import { api, unwrap } from "@/lib/api"
import { whenIdle } from "@/lib/idle"
import { spaceRequest } from "@/lib/calendar/queries"
import { queryKeys } from "@/lib/query-keys"
import { useActiveSpaceId } from "@/lib/spaces/use-active-space-id"
import type { Template } from "@/lib/templates/types"

function templatesQueryOptions(spaceId: string | null) {
  return queryOptions({
    queryKey: queryKeys.templates(spaceId),
    queryFn: async ({ signal }): Promise<Template[]> =>
      (
        await unwrap(
          api.api.spaces.templates.$get({}, spaceRequest(spaceId, signal))
        )
      ).templates,
    enabled: spaceId !== null,
  })
}

/** The space's templates, by name (the API's order). */
export function useTemplates() {
  return useQuery(templatesQueryOptions(useActiveSpaceId()))
}

/**
 * Warms the templates once the first screen is ready, so the event form and
 * the palette find them without a wait. Never blocks anything.
 */
export function usePrefetchTemplates() {
  const queryClient = useQueryClient()
  const spaceId = useActiveSpaceId()
  useEffect(
    () =>
      whenIdle(() => {
        void queryClient.prefetchQuery(templatesQueryOptions(spaceId))
      }),
    [queryClient, spaceId]
  )
}
