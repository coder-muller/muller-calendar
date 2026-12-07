import { useCallback, useEffect, useRef } from "react"

import { cn } from "@workspace/ui/lib/utils"

import {
  DropzoneCard,
  FailureCard,
} from "@/components/settings/import/dropzone-card"
import { eventsLabel } from "@/components/settings/import/format"
import { ImportingCard } from "@/components/settings/import/importing-card"
import { ReadingCard } from "@/components/settings/import/reading-card"
import { ReviewCard } from "@/components/settings/import/review-card"
import { StepMorph } from "@/components/settings/import/step-morph"
import { SummaryCard } from "@/components/settings/import/summary-card"
import type { ImportFlow } from "@/components/settings/import/use-import-flow"
import { LeaveImportDialog } from "@/components/settings/import/use-leave-blocker"
import {
  useFileDrop,
  useImportHotkey,
  useLeaveGuard,
} from "@/components/settings/import/use-page-behaviours"

/** What a screen reader hears when the card changes under it. */
function announcement(flow: ImportFlow): string {
  const { state, totals } = flow
  switch (state.stage) {
    case "reading":
      return "Lendo os arquivos."
    case "review":
      return totals.checking
        ? ""
        : `${state.rows.length} ${state.rows.length === 1 ? "calendário pronto" : "calendários prontos"} para revisar. ${eventsLabel(totals.create)} ${totals.create === 1 ? "novo" : "novos"}.`
    case "importing":
      return "Importando."
    case "done": {
      const created = state.rows.reduce(
        (sum, row) =>
          sum + (row.run.state === "done" ? row.run.report.created : 0),
        0
      )
      const failed = state.rows.filter((row) => row.run.state === "failed")
      return `Importação concluída: ${eventsLabel(created)}.${failed.length > 0 ? ` ${failed.length} ${failed.length === 1 ? "calendário falhou" : "calendários falharam"}.` : ""}`
    }
    case "error":
      return state.failure?.title ?? ""
    default:
      return ""
  }
}

/** The card for one flow: the real one, or (in development) a demo one. */
export function ImportCardView({ flow }: { flow: ImportFlow }) {
  const { state } = flow
  const inputRef = useRef<HTMLInputElement>(null)
  const cardRef = useRef<HTMLElement>(null)
  const previousStage = useRef(state.stage)

  const openPicker = useCallback(() => inputRef.current?.click(), [])
  // Nothing new is taken in while any request is in flight (reading, dry
  // runs, commits, retries).
  const accepting = !flow.busy
  const dragging = useFileDrop(flow.pickFiles, accepting)
  useImportHotkey(openPicker, accepting)
  useLeaveGuard(flow.busy)

  // When the card turns into the next step, focus follows it, so a keyboard
  // or screen reader lands on the new content and not on a removed button.
  useEffect(() => {
    if (previousStage.current === state.stage) return
    previousStage.current = state.stage
    cardRef.current
      ?.querySelector<HTMLElement>(
        `[data-step="${state.stage}"] [data-focus-target]`
      )
      ?.focus({ preventScroll: true })
  }, [state.stage])

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        multiple
        accept=".zip,.ics,application/zip,text/calendar"
        className="hidden"
        tabIndex={-1}
        aria-hidden
        onChange={(event) => {
          flow.pickFiles(Array.from(event.target.files ?? []))
          // Picking the same file again must still fire a change.
          event.target.value = ""
        }}
      />
      <LeaveImportDialog active={flow.committing} />
      <output aria-live="polite" className="sr-only">
        {announcement(flow)}
      </output>
      <StepMorph
        stage={state.stage}
        label="Importar calendários"
        sectionRef={cardRef}
        className={cn(
          "transition-shadow duration-150 motion-reduce:transition-none",
          dragging && "ring-2 ring-foreground/15"
        )}
      >
        {state.stage === "empty" ? (
          <DropzoneCard dragging={dragging} onPick={openPicker} />
        ) : null}
        {state.stage === "reading" ? (
          <ReadingCard fileLabel={state.fileLabel} />
        ) : null}
        {state.stage === "review" ? (
          <ReviewCard flow={flow} onPick={openPicker} />
        ) : null}
        {state.stage === "importing" ? (
          <ImportingCard
            rows={state.rows.filter((row) => state.batch.includes(row.id))}
          />
        ) : null}
        {state.stage === "done" ? <SummaryCard flow={flow} /> : null}
        {state.stage === "error" && state.failure ? (
          <FailureCard
            failure={state.failure}
            dragging={dragging}
            onPick={openPicker}
            onRetry={state.failure.retryable ? flow.retryRead : undefined}
          />
        ) : null}
      </StepMorph>
    </>
  )
}
