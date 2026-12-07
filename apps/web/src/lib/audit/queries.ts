import type { AuditPage, AuditSnapshot } from "api/audit-shared"
import {
  keepPreviousData,
  useInfiniteQuery,
  useQuery,
} from "@tanstack/react-query"

import { api, unwrap } from "@/lib/api"
import type { AuditSearch } from "@/lib/audit/search"
import { spaceRequest } from "@/lib/calendar/queries"
import { queryKeys } from "@/lib/query-keys"
import { useActiveSpaceId } from "@/lib/spaces/use-active-space-id"

/**
 * The audit log, newest first, one page at a time (`nextCursor` is opaque).
 * Changing a filter keeps the old list on screen (`isPlaceholderData`) until
 * the new one lands, so the screen dims instead of flashing a skeleton.
 *
 * Always stale: the tab that makes a change does not hear its own realtime
 * signal, so a visit has to ask again to see what that tab just did.
 */
export function useAuditLog(filters: AuditSearch) {
  const spaceId = useActiveSpaceId()

  return useInfiniteQuery({
    queryKey: queryKeys.auditLog(spaceId, filters),
    queryFn: ({ pageParam, signal }): Promise<AuditPage> =>
      unwrap(
        api.api.spaces.audit.$get(
          {
            query: {
              ...(filters.risk ? { risk: filters.risk } : {}),
              ...(filters.domain ? { domain: filters.domain } : {}),
              ...(filters.actor ? { actorId: filters.actor } : {}),
              ...(pageParam ? { cursor: pageParam } : {}),
            },
          },
          spaceRequest(spaceId, signal)
        )
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    placeholderData: keepPreviousData,
    staleTime: 0,
    enabled: spaceId !== null,
  })
}

/**
 * The data snapshot of one audit entry. Lazy (`enabled` is the caller's
 * "opened" flag) and cached for good: a snapshot never changes once written.
 */
export function useAuditSnapshot(entryId: string, enabled: boolean) {
  const spaceId = useActiveSpaceId()

  return useQuery({
    queryKey: queryKeys.auditSnapshot(spaceId, entryId),
    queryFn: ({ signal }): Promise<AuditSnapshot> =>
      unwrap(
        api.api.spaces.audit[":entryId"].snapshot.$get(
          { param: { entryId } },
          spaceRequest(spaceId, signal)
        )
      ),
    staleTime: Infinity,
    gcTime: 10 * 60_000,
    enabled: enabled && spaceId !== null,
  })
}
