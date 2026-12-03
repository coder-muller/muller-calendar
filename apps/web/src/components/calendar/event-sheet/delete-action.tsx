import { DeleteButton } from "@/components/calendar/event-sheet/delete-button"
import { useDeleteFlow } from "@/components/calendar/event-sheet/use-delete-flow"
import type { CalendarEvent, EventInput } from "@/lib/calendar/types"

/** The inline-confirm "Excluir" wired to deleting `event`. */
export function DeleteAction({
  event,
  onDone,
  onRestore,
}: {
  event: CalendarEvent
  onDone: () => void
  onRestore: (input: EventInput) => void
}) {
  const flow = useDeleteFlow({ event, onDone, onRestore })
  return (
    <DeleteButton pending={flow.pending} onConfirm={() => void flow.run()} />
  )
}
