import { useQueryClient } from "@tanstack/react-query"
import * as Haptics from "expo-haptics"
import { useCallback } from "react"
import {
  toEventInput,
  type CalendarEvent,
  type WireEvent,
} from "web/calendar/types"

import { useToast } from "@/components/toast"
import { useActiveSpaceId } from "@/features/spaces/api"
import { errorMessage } from "@/lib/api"
import { queryKeys } from "@/lib/query-keys"

import { useUpdateEvent } from "./event-api"
import { askSeriesScope } from "./series-scope"

/**
 * Moves an event by `minutes` (a drag in the hour grid). The cached windows
 * take the new times at once, so the block lands where it was dropped; the
 * server's answer (or an error) refreshes them. A series asks its scope
 * first; cancelling leaves everything as it was. Resolves to whether the
 * move went ahead.
 */
export function useMoveEvent() {
  const queryClient = useQueryClient()
  const spaceId = useActiveSpaceId()
  const update = useUpdateEvent()
  const toast = useToast()

  return useCallback(
    async (event: CalendarEvent, minutes: number): Promise<boolean> => {
      let scope: "this" | "following" | "all" | undefined
      if (event.series) {
        const chosen = await askSeriesScope({ title: "Mover evento repetido" })
        if (!chosen) return false
        scope = chosen
      }
      const shift = minutes * 60_000
      const start = new Date(event.start.getTime() + shift)
      const end = new Date(event.end.getTime() + shift)

      // Optimistic: only this occurrence moves on screen; the refetch after
      // the save brings the rest of a series along.
      queryClient.setQueriesData<WireEvent[]>(
        { queryKey: queryKeys.events(spaceId) },
        (list) =>
          Array.isArray(list)
            ? list.map((wire) =>
                wire.id === event.id
                  ? {
                      ...wire,
                      start: start.toISOString(),
                      end: end.toISOString(),
                    }
                  : wire
              )
            : list
      )
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
      update.mutate(
        { event, values: { ...toEventInput(event), start, end }, scope },
        {
          onError: (error) => {
            void Haptics.notificationAsync(
              Haptics.NotificationFeedbackType.Error
            )
            toast({
              message: errorMessage(error, "Não foi possível mover o evento."),
            })
          },
        }
      )
      return true
    },
    [queryClient, spaceId, toast, update]
  )
}
