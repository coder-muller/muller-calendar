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

  return useMutation({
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
    onError: (error, _input, context) => {
      if (context?.previous) {
        queryClient.setQueryData<HolidaySettings>(key, context.previous)
      }
      toast.error(
        apiErrorMessage(
          error,
          "Não foi possível salvar os feriados. Tente novamente."
        )
      )
    },
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: key }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.calendars(spaceId),
        }),
        queryClient.invalidateQueries({ queryKey: queryKeys.events(spaceId) }),
      ]),
  })
}
