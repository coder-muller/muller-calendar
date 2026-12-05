import { useId, type ReactNode } from "react"
import { AnimatePresence, m, useReducedMotion } from "motion/react"

import { Button } from "@workspace/ui/components/button"
import { Spinner } from "@workspace/ui/components/spinner"
import { cn } from "@workspace/ui/lib/utils"

import { EASE_OUT_STRONG } from "@/lib/motion"

export type ExportLabel = {
  /** What is exported: the part that may be cut short on a narrow phone. */
  main: string
  /** "em PDF": never cut, the format is the one thing that must stay. */
  suffix?: string
}

/** The pinned bottom of the panel: one button that says what it will do. */
export function ExportFooter({
  label,
  busy,
  pending,
  disabled,
  onClick,
  note,
}: {
  /** The live sentence: what pressing the button will produce. */
  label: ExportLabel
  busy: boolean
  /** The count is still on its way: muted, and the click is ignored. */
  pending?: boolean
  /** Really off: nothing valid to export. */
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
  const key = busy ? "busy" : `${label.main} ${label.suffix ?? ""}`

  return (
    <div className="flex shrink-0 flex-col gap-2 px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
      <Button
        type="button"
        disabled={disabled}
        aria-busy={busy || pending}
        // Not `disabled`: that would dim and undim on every period change.
        aria-disabled={pending && !busy ? true : undefined}
        aria-describedby={note ? noteId : undefined}
        onClick={() => {
          if (!busy && !pending) onClick()
        }}
        className="h-11 w-full rounded-lg px-4 text-sm font-semibold"
      >
        {/* Both labels share one cell, so the one leaving and the one
            arriving stay centred on each other. */}
        <span className="grid max-w-full min-w-0 grid-cols-[minmax(0,1fr)] justify-items-center">
          <AnimatePresence initial={false}>
            <m.span
              key={key}
              initial={hidden}
              animate={shown}
              exit={{ ...hidden, transition: { duration: 0.1 } }}
              transition={{ duration: 0.15, ease: EASE_OUT_STRONG }}
              className="col-start-1 row-start-1 flex max-w-full min-w-0 items-center gap-2"
            >
              {busy ? (
                <>
                  <Spinner aria-hidden />
                  Gerando arquivo…
                </>
              ) : (
                <span className="flex min-w-0 gap-[0.3em] tabular-nums">
                  <span
                    className={cn(
                      "truncate transition-opacity duration-150 motion-reduce:transition-none",
                      pending && "opacity-60"
                    )}
                  >
                    {label.main}
                  </span>
                  {label.suffix ? (
                    <span className="shrink-0">{label.suffix}</span>
                  ) : null}
                </span>
              )}
            </m.span>
          </AnimatePresence>
        </span>
      </Button>
      {/* A fixed two-line slot: a note coming or going never moves the sheet. */}
      <p
        id={noteId}
        aria-live="polite"
        className="min-h-[2lh] text-center text-xs text-pretty text-muted-foreground"
      >
        <AnimatePresence initial={false} mode="wait">
          {note ? (
            <m.span
              key={typeof note === "string" ? note : "note"}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{
                opacity: 0,
                transition: { duration: reduceMotion ? 0 : 0.1 },
              }}
              transition={{ duration: reduceMotion ? 0 : 0.15 }}
              className="block"
            >
              {note}
            </m.span>
          ) : null}
        </AnimatePresence>
      </p>
    </div>
  )
}
