import { useCallback } from "react"

import { useAskScope } from "@/components/calendar/event-sheet/scope-dialog"
import { scopesFor } from "@/components/calendar/event-sheet/use-delete-flow"
import { apiErrorMessage } from "@/lib/api"
import { usePreviewEvent, useUpdateEvent } from "@/lib/calendar/mutations"
import { toEventInput } from "@/lib/calendar/types"
import type { VisibleEvent } from "@/lib/calendar/types"
import { toast } from "@/lib/toast"

/**
 * Commits a drop (drag, resize or keyboard move) of an event to new times.
 * An occurrence of a series keeps the dropped position while the scope is
 * asked, and goes back to where it was when the question is cancelled. Never
 * rejects: a failure is toasted. Resolves once the move has settled.
 */
export function useMoveEvent(failure: string) {
  const { mutateAsync } = useUpdateEvent()
  const preview = usePreviewEvent()
  const ask = useAskScope()

  return useCallback(
    async (event: VisibleEvent, start: Date, end: Date): Promise<void> => {
      const series = event.series
      let held: ReturnType<typeof preview> | null = null
      let scope
      if (series) {
        held = preview(event.id, { start, end })
        scope = await ask({ action: "move", allowed: scopesFor(event) })
        if (!scope) {
          held.restore()
          return
        }
      }

      try {
        await mutateAsync({
          ...toEventInput(event),
          start,
          end,
          id: event.id,
          eventId: event.eventId,
          scope: scope ?? undefined,
          occurrence: series?.occurrence,
          rollbackTo: held?.original,
        })
      } catch (error) {
        toast.error(apiErrorMessage(error, failure))
      }
    },
    [mutateAsync, preview, ask, failure]
  )
}
