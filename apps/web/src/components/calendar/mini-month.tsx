import { useEffect, useRef, useState } from "react"
import type { KeyboardEvent, ReactNode } from "react"
import { AnimatePresence, m, useReducedMotion } from "motion/react"
import {
  IconChevronDown,
  IconChevronLeft,
  IconChevronRight,
} from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"
import { cn } from "@workspace/ui/lib/utils"

import { useToday } from "@/components/calendar/use-calendar-nav"
import {
  addDays,
  addMonths,
  formatDayLong,
  isSameDay,
  isSameMonth,
  startOfDay,
  startOfMonth,
  startOfWeek,
  toDateKey,
} from "@/lib/calendar/dates"
import { EASE_OUT_STRONG } from "@/lib/motion"

const WEEKDAYS = [
  { initial: "D", short: "dom", name: "Domingo" },
  { initial: "S", short: "seg", name: "Segunda-feira" },
  { initial: "T", short: "ter", name: "Terça-feira" },
  { initial: "Q", short: "qua", name: "Quarta-feira" },
  { initial: "Q", short: "qui", name: "Quinta-feira" },
  { initial: "S", short: "sex", name: "Sexta-feira" },
  { initial: "S", short: "sab", name: "Sábado" },
] as const

const monthShortFormat = new Intl.DateTimeFormat("pt-BR", { month: "short" })
/** "jan.", "fev.", … "dez." */
const SHORT_MONTHS = Array.from({ length: 12 }, (_, index) =>
  monthShortFormat.format(new Date(2026, index, 1))
)

/** How far the year select reaches around the current year. */
const YEAR_REACH = 10

/** A native select dressed as quiet text: hover tint, a small chevron. */
function CaptionSelect({
  label,
  value,
  onChange,
  children,
}: {
  label: string
  value: number
  onChange: (value: number) => void
  children: ReactNode
}) {
  return (
    <span className="relative inline-flex items-center">
      <select
        aria-label={label}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="h-8 cursor-pointer appearance-none rounded-md bg-transparent py-0 pr-5 pl-2 font-display text-sm font-semibold tracking-tight text-foreground transition-colors duration-150 outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:h-9 pointer-coarse:text-base"
      >
        {children}
      </select>
      <IconChevronDown
        aria-hidden
        className="pointer-events-none absolute right-1 size-3 text-muted-foreground"
      />
    </span>
  )
}

const monthFormat = new Intl.DateTimeFormat("pt-BR", { month: "long" })

/** "Dezembro 2026". */
function monthLabel(month: Date): string {
  const name = monthFormat.format(month)
  return `${name.charAt(0).toLocaleUpperCase("pt-BR")}${name.slice(1)} ${month.getFullYear()}`
}

/** Months since year 0, to compare two months and know which way we moved. */
function monthIndex(date: Date): number {
  return date.getFullYear() * 12 + date.getMonth()
}

/** Where the arrow keys go, in days; the rest are handled apart. */
const ARROW_STEPS: Record<string, number> = {
  ArrowLeft: -1,
  ArrowRight: 1,
  ArrowUp: -7,
  ArrowDown: 7,
}

type Band = { start: boolean; end: boolean } | null

/**
 * A month to jump around in. `highlightRange` (end exclusive) is drawn as a
 * soft band with rounded ends that breaks at each row, `selected` is a ring
 * (ink fill when it is also today), today is the ink circle, and a dot under
 * a day says it has events. Moving between months slides the grid 14px from
 * the side it is going toward, in 180ms; keys never wait on it.
 *
 * Keyboard: one tab stop (the selected day, else today, else the 1st); the
 * arrows move by day and week across month edges, Home/End go to the row's
 * ends, PageUp/PageDown change the month, Enter or Space selects.
 */
export function MiniMonth({
  month,
  onMonthChange,
  selected,
  onSelect,
  highlightRange,
  markedDays,
  headerEnd,
  caption = "label",
  className,
}: {
  /** Any day in the month shown. */
  month: Date
  onMonthChange: (month: Date) => void
  selected?: Date
  onSelect: (day: Date) => void
  /** `end` is exclusive, like every range in the calendar. */
  highlightRange?: { start: Date; end: Date }
  /** `toDateKey()` of the days that have events. */
  markedDays?: ReadonlySet<string>
  /** After the ‹ › buttons, on the same row (the sidebar's collapse button). */
  headerEnd?: ReactNode
  /**
   * "label" is the sidebar's title ("Dezembro 2026"). "dropdowns" is the
   * picker's: ‹ month and year selects ›, three-letter weekdays, and the
   * selected day as the ink circle (today gets a hairline ring instead).
   */
  caption?: "label" | "dropdowns"
  className?: string
}) {
  const reduce = useReducedMotion() ?? false
  const today = useToday()
  const gridRef = useRef<HTMLDivElement>(null)
  const pendingFocus = useRef<string | null>(null)

  const picker = caption === "dropdowns"
  const first = startOfMonth(month)
  const gridStart = startOfWeek(first)
  const days = Array.from({ length: 42 }, (_, index) =>
    addDays(gridStart, index)
  )

  const currentYear = today.getFullYear()
  const years = Array.from(
    {
      length:
        Math.max(currentYear + YEAR_REACH, first.getFullYear()) -
        Math.min(currentYear - YEAR_REACH, first.getFullYear()) +
        1,
    },
    (_, index) =>
      Math.min(currentYear - YEAR_REACH, first.getFullYear()) + index
  )

  // The way the grid slides: toward the month we are going to.
  const [seen, setSeen] = useState({ index: monthIndex(first), direction: 0 })
  let direction = seen.direction
  if (seen.index !== monthIndex(first)) {
    direction = monthIndex(first) > seen.index ? 1 : -1
    setSeen({ index: monthIndex(first), direction })
  }

  // The tab stop follows focus; before any focus it is the day you would want.
  const [focusedKey, setFocusedKey] = useState<string | null>(null)
  const fallbackKey = toDateKey(
    [selected, today].find((day) => day && isSameMonth(day, first)) ?? first
  )
  const stopKey =
    focusedKey && days.some((day) => toDateKey(day) === focusedKey)
      ? focusedKey
      : fallbackKey

  // A move that crossed into another month: focus lands once it is drawn.
  useEffect(() => {
    const key = pendingFocus.current
    if (!key) return
    pendingFocus.current = null
    gridRef.current?.querySelector<HTMLElement>(`[data-day="${key}"]`)?.focus()
  })

  function inRange(day: Date): boolean {
    return (
      highlightRange !== undefined &&
      day >= highlightRange.start &&
      day < highlightRange.end
    )
  }

  function bandOf(day: Date, index: number): Band {
    if (!inRange(day)) return null
    const previous = days[index - 1]
    const next = days[index + 1]
    return {
      start: day.getDay() === 0 || !previous || !inRange(previous),
      end: day.getDay() === 6 || !next || !inRange(next),
    }
  }

  function moveTo(target: Date) {
    const key = toDateKey(target)
    setFocusedKey(key)
    if (days.some((day) => toDateKey(day) === key)) {
      gridRef.current
        ?.querySelector<HTMLElement>(`[data-day="${key}"]`)
        ?.focus()
      return
    }
    pendingFocus.current = key
    onMonthChange(startOfMonth(target))
  }

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, day: Date) {
    const step = ARROW_STEPS[event.key]
    if (step !== undefined) {
      moveTo(addDays(day, step))
    } else if (event.key === "Home") {
      moveTo(addDays(day, -day.getDay()))
    } else if (event.key === "End") {
      moveTo(addDays(day, 6 - day.getDay()))
    } else if (event.key === "PageUp" || event.key === "PageDown") {
      moveTo(addMonths(day, event.key === "PageUp" ? -1 : 1))
    } else {
      return
    }
    // Claimed: the page's ← → shortcuts must not also move the period.
    event.preventDefault()
  }

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      {picker ? (
        <div className="flex items-center justify-between">
          <Button
            type="button"
            variant="ghost"
            aria-label="Mês anterior"
            onClick={() => onMonthChange(addMonths(first, -1))}
            className="size-9 rounded-lg px-0 text-muted-foreground hover:text-foreground md:size-7"
          >
            <IconChevronLeft aria-hidden className="size-4" />
          </Button>
          <div className="flex items-center gap-0.5">
            <CaptionSelect
              label="Mês"
              value={first.getMonth()}
              onChange={(next) =>
                onMonthChange(new Date(first.getFullYear(), next, 1))
              }
            >
              {SHORT_MONTHS.map((name, index) => (
                <option key={name} value={index}>
                  {name}
                </option>
              ))}
            </CaptionSelect>
            <CaptionSelect
              label="Ano"
              value={first.getFullYear()}
              onChange={(next) =>
                onMonthChange(new Date(next, first.getMonth(), 1))
              }
            >
              {years.map((year) => (
                <option key={year} value={year}>
                  {year}
                </option>
              ))}
            </CaptionSelect>
          </div>
          <Button
            type="button"
            variant="ghost"
            aria-label="Próximo mês"
            onClick={() => onMonthChange(addMonths(first, 1))}
            className="size-9 rounded-lg px-0 text-muted-foreground hover:text-foreground md:size-7"
          >
            <IconChevronRight aria-hidden className="size-4" />
          </Button>
        </div>
      ) : (
        <div
          className={cn(
            "flex items-center justify-between pl-2",
            headerEnd && "md:h-11"
          )}
        >
          <h2
            aria-live="polite"
            className="font-display text-sm font-semibold tracking-tight"
          >
            {monthLabel(first)}
          </h2>
          <div className="flex items-center">
            <Button
              type="button"
              variant="ghost"
              aria-label="Mês anterior"
              onClick={() => onMonthChange(addMonths(first, -1))}
              className="size-9 rounded-lg px-0 text-muted-foreground hover:text-foreground md:size-7"
            >
              <IconChevronLeft aria-hidden className="size-4" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              aria-label="Próximo mês"
              onClick={() => onMonthChange(addMonths(first, 1))}
              className="size-9 rounded-lg px-0 text-muted-foreground hover:text-foreground md:size-7"
            >
              <IconChevronRight aria-hidden className="size-4" />
            </Button>
            {headerEnd}
          </div>
        </div>
      )}

      <div aria-hidden className="grid grid-cols-7">
        {WEEKDAYS.map((weekday) => (
          <div
            key={weekday.name}
            className="flex h-6 items-center justify-center text-[11px] font-medium text-muted-foreground"
          >
            {picker ? weekday.short : weekday.initial}
          </div>
        ))}
      </div>

      {/* Clips the slide, with room for the focus rings. */}
      <div ref={gridRef} className="relative -mx-1 -mt-2 overflow-x-clip px-1">
        <AnimatePresence initial={false}>
          <m.table
            key={monthIndex(first)}
            initial={{ opacity: 0, x: reduce ? 0 : direction * 14 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.18, ease: EASE_OUT_STRONG }}
            className="w-full table-fixed border-collapse"
          >
            <caption className="sr-only">{monthLabel(first)}</caption>
            <thead className="sr-only">
              <tr>
                {WEEKDAYS.map((weekday) => (
                  <th key={weekday.name} scope="col">
                    {weekday.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: 6 }, (_, row) => (
                <tr key={toDateKey(days[row * 7] ?? first)}>
                  {days.slice(row * 7, row * 7 + 7).map((day, column) => {
                    const index = row * 7 + column
                    const key = toDateKey(day)
                    const isToday = isSameDay(day, today)
                    const isSelected =
                      selected !== undefined && isSameDay(day, selected)
                    const ink = picker ? isSelected : isToday
                    const outside = !isSameMonth(day, first)
                    const marked = markedDays?.has(key) ?? false
                    const band = bandOf(day, index)

                    return (
                      <td key={key} className="p-0">
                        <div className="relative flex h-9 items-center justify-center max-md:h-10">
                          {band ? (
                            <span
                              aria-hidden
                              className={cn(
                                "absolute inset-x-0 inset-y-1 bg-muted",
                                band.start && "rounded-l-full",
                                band.end && "rounded-r-full"
                              )}
                            />
                          ) : null}
                          <button
                            type="button"
                            data-day={key}
                            tabIndex={key === stopKey ? 0 : -1}
                            aria-current={isToday ? "date" : undefined}
                            aria-pressed={isSelected}
                            aria-label={`${formatDayLong(day)}${marked ? ", com eventos" : ""}`}
                            onClick={() => onSelect(startOfDay(day))}
                            onFocus={() => setFocusedKey(key)}
                            onKeyDown={(event) => onKeyDown(event, day)}
                            className={cn(
                              "relative flex size-7 items-center justify-center rounded-full font-mono text-xs tabular-nums transition-[background-color,color,scale] duration-150 ease-[var(--ease-out-strong)] outline-none select-none focus-visible:ring-3 focus-visible:ring-ring/50 active:scale-[0.92] max-md:size-8 max-md:text-[13px]",
                              outside && !ink && "text-muted-foreground/50",
                              !ink && !band && "hover:bg-muted",
                              ink &&
                                "bg-primary font-semibold text-primary-foreground hover:bg-primary/85",
                              picker &&
                                isToday &&
                                !isSelected &&
                                "font-semibold ring-1 ring-foreground/25",
                              !picker &&
                                isSelected &&
                                (isToday
                                  ? "ring-1 ring-foreground ring-offset-2 ring-offset-sidebar"
                                  : "ring-1 ring-foreground")
                            )}
                          >
                            {day.getDate()}
                            {marked ? (
                              <span
                                aria-hidden
                                className="absolute -bottom-[3px] left-1/2 size-[3px] -translate-x-1/2 rounded-full bg-muted-foreground/70"
                              />
                            ) : null}
                          </button>
                        </div>
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </m.table>
        </AnimatePresence>
      </div>
    </div>
  )
}
