import { useRef, useState } from "react"

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@workspace/ui/components/alert-dialog"
import { Button } from "@workspace/ui/components/button"

import { Kbd } from "@/components/calendar/event-peek/key-cap"
import type { VisibleEvent } from "@/lib/calendar/types"

/**
 * The central confirmation for a single event (a series asks through the
 * scope dialog instead). Focus starts on "Cancelar", the safe answer; a
 * second Delete or Backspace anywhere in the dialog confirms.
 */
export function DeleteConfirm({
  event,
  onCancel,
  onConfirm,
}: {
  event: VisibleEvent | null
  onCancel: () => void
  onConfirm: (event: VisibleEvent) => void
}) {
  const cancelRef = useRef<HTMLButtonElement>(null)
  // The text stays while the dialog fades out.
  const [shown, setShown] = useState(event)
  if (event && event !== shown) setShown(event)
  const current = event ?? shown
  const title = current?.title.trim() || "Sem título"

  return (
    <AlertDialog
      open={event !== null}
      onOpenChange={(open) => {
        if (!open) onCancel()
      }}
    >
      <AlertDialogContent
        size="sm"
        initialFocus={cancelRef}
        onKeyDown={(keyEvent) => {
          // Only while asked: the old event stays mounted during the exit.
          if (keyEvent.repeat || !event) return
          if (keyEvent.metaKey || keyEvent.ctrlKey || keyEvent.altKey) return
          if (keyEvent.key === "Delete" || keyEvent.key === "Backspace") {
            keyEvent.preventDefault()
            onConfirm(event)
          }
        }}
      >
        <AlertDialogHeader>
          <AlertDialogTitle className="[overflow-wrap:anywhere]">
            Excluir “{title}”?
          </AlertDialogTitle>
          <AlertDialogDescription>
            {current?.calendar.visibility === "private"
              ? "Ele sai da sua agenda. Dá para desfazer logo depois."
              : "Ele sai da agenda de todo o espaço. Dá para desfazer logo depois."}
          </AlertDialogDescription>
        </AlertDialogHeader>

        {/* Stacked, the main action first; focus starts on the safe one. */}
        <AlertDialogFooter className="group-data-[size=sm]/alert-dialog-content:grid-cols-1">
          <Button
            type="button"
            variant="destructive"
            size="lg"
            className="h-11 w-full rounded-lg px-4 sm:h-10"
            aria-keyshortcuts="Delete Backspace"
            onClick={() => event && onConfirm(event)}
          >
            Excluir
            <Kbd className="ml-1.5 border-destructive/25 bg-transparent text-destructive/80">
              ⌫
            </Kbd>
          </Button>
          <AlertDialogCancel
            ref={cancelRef}
            size="lg"
            className="h-11 w-full rounded-lg px-4 sm:h-10"
          >
            Cancelar
          </AlertDialogCancel>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
