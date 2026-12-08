import { queryOptions, useQuery } from "@tanstack/react-query"

import { api, unwrap } from "@/lib/api"
import { spaceRequest } from "@/lib/calendar/queries"
import { queryKeys } from "@/lib/query-keys"
import { useActiveSpaceId } from "@/lib/spaces/use-active-space-id"
import type { Template } from "@/lib/templates/types"

export function templatesQueryOptions(spaceId: string | null) {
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
