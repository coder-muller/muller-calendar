import { useCallback, useEffect, useRef } from "react"

import { Skeleton } from "@workspace/ui/components/skeleton"
import { cn } from "@workspace/ui/lib/utils"

import {
  DropzoneCard,
  FailureCard,
} from "@/components/settings/import/dropzone-card"
import { eventsLabel } from "@/components/settings/import/format"
import { ImportingCard } from "@/components/settings/import/importing-card"
import { ReadingCard } from "@/components/settings/import/reading-card"
import { ReviewCard } from "@/components/settings/import/review-card"
import { SummaryCard } from "@/components/settings/import/summary-card"
import {
  useFileDrop,
  useImportHotkey,
  useLeaveGuard,
} from "@/components/settings/import/use-page-behaviours"
import {
  useImportFlow,
  type ImportFlow,
} from "@/components/settings/import/use-import-flow"
import type { Calendar } from "@/lib/calendar/types"
import { PageHeader } from "@/components/spaces/page-header"
import { useCalendars } from "@/lib/calendar/queries"
import { can, useCurrentSpace } from "@/lib/spaces/queries"

/** What a screen reader hears when the card changes under it. */
function announcement(flow: ImportFlow): string {
  const { state, totals } = flow
  switch (state.stage) {
    case "reading":
      return "Lendo os arquivos."
    case "review":
      return totals.checking
        ? ""
        : `${state.rows.length} ${state.rows.length === 1 ? "calendário pronto" : "calendários prontos"} para revisar. ${eventsLabel(totals.create)} novos.`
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

function ImportCard({
  calendars,
  canShare,
}: {
  calendars: readonly Calendar[]
  canShare: boolean
}) {
  const flow = useImportFlow({ calendars, canShare })
  const { state } = flow
  const inputRef = useRef<HTMLInputElement>(null)
  const cardRef = useRef<HTMLElement>(null)
  const previousStage = useRef(state.stage)

  const openPicker = useCallback(() => inputRef.current?.click(), [])
  const accepting = state.stage !== "reading" && state.stage !== "importing"
  const dragging = useFileDrop(flow.pickFiles, accepting)
  useImportHotkey(openPicker, accepting)
  useLeaveGuard(flow.busy)

  // When the card turns into the next step, focus follows it, so a keyboard
  // or screen reader lands on the new content and not on a removed button.
  useEffect(() => {
    if (previousStage.current === state.stage) return
    previousStage.current = state.stage
    cardRef.current
      ?.querySelector<HTMLElement>("[data-focus-target]")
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
      <output aria-live="polite" className="sr-only">
        {announcement(flow)}
      </output>
      <section
        ref={cardRef}
        aria-label="Importar calendários"
        className={cn(
          "overflow-hidden rounded-xl border bg-card transition-shadow duration-150",
          dragging && "ring-2 ring-foreground/15"
        )}
      >
        <div key={state.stage} className="animate-quiet-fade">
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
            <ImportingCard rows={state.rows} />
          ) : null}
          {state.stage === "done" ? <SummaryCard flow={flow} /> : null}
          {state.stage === "error" && state.failure ? (
            <FailureCard
              failure={state.failure}
              dragging={dragging}
              onPick={openPicker}
            />
          ) : null}
        </div>
      </section>
    </>
  )
}

/**
 * Configurações › Importar: one calm card that turns into each step of
 * bringing Google Agenda in (drop, review, import, result).
 */
export function ImportPage() {
  const calendars = useCalendars().data
  const space = useCurrentSpace().data

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Importar"
        description="Traga seus calendários do Google Agenda. Importar o mesmo arquivo de novo não duplica eventos."
      />
      {calendars && space ? (
        <ImportCard
          calendars={calendars}
          canShare={can(space.me, "calendar", "create")}
        />
      ) : (
        <Skeleton className="h-96 w-full rounded-xl" />
      )}
    </div>
  )
}
