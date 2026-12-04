import { useId } from "react"
import type { CalendarAccessLevel } from "api/calendar-shared"
import type { RoleCalendarAccess } from "api/spaces-shared"

import { Switch } from "@workspace/ui/components/switch"
import { TooltipProvider } from "@workspace/ui/components/tooltip"
import { cn } from "@workspace/ui/lib/utils"

import {
  SegmentedControl,
  type SegmentOption,
} from "@/components/calendar/toolbar/segmented-control"
import {
  levelOf,
  summarizeCalendarAccess,
} from "@/components/settings/roles/role-summary"
import { calendarColorStyle } from "@/lib/calendar/colors"
import type { RoleCalendar } from "@/lib/spaces/types"

type RowLevel = CalendarAccessLevel | "hidden"

const RANK: Record<RowLevel, number> = { hidden: 0, read: 1, write: 2 }

const NO_ACCESS_HINT = "Você não tem esse acesso."
const LOCKED_HINT = "Quem gerencia calendários sempre acessa todos."
const CANNOT_OPEN_HINT = "Você não tem acesso a todos os calendários."

/**
 * Short enough for three segments on a phone. `name` is the accessible name:
 * the label, plus why when the segment is out of reach.
 */
function optionsFor(
  calendar: RoleCalendar,
  readOnly: boolean
): SegmentOption<RowLevel>[] {
  const make = (value: RowLevel, label: string): SegmentOption<RowLevel> => {
    const beyond = RANK[value] > RANK[calendar.myAccess]
    return {
      value,
      label,
      name: beyond && !readOnly ? `${label}. ${NO_ACCESS_HINT}` : label,
      disabled: readOnly || beyond,
      ...(beyond && !readOnly ? { hint: NO_ACCESS_HINT } : {}),
    }
  }

  return calendar.kind === "holidays"
    ? [make("read", "Vê"), make("hidden", "Oculto")]
    : [
        make("write", "Cria eventos"),
        make("read", "Só vê"),
        make("hidden", "Oculto"),
      ]
}

/** What each calendar gets when the section is first restricted: nothing vanishes. */
export function prefilledLevels(
  calendars: readonly RoleCalendar[]
): RoleCalendarAccess["levels"] {
  return Object.fromEntries(
    calendars.map((calendar) => [
      calendar.id,
      calendar.kind === "holidays" ? "read" : calendar.myAccess,
    ])
  )
}

/**
 * "Calendários": which shared calendars a role reaches. One switch (all of
 * them, today's and tomorrow's) and, when it is off, the list with a level
 * per calendar. The list container is the only thing that moves: it opens
 * (220ms) or closes (180ms, shorter) with height and opacity together, and its
 * rows and summary are carried along. Nothing animates on first render, and
 * a CSS transition retargets from where it is when the switch is hammered.
 */
export function CalendarAccessSection({
  calendars,
  value,
  onChange,
  locked,
  disabled,
  saved,
  canOpenAll,
}: {
  calendars: readonly RoleCalendar[]
  value: RoleCalendarAccess
  onChange: (next: RoleCalendarAccess) => void
  /** The role manages calendars: full access, whatever is stored. */
  locked: boolean
  /** The whole editor is read-only. */
  disabled: boolean
  /** What the server has now: turning "all" back on returns to it, not dirty. */
  saved: RoleCalendarAccess
  /** I may hand out full access (or this role already has it). */
  canOpenAll: boolean
}) {
  const switchId = useId()
  const titleId = `${switchId}-title`
  const hintId = `${switchId}-hint`
  const listId = `${switchId}-list`

  const all = locked || !value.restricted
  const levels = calendars.map((calendar) => levelOf(value, calendar))
  const seen = all
    ? calendars.length
    : levels.filter((level) => level !== "hidden").length
  const hint = locked ? LOCKED_HINT : canOpenAll ? null : CANNOT_OPEN_HINT
  const switchDisabled = disabled || locked || (!canOpenAll && !all)
  // Holidays are read-only for everyone, so they never count as a limit.
  const limited = calendars.some(
    (calendar) => calendar.kind === "standard" && calendar.myAccess === "read"
  )

  function toggleAll(next: boolean) {
    if (next) {
      onChange({
        restricted: false,
        levels: saved.restricted ? value.levels : saved.levels,
      })
      return
    }
    onChange({
      restricted: true,
      // Only an unrestricted role starts from what the caller sees; an empty
      // map on a restricted one means "sees nothing" and must not widen.
      levels: saved.restricted ? value.levels : prefilledLevels(calendars),
    })
  }

  function setLevel(calendar: RoleCalendar, level: RowLevel) {
    const { [calendar.id]: _previous, ...rest } = value.levels
    onChange({
      ...value,
      levels: level === "hidden" ? rest : { ...rest, [calendar.id]: level },
    })
  }

  return (
    <TooltipProvider delay={400}>
      <fieldset className="flex min-w-0 flex-col gap-1">
        <legend className="sr-only">Calendários</legend>
        <div
          aria-hidden
          className="flex items-baseline justify-between px-2 pb-1"
        >
          <span className="text-xs font-medium text-muted-foreground">
            Calendários
          </span>
          {calendars.length > 0 ? (
            <span className="font-mono text-xs text-muted-foreground tabular-nums">
              {seen}/{calendars.length}
            </span>
          ) : null}
        </div>

        <div className="rounded-xl border bg-card">
          <label
            htmlFor={switchId}
            className={cn(
              "flex min-h-14 items-start gap-3 rounded-xl px-3 py-3",
              switchDisabled
                ? "cursor-not-allowed"
                : "cursor-pointer hover:bg-muted/50"
            )}
          >
            <span
              className={cn(
                "flex min-w-0 flex-1 flex-col gap-0.5",
                switchDisabled && "opacity-60"
              )}
            >
              <span id={titleId} className="text-sm font-medium">
                Acesso a todos os calendários
              </span>
              {/* Both texts share one cell: swapping them never resizes the card. */}
              <span
                id={hintId}
                className="grid text-xs text-pretty text-muted-foreground"
              >
                <span
                  className={cn("col-start-1 row-start-1", hint && "invisible")}
                >
                  Vê e cria eventos em todos os calendários do espaço, inclusive
                  os que forem criados depois.
                </span>
                <span
                  className={cn(
                    "col-start-1 row-start-1",
                    !hint && "invisible"
                  )}
                >
                  {hint}
                </span>
              </span>
            </span>
            <Switch
              id={switchId}
              checked={all}
              disabled={switchDisabled}
              aria-labelledby={titleId}
              aria-describedby={hintId}
              aria-controls={listId}
              onCheckedChange={toggleAll}
              className="mt-0.5"
            />
          </label>
        </div>

        <div
          id={listId}
          inert={all}
          className={cn(
            "grid transition-[grid-template-rows,opacity] ease-(--ease-out-strong) motion-reduce:transition-[opacity] motion-reduce:duration-150",
            all
              ? "grid-rows-[0fr] opacity-0 duration-[180ms]"
              : "grid-rows-[1fr] opacity-100 duration-[220ms]"
          )}
        >
          <div className="min-h-0 overflow-hidden">
            <div className="flex flex-col gap-2 pt-1">
              {calendars.length === 0 ? (
                <p className="rounded-xl border bg-card px-3 py-4 text-sm text-pretty text-muted-foreground">
                  Nenhum calendário compartilhado ainda. Os próximos ficam
                  ocultos até você liberar.
                </p>
              ) : (
                <>
                  <ul className="flex flex-col rounded-xl border bg-card">
                    {calendars.map((calendar, index) => {
                      const level = levels[index] ?? "hidden"
                      return (
                        <li
                          key={calendar.id}
                          className="flex min-h-14 flex-col gap-2 border-b px-3 py-2.5 last:border-b-0 sm:flex-row sm:items-center sm:gap-3"
                        >
                          <span
                            title={calendar.name}
                            className={cn(
                              "flex min-w-0 items-center gap-2.5 transition-opacity duration-150 ease-(--ease-out-strong) motion-reduce:transition-none sm:flex-1",
                              level === "hidden" && "opacity-55"
                            )}
                          >
                            <span
                              aria-hidden
                              className={cn(
                                "size-2.5 shrink-0 rounded-full",
                                calendarColorStyle(calendar.color).dot
                              )}
                            />
                            <span className="min-w-0 truncate text-sm font-medium">
                              {calendar.name}
                            </span>
                          </span>
                          <SegmentedControl
                            value={level}
                            options={optionsFor(calendar, disabled)}
                            onChange={(next) => setLevel(calendar, next)}
                            aria-label={`Acesso a ${calendar.name}`}
                            className="h-11 w-full sm:h-9 sm:w-72"
                            itemClassName="px-1.5 text-[13px]"
                          />
                        </li>
                      )
                    })}
                  </ul>
                  <div className="flex flex-col gap-0.5 px-2 text-xs text-pretty text-muted-foreground">
                    <p aria-live="polite">
                      {summarizeCalendarAccess(calendars, value)}
                    </p>
                    {limited ? (
                      <p>
                        Níveis acima do seu próprio acesso ficam desativados.
                      </p>
                    ) : null}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </fieldset>
    </TooltipProvider>
  )
}
