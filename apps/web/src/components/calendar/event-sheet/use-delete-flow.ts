import { apiErrorMessage } from "@/lib/api"
import { useDeleteEvent } from "@/lib/calendar/mutations"
import type { CalendarEvent, EventInput } from "@/lib/calendar/types"
import { toast } from "@/lib/toast"

/** Everything needed to create the event again. */
function toInput(event: CalendarEvent): EventInput {
  return {
    calendarId: event.calendarId,
    title: event.title,
    description: event.description ?? "",
    allDay: event.allDay,
    links: event.links,
    start: event.start,
    end: event.end,
  }
}

/**
 * Deleting an event: the grid drops it at once (the mutation is optimistic)
 * and the toast offers "Desfazer", which creates it again with the same data.
 */
export function useDeleteFlow({
  event,
  onDone,
  onRestore,
}: {
  event: CalendarEvent
  onDone: () => void
  onRestore: (input: EventInput) => void
}) {
  const remove = useDeleteEvent()

  async function run() {
    try {
      await remove.mutateAsync({ id: event.id })
    } catch (error) {
      toast.error(
        apiErrorMessage(
          error,
          "Não foi possível excluir o evento. Tente de novo."
        )
      )
      return
    }
    const input = toInput(event)
    let undone = false
    const toastId = toast("Evento excluído", {
      action: {
        label: "Desfazer",
        onClick: () => {
          // One undo per deletion: dismiss first, ignore a second click.
          if (undone) return
          undone = true
          toast.dismiss(toastId)
          onRestore(input)
        },
      },
    })
    onDone()
  }

  return { run, pending: remove.isPending }
}
