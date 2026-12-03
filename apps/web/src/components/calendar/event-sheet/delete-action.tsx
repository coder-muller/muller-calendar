import { DeleteButton } from "@/components/calendar/event-sheet/delete-button"
import {
  useDeleteFlow,
  type DeleteUndo,
} from "@/components/calendar/event-sheet/use-delete-flow"
import type { CalendarEvent } from "@/lib/calendar/types"

/**
 * The "Excluir" wired to deleting `event`: asks in place for a single event,
 * and leaves the question to the scope dialog for a series.
 */
export function DeleteAction({
  event,
  onDone,
  onRestore,
}: {
  event: CalendarEvent
  onDone: () => void
  onRestore: (undo: DeleteUndo) => void
}) {
  const flow = useDeleteFlow({ event, onDone, onRestore })
  return (
    <DeleteButton
      pending={flow.pending}
      confirmInPlace={event.series === null}
      onConfirm={() => void flow.run()}
    />
  )
}
