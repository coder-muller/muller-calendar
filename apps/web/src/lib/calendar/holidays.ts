import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import type { HolidayCategory } from "api/holidays"

import { api, apiErrorMessage, unwrap } from "@/lib/api"
import { spaceRequest } from "@/lib/calendar/queries"
import { queryKeys } from "@/lib/query-keys"
import { useActiveSpaceId } from "@/lib/spaces/use-active-space-id"
import { toast } from "@/lib/toast"

/** `GET /api/spaces/holidays`: the Brazilian-holidays calendar of the space. */
export type HolidaySettings = {
  enabled: boolean
  categories: HolidayCategory[]
}

/** Readable by any member; only whoever may edit the space changes it. */
export function useHolidaySettings() {
  const spaceId = useActiveSpaceId()

  return useQuery({
    queryKey: queryKeys.holidays(spaceId),
    queryFn: ({ signal }): Promise<HolidaySettings> =>
      unwrap(api.api.spaces.holidays.$get({}, spaceRequest(spaceId, signal))),
    enabled: spaceId !== null,
  })
}

/**
 * Optimistic: the switch and the checkboxes answer before the server does,
 * and a refusal puts back what was there with a toast. Settling refreshes
 * the calendars and events too, since turning it on or off adds or removes a
 * whole calendar (and its dates) for everyone.
 */
export function useUpdateHolidaySettings() {
  const queryClient = useQueryClient()
  const spaceId = useActiveSpaceId()
  const key = queryKeys.holidays(spaceId)
  const mutationKey = ["holidays", "update", spaceId] as const
  // The current mutation counts itself while its callbacks run, so 1 means
  // that no newer one is queued behind it.
  const isLatest = () => queryClient.isMutating({ mutationKey }) <= 1

  return useMutation({
    mutationKey,
    // One at a time per space, in click order; `onMutate` still runs at once,
    // so the optimistic state never waits for the network.
    scope: { id: `holidays-${spaceId}` },
    mutationFn: (input: HolidaySettings): Promise<HolidaySettings> =>
      unwrap(
        api.api.spaces.holidays.$put({ json: input }, spaceRequest(spaceId))
      ),
    onMutate: async (input) => {
      await queryClient.cancelQueries({ queryKey: key })
      const previous = queryClient.getQueryData<HolidaySettings>(key)
      queryClient.setQueryData<HolidaySettings>(key, input)
      return { previous }
    },
    onSuccess: (saved) => {
      if (isLatest()) queryClient.setQueryData<HolidaySettings>(key, saved)
    },
    onError: (error, _input, context) => {
      // A newer toggle already built on top of this one: putting `previous`
      // back would undo it, and it settles the cache by itself.
      if (isLatest() && context?.previous) {
        queryClient.setQueryData<HolidaySettings>(key, context.previous)
      }
      toast.error(
        apiErrorMessage(
          error,
          "Não foi possível salvar os feriados. Tente novamente."
        )
      )
    },
    onSettled: async () => {
      // Refetching while a newer toggle is in flight would bring back a
      // state older than what the person sees.
      if (!isLatest()) return
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: key }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.calendars(spaceId),
        }),
        queryClient.invalidateQueries({ queryKey: queryKeys.events(spaceId) }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.eventSearches(spaceId),
        }),
      ])
    },
  })
}
