import { useEffect, useRef, useState } from "react"

import { Button } from "@workspace/ui/components/button"
import { Spinner } from "@workspace/ui/components/spinner"
import { cn } from "@workspace/ui/lib/utils"

const CONFIRM_WINDOW_MS = 3000

/**
 * "Excluir" that asks once, in place: the first press turns the button into
 * "Confirmar exclusão" for three seconds (a thin line runs down the time that
 * is left); the second press deletes. No second modal for a reversible act:
 * the toast offers "Desfazer" afterwards. With `confirmInPlace` off (a series,
 * whose scope dialog is the confirmation) the first press deletes.
 */
export function DeleteButton({
  onConfirm,
  pending,
  confirmInPlace = true,
}: {
  onConfirm: () => void
  pending: boolean
  confirmInPlace?: boolean
}) {
  const [armed, setArmed] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const line = useRef<HTMLSpanElement>(null)

  function disarm() {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
    setArmed(false)
  }

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current)
    },
    []
  )

  // The countdown is time passing, so it is linear (and only a timer).
  useEffect(() => {
    if (!armed) return undefined
    const animation = line.current?.animate(
      [{ transform: "scaleX(1)" }, { transform: "scaleX(0)" }],
      { duration: CONFIRM_WINDOW_MS, easing: "linear", fill: "forwards" }
    )
    return () => animation?.cancel()
  }, [armed])

  return (
    <Button
      type="button"
      variant="ghost"
      size="lg"
      disabled={pending}
      aria-busy={pending || undefined}
      onClick={() => {
        if (!confirmInPlace) {
          onConfirm()
          return
        }
        if (!armed) {
          setArmed(true)
          timer.current = setTimeout(disarm, CONFIRM_WINDOW_MS)
          return
        }
        disarm()
        onConfirm()
      }}
      onBlur={disarm}
      className={cn(
        "relative h-11 overflow-hidden rounded-lg px-3 text-destructive hover:bg-destructive/10 hover:text-destructive",
        armed && "bg-destructive/15 hover:bg-destructive/20"
      )}
    >
      {pending ? <Spinner aria-hidden /> : null}
      <span key={armed ? "confirm" : "idle"} className="animate-quiet-fade">
        {armed ? "Confirmar exclusão" : "Excluir"}
      </span>
      {armed ? (
        <span
          ref={line}
          aria-hidden
          className="absolute inset-x-0 bottom-0 h-0.5 origin-left bg-destructive/60"
        />
      ) : null}
    </Button>
  )
}
