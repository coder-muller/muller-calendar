import { useAskScope } from "@/components/calendar/event-sheet/scope-dialog"
import { apiErrorMessage } from "@/lib/api"
import { useDeleteEvent } from "@/lib/calendar/mutations"
import {
  toEventInput,
  type CalendarEvent,
  type EventInput,
  type SeriesScope,
} from "@/lib/calendar/types"
import { toast } from "@/lib/toast"

/**
 * How a deletion is taken back: the event restored by id (same id, author and
 * history), or the occurrence put back.
 */
export type DeleteUndo =
  | { kind: "restore"; eventId: string }
  | {
      kind: "occurrence"
      input: EventInput
      id: string
      eventId: string
      occurrence: Date
    }

/** The scopes on offer: the first occurrence's "following" is its "all". */
export function scopesFor(event: CalendarEvent): SeriesScope[] {
  return event.series?.isFirst ? ["this", "all"] : ["this", "following", "all"]
}

const DELETED: Record<SeriesScope, string> = {
  this: "Evento excluído",
  following: "Eventos excluídos",
  all: "Eventos excluídos",
}

export type DeleteOutcome = "deleted" | "cancelled" | "failed"

/**
 * Deleting an event: the grid drops it at once (the mutation is optimistic).
 * An occurrence of a series asks which ones go (that dialog is the
 * confirmation). The toast offers "Desfazer" for a single event (restored,
 * history included) and for one occurrence (put back); a wider delete has no
 * undo. Takes the event at call time, so one runner serves any event.
 */
export function useDeleteRunner({
  onRestore,
}: {
  onRestore: (undo: DeleteUndo) => void
}) {
  const { mutateAsync, isPending } = useDeleteEvent()
  const ask = useAskScope()

  async function run(event: CalendarEvent): Promise<DeleteOutcome> {
    const series = event.series
    let scope: SeriesScope | undefined
    if (series) {
      const picked = await ask({ action: "delete", allowed: scopesFor(event) })
      if (!picked) return "cancelled"
      scope = picked
    }

    try {
      await mutateAsync({
        id: event.id,
        eventId: event.eventId,
        scope,
        occurrence: series?.occurrence,
      })
    } catch (error) {
      toast.error(
        apiErrorMessage(
          error,
          "Não foi possível excluir o evento. Tente de novo."
        )
      )
      return "failed"
    }

    const undo: DeleteUndo | null = !series
      ? { kind: "restore", eventId: event.eventId }
      : scope === "this"
        ? {
            kind: "occurrence",
            input: toEventInput(event),
            id: event.id,
            eventId: event.eventId,
            occurrence: series.occurrence,
          }
        : null

    if (!undo) {
      toast.success(DELETED[scope ?? "all"])
    } else {
      let undone = false
      const toastId = toast.success("Evento excluído", {
        action: {
          label: "Desfazer",
          onClick: () => {
            // One undo per deletion: dismiss first, ignore a second click.
            if (undone) return
            undone = true
            toast.dismiss(toastId)
            onRestore(undo)
          },
        },
      })
    }
    return "deleted"
  }

  return { run, pending: isPending }
}

/** The runner bound to one event, for the sheet's own "Excluir". */
export function useDeleteFlow({
  event,
  onDone,
  onRestore,
}: {
  event: CalendarEvent
  onDone: () => void
  onRestore: (undo: DeleteUndo) => void
}) {
  const runner = useDeleteRunner({ onRestore })

  async function run() {
    if ((await runner.run(event)) === "deleted") onDone()
  }

  return { run, pending: runner.pending }
}
