import type { CalendarColor } from "api/calendar-shared"

import { cn } from "@workspace/ui/lib/utils"

import { calendarColorStyle } from "@/lib/calendar/colors"

type Level = "write" | "read" | "hidden"

/** Same three levels, same words, same order as the real role editor. */
const LEVELS: readonly { value: Level; label: string }[] = [
  { value: "write", label: "Cria eventos" },
  { value: "read", label: "Só vê" },
  { value: "hidden", label: "Oculto" },
]

type Row = { id: string; name: string; color: CalendarColor; level: Level }

/** A law office's calendars, with mixed levels so the control tells a story. */
const ROWS: readonly Row[] = [
  { id: "geral", name: "Geral", color: "blue", level: "read" },
  { id: "audiencias", name: "Audiências", color: "rose", level: "write" },
  { id: "prazos", name: "Prazos", color: "amber", level: "read" },
  { id: "clientes", name: "Clientes", color: "teal", level: "hidden" },
  { id: "equipe", name: "Equipe", color: "lilac", level: "write" },
]

const SEEN = ROWS.filter((row) => row.level !== "hidden").length

function Segments({ value }: { value: Level }) {
  return (
    <div className="grid h-9 w-full grid-cols-3 gap-0.5 rounded-lg border bg-muted/60 p-0.5 sm:w-72">
      {LEVELS.map((level) => (
        <span
          key={level.value}
          className={cn(
            "grid min-w-0 place-items-center truncate rounded-md px-1 text-xs font-medium whitespace-nowrap text-muted-foreground min-[400px]:px-1.5 min-[400px]:text-[13px]",
            level.value === value && "bg-primary text-primary-foreground"
          )}
        >
          {level.label}
        </span>
      ))}
    </div>
  )
}

/** The role editor's "Calendários" section, drawn static for the landing page. */
export function FeatureRoles() {
  return (
    <div className="flex flex-col gap-4 p-3 sm:p-4">
      <div className="flex items-center justify-between gap-3 px-1">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="truncate text-[15px] font-semibold">Estagiário</span>
          <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground tabular-nums">
            3 membros
          </span>
        </div>
      </div>

      {/* The "all calendars" switch is off: that is what opens the list below. */}
      <div className="flex items-center gap-3 rounded-lg border px-3 py-3">
        <span className="min-w-0 flex-1 truncate text-sm font-medium">
          Acesso a todos os calendários
        </span>
        <span className="flex h-[18px] w-8 shrink-0 items-center rounded-full bg-muted-foreground/25 p-0.5">
          <span className="size-3.5 rounded-full bg-card shadow-xs" />
        </span>
      </div>

      <div className="flex flex-col gap-1">
        <div className="flex items-baseline justify-between px-2 pb-1">
          <span className="text-xs font-medium text-muted-foreground">
            Calendários
          </span>
          <span className="font-mono text-xs text-muted-foreground tabular-nums">
            {SEEN}/{ROWS.length}
          </span>
        </div>
        <ul className="flex flex-col rounded-lg border">
          {ROWS.map((row) => (
            <li
              key={row.id}
              className="flex flex-col gap-2 border-b px-3 py-2.5 last:border-b-0 sm:flex-row sm:items-center sm:gap-3"
            >
              <span
                className={cn(
                  "flex min-w-0 items-center gap-2.5 sm:flex-1",
                  row.level === "hidden" && "opacity-55"
                )}
              >
                <span
                  className={cn(
                    "size-2.5 shrink-0 rounded-full",
                    calendarColorStyle(row.color).dot
                  )}
                />
                <span className="min-w-0 truncate text-sm font-medium">
                  {row.name}
                </span>
              </span>
              <Segments value={row.level} />
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
