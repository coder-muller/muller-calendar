import { IconSearch } from "@tabler/icons-react"
import type { CalendarColor } from "api/calendar-shared"

import { cn } from "@workspace/ui/lib/utils"

import { calendarColorStyle } from "@/lib/calendar/colors"

const QUERY = "audiência"

type Hit = {
  id: string
  color: CalendarColor
  /** The title split around the match, so the match alone is semibold. */
  before: string
  match: string
  after: string
  day: string
  past?: boolean
}

const HITS: readonly Hit[] = [
  {
    id: "instrucao",
    color: "rose",
    before: "",
    match: "Audiência",
    after: " de instrução · Ramos",
    day: "Amanhã",
  },
  {
    id: "preparar",
    color: "blue",
    before: "Preparar ",
    match: "audiência",
    after: " Souza",
    day: "qui., 10 dez.",
  },
  {
    id: "conciliacao",
    color: "rose",
    before: "",
    match: "Audiência",
    after: " de conciliação · Teles",
    day: "ter., 15 dez.",
  },
  {
    id: "inicial",
    color: "rose",
    before: "",
    match: "Audiência",
    after: " inicial · Lima & Filhos",
    day: "seg., 23 nov.",
    past: true,
  },
  {
    id: "pauta",
    color: "amber",
    before: "Revisar pauta de ",
    match: "audiência",
    after: "s",
    day: "qua., 11 nov.",
    past: true,
  },
]

const FIRST_PAST = HITS.findIndex((hit) => hit.past)

const FORMATS = ["PDF", "Excel", "Word"] as const

/** The ⌘K palette in its "Lista" look: input, rows, one quiet label, no footer. */
export function FeatureSearch() {
  return (
    <div>
      <div className="flex h-14 items-center gap-3 border-b border-border/70 px-4">
        <IconSearch
          className="size-[18px] shrink-0 text-muted-foreground/70"
          stroke={1.75}
        />
        <span className="min-w-0 flex-1 truncate text-base">{QUERY}</span>
      </div>
      <div className="p-1.5">
        {HITS.map((hit, index) => (
          <div key={hit.id}>
            {index === FIRST_PAST && (
              <div className="px-3 pt-3 pb-1 text-xs text-muted-foreground/70">
                Anteriores
              </div>
            )}
            <div
              className={cn(
                "flex h-10 items-center gap-3 rounded-[8px] px-3",
                index === 0 && "bg-foreground/[0.05]"
              )}
            >
              <span
                className={cn(
                  "size-1.5 shrink-0 rounded-full",
                  calendarColorStyle(hit.color).dot
                )}
              />
              <span className="min-w-0 flex-1 truncate text-sm text-foreground/85">
                {hit.before}
                <mark className="bg-transparent font-semibold text-foreground">
                  {hit.match}
                </mark>
                {hit.after}
              </span>
              <span className="shrink-0 text-[13px] whitespace-nowrap text-muted-foreground tabular-nums">
                {hit.day}
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

/** Export formats under the palette: quiet chips, not buttons. */
export function ExportFormats() {
  return (
    <div className="mt-4 flex flex-wrap items-center gap-2 px-1 text-[13px] text-muted-foreground">
      <span className="mr-1">Exportar agenda</span>
      {FORMATS.map((format) => (
        <span
          key={format}
          className="rounded-full border border-border bg-card px-2.5 py-1 leading-none"
        >
          {format}
        </span>
      ))}
    </div>
  )
}
