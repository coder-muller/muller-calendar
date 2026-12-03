import { useId, useState, type ReactNode } from "react"
import { IconMinus, IconPlus } from "@tabler/icons-react"
import {
  MAXIMUM_RECURRENCE_COUNT,
  MAXIMUM_RECURRENCE_INTERVAL,
  type RecurrenceEnds,
  type RecurrenceFreq,
  type RecurrenceRule,
  type Weekday,
} from "api/calendar-recurrence"

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components/select"
import { cn } from "@workspace/ui/lib/utils"

import { DateField } from "@/components/calendar/event-sheet/date-field"
import { SWIPE_IGNORE } from "@/components/calendar/event-sheet/swipe-ignore"
import { parseDateKey, startOfDay, toDateKey } from "@/lib/calendar/dates"
import {
  defaultUntil,
  describeRule,
  monthlyChoices,
  unitLabel,
  weekdayFullName,
  weekdayInitial,
  weekdayOf,
  withFrequency,
} from "@/lib/calendar/recurrence-copy"

/** Same row as the "when" block: 44px on a finger, 40px on a desk. */
const ROW =
  "flex min-h-11 items-center justify-between gap-3 px-3.5 pointer-fine:md:min-h-10"

const FREQS: readonly RecurrenceFreq[] = [
  "daily",
  "weekly",
  "monthly",
  "yearly",
]
const WEEKDAYS: readonly Weekday[] = [0, 1, 2, 3, 4, 5, 6]
const DEFAULT_COUNT = 10

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max)
}

/** A hairline inset from the left, like an iOS grouped list. */
function Divider() {
  return <div aria-hidden className="ml-3.5 h-px bg-border" />
}

/**
 * Folds its content to nothing (height and opacity, 200ms, the same family
 * as the time column of the "when" block). Folded content is `inert`, so it
 * can neither be focused nor read. The clip is permanent, which is safe: the
 * rows inside keep their focus rings within their own padding. Under reduced
 * motion the height jumps and only the opacity eases.
 */
export function Collapse({
  open,
  children,
  className,
}: {
  open: boolean
  children: ReactNode
  className?: string
}) {
  return (
    <div
      inert={!open}
      data-open={open || undefined}
      className={cn(
        "grid grid-rows-[0fr] opacity-0 transition-[grid-template-rows,opacity] duration-200 ease-out-strong motion-reduce:transition-[opacity] data-open:grid-rows-[1fr] data-open:opacity-100",
        className
      )}
    >
      <div className="min-h-0 overflow-hidden">{children}</div>
    </div>
  )
}

/**
 * A number you can type or step: − and + at the ends, ↑ ↓ on the keyboard.
 * Typing is free; a value inside the range applies at once (so the summary
 * follows), anything else settles to the nearest valid one on blur or Enter.
 * The box is as wide as the largest value, in tabular figures, so nothing
 * around it moves as the number grows.
 */
function Stepper({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string
  value: number
  min: number
  max: number
  onChange: (value: number) => void
}) {
  // What is being typed; null shows the value, so outside changes flow in.
  const [draft, setDraft] = useState<string | null>(null)
  const digits = String(max).length

  function settle() {
    if (draft === null) return
    const typed = Number.parseInt(draft, 10)
    setDraft(null)
    if (Number.isFinite(typed)) onChange(clamp(typed, min, max))
  }

  const button =
    "relative flex h-full w-8 shrink-0 items-center justify-center rounded-md text-muted-foreground outline-none transition-[color,scale] duration-150 ease-out-strong before:absolute before:inset-x-0 before:-inset-y-1 hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 active:scale-90 disabled:pointer-events-none disabled:opacity-40 pointer-coarse:w-9"

  return (
    <div
      className="inline-flex h-8 shrink-0 items-center rounded-md bg-muted transition-shadow focus-within:ring-3 focus-within:ring-ring/50 pointer-coarse:h-9"
      {...SWIPE_IGNORE}
    >
      <button
        type="button"
        aria-label={`Diminuir: ${label}`}
        disabled={value <= min}
        onClick={() => onChange(clamp(value - 1, min, max))}
        className={button}
      >
        <IconMinus aria-hidden className="size-4" />
      </button>
      <input
        type="number"
        inputMode="numeric"
        enterKeyHint="done"
        aria-label={label}
        min={min}
        max={max}
        value={draft ?? value}
        style={{ width: `${digits + 1}ch` }}
        onChange={(event) => {
          setDraft(event.target.value)
          const typed = Number.parseInt(event.target.value, 10)
          if (Number.isFinite(typed) && typed >= min && typed <= max) {
            onChange(typed)
          }
        }}
        onFocus={(event) => event.currentTarget.select()}
        onBlur={settle}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            // The form must not submit from a number.
            event.preventDefault()
            event.stopPropagation()
            settle()
          }
        }}
        className="min-w-0 [appearance:textfield] bg-transparent text-center text-sm font-medium tabular-nums outline-none pointer-coarse:text-base [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
      />
      <button
        type="button"
        aria-label={`Aumentar: ${label}`}
        disabled={value >= max}
        onClick={() => onChange(clamp(value + 1, min, max))}
        className={button}
      >
        <IconPlus aria-hidden className="size-4" />
      </button>
    </div>
  )
}

/**
 * One option of a list of radios, as an iOS-style row: a small ink dot, the
 * label, and optionally controls on the right. The radio is native, so the
 * arrow keys move through the group for free. Controls on the right sit
 * outside the label, so using them never counts as a click on the label.
 */
function Choice({
  name,
  label,
  checked,
  onSelect,
  children,
}: {
  name: string
  label: string
  checked: boolean
  onSelect: () => void
  children?: ReactNode
}) {
  return (
    <div className={ROW}>
      <label className="flex min-h-11 flex-1 cursor-pointer items-center gap-2.5 self-stretch select-none pointer-fine:md:min-h-10">
        <input
          type="radio"
          name={name}
          checked={checked}
          onChange={onSelect}
          className="peer sr-only"
          {...SWIPE_IGNORE}
        />
        <span
          aria-hidden
          className="flex size-4 shrink-0 items-center justify-center rounded-full border border-input bg-background transition-[background-color,border-color] duration-150 ease-out-strong peer-checked:border-foreground peer-checked:bg-foreground peer-focus-visible:ring-3 peer-focus-visible:ring-ring/50 after:size-1.5 after:rounded-full after:bg-background after:opacity-0 after:transition-opacity after:duration-150 peer-checked:after:opacity-100"
        />
        <span className="text-sm">{label}</span>
      </label>
      {children}
    </div>
  )
}

/** The unit select: as wide as the longest plural, so it never resizes. */
function UnitSelect({
  freq,
  interval,
  onChange,
}: {
  freq: RecurrenceFreq
  interval: number
  onChange: (freq: RecurrenceFreq) => void
}) {
  return (
    <Select
      value={freq}
      onValueChange={(next) => {
        const chosen = FREQS.find((item) => item === next)
        if (chosen) onChange(chosen)
      }}
    >
      <SelectTrigger
        aria-label="Unidade de tempo"
        className="h-8 w-28 rounded-md border-0 bg-muted pr-1.5 pl-2.5 font-medium shadow-none transition-[background-color,box-shadow] duration-150 ease-out-strong hover:bg-foreground/[0.07] aria-expanded:bg-foreground/10 dark:bg-muted dark:hover:bg-foreground/[0.07] pointer-coarse:h-9"
        {...SWIPE_IGNORE}
      >
        <SelectValue>
          {(current: RecurrenceFreq | null) =>
            current ? unitLabel(current, interval) : null
          }
        </SelectValue>
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false} align="end">
        {FREQS.map((item) => (
          <SelectItem
            key={item}
            value={item}
            className="pointer-coarse:min-h-11"
          >
            {unitLabel(item, interval)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

/**
 * Seven round toggles, Sunday first. The visible circle is 32px (36px on a
 * finger) inside a taller button, so the target stays 44px high. At least
 * one stays on: the last one does nothing when pressed.
 */
function WeekdayChips({
  days,
  onChange,
}: {
  days: readonly Weekday[]
  onChange: (days: Weekday[]) => void
}) {
  function toggle(day: Weekday) {
    const next = days.includes(day)
      ? days.filter((item) => item !== day)
      : [...days, day].toSorted((a, b) => a - b)
    if (next.length > 0) onChange(next)
  }

  return (
    <fieldset
      aria-label="Dias da semana"
      className="m-0 flex min-w-0 items-center justify-between gap-0.5 border-0 px-2.5 py-0"
    >
      {WEEKDAYS.map((day) => {
        const on = days.includes(day)
        return (
          <button
            key={day}
            type="button"
            aria-label={weekdayFullName(day)}
            aria-pressed={on}
            aria-disabled={on && days.length === 1 ? true : undefined}
            onClick={() => toggle(day)}
            className="group flex h-11 max-w-10 flex-1 items-center justify-center outline-none select-none pointer-fine:md:h-10"
            {...SWIPE_IGNORE}
          >
            <span
              aria-hidden
              className="flex size-8 items-center justify-center rounded-full bg-muted text-[13px] font-medium text-muted-foreground transition-[background-color,color,scale] duration-150 ease-out-strong group-hover:bg-foreground/[0.07] group-focus-visible:ring-3 group-focus-visible:ring-ring/50 group-active:scale-90 group-aria-pressed:bg-foreground group-aria-pressed:text-background pointer-coarse:size-9"
            >
              {weekdayInitial(day)}
            </span>
          </button>
        )
      })}
    </fieldset>
  )
}

/** Trailing controls of a choice: quiet until their option is the chosen one. */
function Trailing({
  active,
  onActivate,
  children,
}: {
  active: boolean
  onActivate: () => void
  children: ReactNode
}) {
  return (
    <div
      data-active={active || undefined}
      // Reaching for a control picks its option.
      onFocusCapture={() => {
        if (!active) onActivate()
      }}
      className="flex min-w-0 shrink-0 items-center gap-2 text-sm opacity-60 transition-opacity duration-150 ease-out-strong data-active:opacity-100"
    >
      {children}
    </div>
  )
}

/**
 * The custom editor of a repeat rule, as one grouped block like the "when"
 * section: "A cada [N] [unit]", the weekdays (weekly) or the monthly choice
 * (monthly), and how it ends, with the rule in words beneath. Controlled.
 * Changing the unit resets what belongs to the old one (see `withFrequency`).
 */
export function RepeatEditor({
  rule,
  onChange,
  start,
}: {
  rule: RecurrenceRule
  onChange: (rule: RecurrenceRule) => void
  /** The series' first occurrence: what weekdays and monthly choices follow. */
  start: Date
}) {
  const name = useId()
  const first = startOfDay(start)

  const days = rule.byWeekday?.length ? rule.byWeekday : [weekdayOf(start)]
  const choices = monthlyChoices(start, rule.monthly)
  const monthlyKey = rule.monthly?.kind === "weekday" ? rule.monthly.nth : "day"

  const { ends } = rule
  const untilValue =
    (ends.kind === "until" ? parseDateKey(ends.date) : null) ??
    parseDateKey(defaultUntil(rule.freq, start)) ??
    first
  const count = ends.kind === "count" ? ends.count : DEFAULT_COUNT

  function setEnds(next: RecurrenceEnds) {
    onChange({ ...rule, ends: next })
  }

  return (
    <div>
      <div className="rounded-lg border bg-card">
        <div className={ROW}>
          <span className="text-sm">A cada</span>
          <div className="flex items-center gap-2">
            <Stepper
              label="Intervalo"
              value={rule.interval}
              min={1}
              max={MAXIMUM_RECURRENCE_INTERVAL}
              onChange={(interval) => onChange({ ...rule, interval })}
            />
            <UnitSelect
              freq={rule.freq}
              interval={rule.interval}
              onChange={(freq) => onChange(withFrequency(rule, freq, start))}
            />
          </div>
        </div>

        <Collapse open={rule.freq === "weekly"}>
          <Divider />
          <WeekdayChips
            days={days}
            onChange={(byWeekday) => onChange({ ...rule, byWeekday })}
          />
        </Collapse>

        <Collapse open={rule.freq === "monthly"}>
          <Divider />
          <fieldset
            aria-label="Repetir no mês"
            className="m-0 min-w-0 border-0 p-0"
          >
            {choices.map((choice) => (
              <Choice
                key={choice.key}
                name={`${name}-monthly`}
                label={choice.label}
                checked={monthlyKey === choice.key}
                onSelect={() => onChange({ ...rule, monthly: choice.monthly })}
              />
            ))}
          </fieldset>
        </Collapse>

        <Divider />

        <fieldset aria-label="Termina" className="m-0 min-w-0 border-0 p-0">
          <p
            aria-hidden
            className="px-3.5 pt-2.5 pb-0.5 text-xs text-muted-foreground"
          >
            Termina
          </p>
          <Choice
            name={`${name}-ends`}
            label="Nunca"
            checked={ends.kind === "never"}
            onSelect={() => setEnds({ kind: "never" })}
          />
          <Divider />
          <Choice
            name={`${name}-ends`}
            label="Em"
            checked={ends.kind === "until"}
            onSelect={() =>
              setEnds({ kind: "until", date: toDateKey(untilValue) })
            }
          >
            <Trailing
              active={ends.kind === "until"}
              onActivate={() =>
                setEnds({ kind: "until", date: toDateKey(untilValue) })
              }
            >
              <DateField
                label="Termina em"
                value={untilValue}
                span={{ first, last: untilValue }}
                onSelect={(day) =>
                  setEnds({
                    kind: "until",
                    // An end before the first occurrence would be no series.
                    date: toDateKey(day < first ? first : day),
                  })
                }
              />
            </Trailing>
          </Choice>
          <Divider />
          <Choice
            name={`${name}-ends`}
            label="Após"
            checked={ends.kind === "count"}
            onSelect={() => setEnds({ kind: "count", count })}
          >
            <Trailing
              active={ends.kind === "count"}
              onActivate={() => setEnds({ kind: "count", count })}
            >
              <Stepper
                label="Número de repetições"
                value={count}
                min={1}
                max={MAXIMUM_RECURRENCE_COUNT}
                onChange={(next) => setEnds({ kind: "count", count: next })}
              />
              <span className="w-10">{count === 1 ? "vez" : "vezes"}</span>
            </Trailing>
          </Choice>
        </fieldset>
      </div>

      <p
        aria-live="polite"
        className="mt-2 min-h-4 text-xs text-muted-foreground"
      >
        <span
          key={describeRule(rule, start)}
          className="block animate-quiet-fade"
        >
          {describeRule(rule, start)}
        </span>
      </p>
    </div>
  )
}
