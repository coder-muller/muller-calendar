import { useEffect, useRef } from "react"
import { useBlocker } from "@tanstack/react-router"

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@workspace/ui/components/alert-dialog"

/**
 * Leaving the page (a link, back) while calendars are being written would
 * cut the import short: ask first. The tab itself is guarded separately by
 * `useLeaveGuard` (`beforeunload`).
 */
export function LeaveImportDialog({ active }: { active: boolean }) {
  const leaving = useRef(false)
  const blocker = useBlocker({
    shouldBlockFn: () => true,
    disabled: !active,
    enableBeforeUnload: false,
    withResolver: true,
  })

  // The import ended while the question was open: the answer is "stay", and
  // the dialog must not linger with text about um import that is over.
  const { status, reset } = blocker
  useEffect(() => {
    if (!active && status === "blocked" && !leaving.current) reset?.()
  }, [active, status, reset])

  return (
    <AlertDialog
      open={blocker.status === "blocked"}
      onOpenChange={(open) => {
        if (!open && !leaving.current) blocker.reset?.()
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Sair durante um importação?</AlertDialogTitle>
          <AlertDialogDescription>
            Os calendários que faltam não serão importados. Os que já terminaram
            ficam salvos, e importar o mesmo arquivo de novo não duplica nada.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel size="lg" className="h-11 rounded-lg sm:h-10">
            Continuar importando
          </AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            size="lg"
            className="h-11 rounded-lg sm:h-10"
            onClick={() => {
              leaving.current = true
              blocker.proceed?.()
            }}
          >
            Sair mesmo assim
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
