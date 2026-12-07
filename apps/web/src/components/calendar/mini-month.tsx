import { useEffect, useRef, useState } from "react"
import type { KeyboardEvent, PointerEvent, ReactNode } from "react"
import { AnimatePresence, m, useReducedMotion } from "motion/react"
import {
  IconChevronDown,
  IconChevronLeft,
  IconChevronRight,
} from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"
import { cn } from "@workspace/ui/lib/utils"

import {
  announceRange,
  bandsFor,
  chipParts,
  containedIn,
  dayFromElement,
  extendKeyboardRange,
  keyboardTarget,
  plainSelection,
  rangeKey,
  shortSpan,
  type ResolvedBand,
} from "@/components/calendar/mini-month-range"
import { useToday } from "@/components/calendar/use-calendar-nav"
import { useRangeSelection } from "@/components/calendar/use-range-selection"
import {
  addDays,
  addMonths,
  formatDayLong,
  isSameDay,
  isSameMonth,
  parseDateKey,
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

/**
 * The selection readout that takes the month title's place while a period is
 * chosen: an ink pill with the count ("5 dias", the number in mono so it does
 * not jitter as it counts), then the span in muted text, which truncates.
 */
function Readout({ band }: { band: ResolvedBand }) {
  const { count, unit } = chipParts(band.label)
  return (
    <div className="flex min-w-0 items-center gap-2">
      <span className="inline-flex h-6 shrink-0 items-center gap-[0.3em] rounded-full bg-primary px-2.5 text-xs font-medium whitespace-nowrap text-primary-foreground">
        <span className="font-mono tabular-nums">{count}</span>
        {unit ? <span>{unit}</span> : null}
      </span>
      <span className="truncate text-xs text-muted-foreground">
        {shortSpan(band.start, addDays(band.end, -1))}
      </span>
    </div>
  )
}

/**
 * A month to jump around in. `highlightRange` (end exclusive) is drawn as a
 * soft band with rounded ends that breaks at each row, `selected` is a ring
 * (ink fill when it is also today), today is the ink circle, and a dot at the
 * foot of a day (inside its circle, so inside the band) says it has events.
 * Moving between months slides the grid 14px from the side it is going
 * toward, in 180ms; keys never wait on it.
 *
 * Keyboard: one tab stop (the selected day, else today, else the 1st); the
 * arrows move by day and week across month edges, Home/End go to the row's
 * ends, PageUp/PageDown change the month, Enter or Space selects.
 *
 * With `onSelectRange` a period can be chosen too: drag across days (mouse,
 * pen, or a long press and drag on touch), Shift+click, or Shift+Arrows then
 * Enter. While it is chosen the band follows the pointer 1:1 (no transition:
 * it is direct manipulation), the band's two ends are ink circles and the
 * month title gives way to a readout of the period. Without it the month
 * behaves exactly as a plain picker.
 *
 * With `onOpenDay` a double-click opens just that day.
 */
export function MiniMonth({
  month,
  onMonthChange,
  selected,
  onSelect,
  onOpenDay,
  onSelectRange,
  resolveRange,
  previewRange,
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
  /**
   * Double-click on a day: open that one day on its own, leaving any custom
   * period (the first click of the pair has already run `onSelect`).
   */
  onOpenDay?: (day: Date) => void
  /** Turns on choosing a period. Inclusive days, in any order. */
  onSelectRange?: (from: Date, to: Date) => void
  /**
   * The band to draw while a period is chosen (already snapped, `end`
   * exclusive) and its name ("5 dias"). Without it the days dragged over are it.
   */
  resolveRange?: (from: Date, to: Date) => ResolvedBand
  /** What a click on `day` would show: a faint band while hovering it. */
  previewRange?: (day: Date) => { start: Date; end: Date } | undefined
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
  // The day the first click of a double-click picked. That click can move the
  // grid (a greyed day of another month), so the second one may land on a
  // different day: the double-click opens the first one.
  const clickedDay = useRef<Date | null>(null)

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

  // Choosing a period. The state lives in the hook; here it is only drawn.
  const rangeEnabled = onSelectRange !== undefined
  const resolve = (from: Date, to: Date): ResolvedBand =>
    resolveRange ? resolveRange(from, to) : plainSelection(from, to)

  // The period just chosen stays drawn until the new highlight arrives (the
  // route takes a moment), so the band never flashes back to the old one.
  const [held, setHeld] = useState<{
    start: Date
    end: Date
    base: string
    said: string
  } | null>(null)
  if (held && rangeKey(highlightRange) !== held.base) setHeld(null)
  useEffect(() => {
    if (!held) return undefined
    const timer = window.setTimeout(() => setHeld(null), 900)
    return () => window.clearTimeout(timer)
  }, [held])

  const range = useRangeSelection({
    gridRef,
    enabled: rangeEnabled,
    onCommit: (from, to, source) => {
      const band = resolve(from, to)
      setHeld({
        start: band.start,
        end: band.end,
        base: rangeKey(highlightRange),
        // A pointer drag is watched by eye; the others are announced once.
        said: source === "pointer" ? "" : announceRange(band),
      })
      onSelectRange?.(from, to)
    },
  })
  const selection = range.selection
  const resolved = selection
    ? resolve(selection.origin, selection.current)
    : null

  // Hover preview: the period a click here would show, only for a mouse.
  const [hoverKey, setHoverKey] = useState<string | null>(null)
  const hoverDay = hoverKey ? parseDateKey(hoverKey) : null
  const previewing = previewRange !== undefined && !picker && !selection

  function onGridPointerMove(event: PointerEvent<HTMLDivElement>) {
    range.gridProps.onPointerMove(event)
    if (!previewing || event.pointerType !== "mouse") return
    const grid = gridRef.current
    const day = grid ? dayFromElement(event.target, containedIn(grid)) : null
    setHoverKey(day ? toDateKey(day) : null)
  }

  // The header swap: the one leaving is gone (80ms) before the one arriving
  // (120ms) starts, 60ms in, so it reads as one swap and not a double image.
  // A swap the keyboard started (or is ending) does not animate at all.
  const [lastSource, setLastSource] = useState<string | null>(null)
  if (selection && selection.source !== lastSource) {
    setLastSource(selection.source)
  }
  const byKeyboard = (selection?.source ?? lastSource) === "keyboard"
  const swapOut = byKeyboard ? 0 : 0.08
  const swapIn = byKeyboard ? 0 : 0.12
  const swapDelay = byKeyboard ? 0 : 0.06

  // What assistive tech hears: the keyboard every step; a long press once when
  // it starts and once when it commits (not every cell the finger crosses).
  const liveText = selection
    ? selection.source === "keyboard" && resolved
      ? announceRange(resolved)
      : selection.source === "touch"
        ? announceRange(resolve(selection.origin, selection.origin))
        : ""
    : (held?.said ?? "")

  const selectionBands = bandsFor(days, resolved ?? undefined)
  const highlightBands = bandsFor(
    days,
    selection ? undefined : (held ?? highlightRange)
  )
  const previewBands = bandsFor(
    days,
    previewing && hoverDay ? previewRange(hoverDay) : undefined
  )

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
    if (rangeEnabled) {
      // A period growing from the keyboard: Enter or Space takes it.
      if (
        (event.key === "Enter" || event.key === " ") &&
        range.commitKeyboard()
      ) {
        // Space also comes up as a click, which must not pick the one day.
        range.guardClick()
        event.preventDefault()
        return
      }
      if (event.shiftKey && !event.altKey && !event.ctrlKey && !event.metaKey) {
        const next = extendKeyboardRange(
          selection?.source === "keyboard" ? selection : null,
          day,
          event.key
        )
        if (next) {
          range.extend(next.origin, next.current)
          moveTo(next.current)
          event.preventDefault()
          return
        }
      }
      // A plain move ends a pending period.
      if (selection?.source === "keyboard" && keyboardTarget(event.key, day)) {
        range.cancel()
      }
    }

    const target = keyboardTarget(event.key, day)
    if (target) {
      moveTo(target)
    } else if (event.key === "PageUp" || event.key === "PageDown") {
      moveTo(addMonths(day, event.key === "PageUp" ? -1 : 1))
    } else {
      return
    }
    // Claimed: the page's ← → shortcuts must not also move the period.
    event.preventDefault()
  }

  return (
    <div
      data-selecting={selection ? "" : undefined}
      className={cn("group/mini flex flex-col gap-2", className)}
    >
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
        <div className={cn("flex items-center pl-2", headerEnd && "md:h-11")}>
          {/* Title and ‹ › share one area, always as tall as the buttons, so
              nothing in the header moves. While a period is chosen the readout
              covers all of it: the arrows are no use mid-drag, so they fade
              out with the title and the readout gets the whole width. */}
          <div className="relative flex min-w-0 flex-1 items-center">
            <div className="relative h-9 min-w-0 flex-1 md:h-7">
              <AnimatePresence initial={false}>
                {resolved ? null : (
                  <m.h2
                    key="title"
                    aria-live="polite"
                    initial={{ opacity: 0, y: reduce ? 0 : -3 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{
                      opacity: 0,
                      transition: { duration: swapOut, ease: EASE_OUT_STRONG },
                    }}
                    transition={{
                      duration: swapIn,
                      delay: swapDelay,
                      ease: EASE_OUT_STRONG,
                    }}
                    className="absolute inset-0 flex items-center truncate font-display text-sm font-semibold tracking-tight"
                  >
                    {monthLabel(first)}
                  </m.h2>
                )}
              </AnimatePresence>
            </div>
            <m.div
              inert={resolved !== null}
              aria-hidden={resolved !== null ? true : undefined}
              initial={false}
              animate={{ opacity: resolved ? 0 : 1 }}
              transition={{
                duration: resolved ? swapOut : swapIn,
                delay: resolved ? 0 : swapDelay,
                ease: EASE_OUT_STRONG,
              }}
              className={cn(
                "flex items-center",
                resolved && "pointer-events-none"
              )}
            >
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
            </m.div>
            <AnimatePresence initial={false}>
              {resolved ? (
                <m.div
                  key="readout"
                  initial={{ opacity: 0, y: reduce ? 0 : 3 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{
                    opacity: 0,
                    transition: { duration: swapOut, ease: EASE_OUT_STRONG },
                  }}
                  transition={{
                    duration: swapIn,
                    delay: swapDelay,
                    ease: EASE_OUT_STRONG,
                  }}
                  className="absolute inset-0 flex items-center"
                >
                  <Readout band={resolved} />
                </m.div>
              ) : null}
            </AnimatePresence>
          </div>
          {headerEnd}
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

      {/* Clips the slide, with room for the focus rings. No text selection or
          iOS callout here: a long press is a gesture, not a request to copy.
          The phone drawer (Base UI) listens to every touchmove on the
          document in the capture phase and stops it when the content cannot
          scroll, so a long-press drag would never reach this grid; a touch
          that starts on the days is the grid's, not the drawer's swipe. */}
      <div
        ref={gridRef}
        {...range.gridProps}
        data-base-ui-swipe-ignore={rangeEnabled ? "" : undefined}
        onPointerMove={onGridPointerMove}
        onPointerLeave={() => setHoverKey(null)}
        onPointerDownCapture={() => setHoverKey(null)}
        className={cn(
          "relative -mx-1 -mt-2 overflow-x-clip px-1",
          rangeEnabled && "select-none [-webkit-touch-callout:none]"
        )}
      >
        {rangeEnabled ? (
          <>
            <span className="sr-only" aria-live="polite">
              {liveText}
            </span>
          </>
        ) : null}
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
                    // The band's first and last day are ink too, so it reads as one capsule
                    // even when a long drag snaps out to whole weeks.
                    const cap =
                      resolved !== null &&
                      (isSameDay(day, resolved.start) ||
                        isSameDay(day, addDays(resolved.end, -1)))
                    const ink = (picker ? isSelected : isToday) || cap
                    const outside = !isSameMonth(day, first)
                    const marked = markedDays?.has(key) ?? false
                    const choosing = selectionBands[index]
                    const highlighted = highlightBands[index]
                    const previewed = highlighted ? null : previewBands[index]
                    const band = choosing ?? highlighted ?? previewed ?? null

                    return (
                      <td key={key} data-cell={key} className="p-0">
                        <div className="relative flex h-9 items-center justify-center max-md:h-10">
                          {band ? (
                            <span
                              aria-hidden
                              className={cn(
                                "absolute inset-x-0 inset-y-1",
                                choosing
                                  ? "bg-foreground/10"
                                  : highlighted
                                    ? "bg-muted"
                                    : "bg-foreground/[0.03]",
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
                            onClick={(event) => {
                              if (range.consumeClick()) return
                              // Shift+click: from the day you are on to this one.
                              if (onSelectRange && event.shiftKey) {
                                onSelectRange(
                                  selected
                                    ? startOfDay(selected)
                                    : startOfDay(day),
                                  startOfDay(day)
                                )
                                return
                              }
                              // The second click of a double-click is the
                              // double-click's, not a new pick.
                              if (onOpenDay && event.detail > 1) return
                              clickedDay.current = startOfDay(day)
                              onSelect(startOfDay(day))
                            }}
                            onDoubleClick={(event) => {
                              if (!onOpenDay || event.shiftKey) return
                              if (range.consumeClick()) return
                              onOpenDay(clickedDay.current ?? startOfDay(day))
                            }}
                            onFocus={() => setFocusedKey(key)}
                            onKeyDown={(event) => onKeyDown(event, day)}
                            className={cn(
                              "relative flex size-7 items-center justify-center rounded-full font-mono text-xs tabular-nums transition-[background-color,color,scale] duration-150 ease-[var(--ease-out-strong)] outline-none select-none focus-visible:ring-3 focus-visible:ring-ring/50 active:scale-[0.92] max-md:size-8 max-md:text-[13px]",
                              // Direct manipulation: nothing eases, nothing stays pressed.
                              "group-data-selecting/mini:transition-none group-data-selecting/mini:active:scale-100",
                              // On release the caps drop with the band, in the same frame.
                              held && "transition-none",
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
                                className={cn(
                                  "absolute bottom-[3px] left-1/2 size-[3px] -translate-x-1/2 rounded-full",
                                  ink
                                    ? "bg-primary-foreground/70"
                                    : "bg-muted-foreground/70"
                                )}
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
