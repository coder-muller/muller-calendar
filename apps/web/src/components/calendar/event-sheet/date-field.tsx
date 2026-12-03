import { useEffect, useRef, useState } from "react"
import type { ChangeEvent, KeyboardEvent } from "react"
import { IconCalendar } from "@tabler/icons-react"

import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@workspace/ui/components/popover"
import { cn } from "@workspace/ui/lib/utils"

import { MiniMonth } from "@/components/calendar/mini-month"
import { PILL } from "@/components/calendar/event-sheet/pill"
import { SWIPE_IGNORE } from "@/components/calendar/event-sheet/swipe-ignore"
import { addDays, isSameDay, startOfDay } from "@/lib/calendar/dates"

const weekdayFormat = new Intl.DateTimeFormat("pt-BR", { weekday: "short" })

/** "qui" */
function weekdayName(date: Date): string {
  return weekdayFormat.format(date).replace(/\./g, "").slice(0, 3)
}

/** Digits only, at most eight: "03122026". */
function digitsOf(text: string): string {
  return text.replace(/\D/g, "").slice(0, 8)
}

/** "03122026" → "03/12/2026", slashes appearing as you type. */
function mask(digits: string): string {
  if (digits.length <= 2) return digits
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`
}

function format(date: Date): string {
  return mask(
    `${String(date.getDate()).padStart(2, "0")}${String(date.getMonth() + 1).padStart(2, "0")}${String(date.getFullYear()).padStart(4, "0")}`
  )
}

/** A real calendar day from eight digits (no 31/02, no year before 1000). */
function parse(digits: string): Date | null {
  if (digits.length !== 8) return null
  const day = Number(digits.slice(0, 2))
  const month = Number(digits.slice(2, 4))
  const year = Number(digits.slice(4))
  if (year < 1000) return null
  const date = new Date(year, month - 1, day)
  return date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === day
    ? date
    : null
}

/**
 * A date you can type ("03/12/2026", slashes filled in, numeric keypad on
 * phones) or pick from the month behind the calendar icon, with the weekday
 * as a quiet suffix. Nothing commits while typing: a complete real date
 * commits on blur or Enter; half a date reverts quietly; a complete but
 * impossible one (31/02) shakes the field and reverts. Escape reverts, and
 * ↑ ↓ step the day. The band in the month shows the span of the event.
 */
export function DateField({
  label,
  value,
  onSelect,
  span,
  className,
}: {
  label: string
  value: Date
  onSelect: (day: Date) => void
  /** First day and last day (inclusive) of the event, for the soft band. */
  span: { first: Date; last: Date }
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const [month, setMonth] = useState(value)
  // What is being typed; null shows the value, so outside changes flow in.
  const [draft, setDraft] = useState<string | null>(null)
  const [invalid, setInvalid] = useState(false)
  const fieldRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const monthRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const timer = invalid
      ? window.setTimeout(() => setInvalid(false), 700)
      : undefined
    return () => window.clearTimeout(timer)
  }, [invalid])

  function shake() {
    const element = fieldRef.current
    if (!element) return
    element.classList.remove("animate-shake")
    // Reading a layout property restarts the animation if it is mid-flight.
    element.getBoundingClientRect()
    element.classList.add("animate-shake")
    setInvalid(true)
  }

  function commit() {
    if (draft === null) return
    const digits = digitsOf(draft)
    setDraft(null)
    if (digits.length < 8) return
    const date = parse(digits)
    if (!date) {
      shake()
      return
    }
    if (!isSameDay(date, value)) onSelect(startOfDay(date))
  }

  function onChange(event: ChangeEvent<HTMLInputElement>) {
    setDraft(mask(digitsOf(event.target.value)))
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter") {
      // The form must not submit from a date.
      event.preventDefault()
      event.stopPropagation()
      commit()
    } else if (event.key === "Escape" && draft !== null) {
      event.preventDefault()
      event.stopPropagation()
      setDraft(null)
    } else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      event.preventDefault()
      const base = (draft !== null ? parse(digitsOf(draft)) : null) ?? value
      setDraft(null)
      onSelect(startOfDay(addDays(base, event.key === "ArrowUp" ? 1 : -1)))
    }
  }

  const text = draft ?? format(value)

  return (
    <div
      ref={fieldRef}
      onAnimationEnd={(event) => {
        if (event.target === event.currentTarget)
          event.currentTarget.classList.remove("animate-shake")
      }}
      className={cn(
        PILL,
        "min-w-0 cursor-text justify-start gap-1 py-0 pr-1 pl-2.5 transition-[background-color,box-shadow] active:scale-100 has-[input:focus]:ring-3 has-[input:focus]:ring-ring/50",
        invalid &&
          "ring-3 ring-destructive/40 has-[input:focus]:ring-destructive/40",
        className
      )}
    >
      <input
        ref={inputRef}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        enterKeyHint="done"
        placeholder="dd/mm/aaaa"
        aria-label={label}
        aria-invalid={invalid || undefined}
        value={text}
        onChange={onChange}
        onKeyDown={onKeyDown}
        onFocus={(event) => event.currentTarget.select()}
        onBlur={commit}
        className="w-[10ch] min-w-0 bg-transparent font-medium tabular-nums outline-none placeholder:text-muted-foreground/60 pointer-coarse:text-base"
        {...SWIPE_IGNORE}
      />
      <span
        aria-hidden
        className="text-sm font-normal text-muted-foreground max-[24rem]:hidden"
      >
        {weekdayName(value)}
      </span>
      <Popover
        open={open}
        onOpenChange={(next) => {
          // Reopening starts on the month of the date, wherever you wandered.
          if (next) setMonth(value)
          setOpen(next)
        }}
      >
        <PopoverTrigger
          render={
            <button
              type="button"
              aria-label={`Abrir calendário: ${label}`}
              className="flex size-6 shrink-0 items-center justify-center rounded-[5px] text-muted-foreground transition-[color,scale] duration-150 ease-out-strong outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 active:scale-90 pointer-coarse:size-7"
              {...SWIPE_IGNORE}
            />
          }
        >
          <IconCalendar aria-hidden className="size-4" />
        </PopoverTrigger>
        {/* A fixed width: the month's table fills its box, so `w-auto` would
            stretch it to the whole viewport. 288px is the sidebar's month. */}
        <PopoverContent
          align="end"
          initialFocus={() =>
            monthRef.current?.querySelector<HTMLElement>(
              '[data-day][tabindex="0"]'
            ) ?? true
          }
          finalFocus={inputRef}
          className="w-72 max-w-[calc(100vw-1.5rem)] gap-0 rounded-xl p-2"
        >
          <div ref={monthRef}>
            <MiniMonth
              caption="dropdowns"
              month={month}
              onMonthChange={setMonth}
              selected={value}
              highlightRange={{ start: span.first, end: addDays(span.last, 1) }}
              onSelect={(day) => {
                setDraft(null)
                onSelect(day)
                setOpen(false)
              }}
            />
          </div>
        </PopoverContent>
      </Popover>
    </div>
  )
}
