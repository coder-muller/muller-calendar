import { useId, type ReactNode } from "react"
import { AnimatePresence, m, useReducedMotion } from "motion/react"

import { Button } from "@workspace/ui/components/button"
import { Spinner } from "@workspace/ui/components/spinner"

import { EASE_OUT_STRONG } from "@/lib/motion"

/** The pinned bottom of the panel: one button that says what it will do. */
export function ExportFooter({
  label,
  busy,
  disabled,
  onClick,
  note,
}: {
  /** The live sentence: what pressing the button will produce. */
  label: string
  busy: boolean
  disabled?: boolean
  onClick: () => void
  /** A small line under the button: a warning or why it is off. */
  note?: ReactNode
}) {
  const reduceMotion = useReducedMotion()
  const noteId = useId()
  const hidden = reduceMotion
    ? { opacity: 0 }
    : { opacity: 0, filter: "blur(2px)" }
  const shown = reduceMotion
    ? { opacity: 1 }
    : { opacity: 1, filter: "blur(0px)" }

  return (
    <div className="flex shrink-0 flex-col gap-2 px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
      <Button
        type="button"
        disabled={disabled}
        aria-busy={busy}
        aria-describedby={note ? noteId : undefined}
        onClick={() => {
          if (!busy) onClick()
        }}
        className="h-11 w-full rounded-lg px-4 text-sm font-semibold"
      >
        <span className="relative flex max-w-full min-w-0 justify-center">
          <AnimatePresence initial={false} mode="popLayout">
            <m.span
              key={busy ? "busy" : label}
              initial={hidden}
              animate={shown}
              exit={{ ...hidden, transition: { duration: 0.1 } }}
              transition={{ duration: 0.15, ease: EASE_OUT_STRONG }}
              className="flex min-w-0 items-center gap-2"
            >
              {busy ? (
                <>
                  <Spinner aria-hidden />
                  Gerando arquivo…
                </>
              ) : (
                <span className="truncate tabular-nums">{label}</span>
              )}
            </m.span>
          </AnimatePresence>
        </span>
      </Button>
      {note ? (
        <p
          id={noteId}
          aria-live="polite"
          className="text-center text-xs text-pretty text-muted-foreground"
        >
          {note}
        </p>
      ) : null}
    </div>
  )
}
