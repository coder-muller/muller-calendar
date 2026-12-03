/* oxlint-disable jsx-a11y/prefer-tag-over-role, jsx-a11y/no-noninteractive-element-to-interactive-role, jsx-a11y/click-events-have-key-events -- a combobox over a list of times: the keys live on the input (aria-activedescendant), the options are pointer targets only */
import { useEffect, useId, useMemo, useRef, useState } from "react"

import { cn } from "@workspace/ui/lib/utils"

import { PILL, TIME_PILL_WIDTH } from "@/components/calendar/event-sheet/pill"
import { SWIPE_IGNORE } from "@/components/calendar/event-sheet/swipe-ignore"
import {
  durationHint,
  formatMinutes,
  parseTimeInput,
  timeSteps,
} from "@/components/calendar/event-sheet/time-input"
import { useCoarsePointer } from "@/components/calendar/event-sheet/use-coarse-pointer"
import {
  atMinutes,
  differenceInMinutes,
  minutesOfDay,
} from "@/lib/calendar/dates"

type TimeFieldProps = {
  label: string
  /** Only its time of day is edited; its date belongs to the date button. */
  value: Date
  onCommit: (minutes: number) => void
  /** The end field measures each option from here: "(1 h 30 min)". */
  hintFrom?: Date
  className?: string
}

const STEPS = timeSteps()
const LIST_MAX_PX = 224

type Option = { minutes: number; hint: string | null }

function buildOptions(value: Date, hintFrom: Date | undefined): Option[] {
  const current = minutesOfDay(value)
  const minutes = STEPS.includes(current)
    ? STEPS
    : [...STEPS, current].toSorted((a, b) => a - b)

  const options: Option[] = []
  for (const option of minutes) {
    if (!hintFrom) {
      options.push({ minutes: option, hint: null })
      continue
    }
    const lasts = differenceInMinutes(atMinutes(value, option), hintFrom)
    // An end before the start is not an option.
    if (lasts > 0) options.push({ minutes: option, hint: durationHint(lasts) })
  }
  return options
}

/** The option closest to what is typed, so the list follows the keyboard. */
function nearest(options: Option[], minutes: number): number | null {
  let best: Option | null = null
  for (const option of options) {
    if (
      !best ||
      Math.abs(option.minutes - minutes) < Math.abs(best.minutes - minutes)
    ) {
      best = option
    }
  }
  return best?.minutes ?? null
}

/** Phones get the native wheel; a desk gets a field you can type into. */
export function TimeField(props: TimeFieldProps) {
  const coarse = useCoarsePointer()
  return coarse ? <NativeTime {...props} /> : <TimeCombobox {...props} />
}

function NativeTime({ label, value, onCommit, className }: TimeFieldProps) {
  const text = formatMinutes(minutesOfDay(value))

  return (
    <input
      type="time"
      step={900}
      aria-label={label}
      value={text}
      className={cn(
        PILL,
        TIME_PILL_WIDTH,
        "appearance-none font-mono tabular-nums [&::-webkit-date-and-time-value]:text-center",
        className
      )}
      onChange={(event) => {
        const minutes = parseTimeInput(event.target.value)
        if (minutes !== null) onCommit(minutes)
      }}
      // A refused value (an end before the start) must not stay on screen.
      onBlur={(event) => {
        event.target.value = text
      }}
      {...SWIPE_IGNORE}
    />
  )
}

function TimeCombobox({
  label,
  value,
  onCommit,
  hintFrom,
  className,
}: TimeFieldProps) {
  const listId = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const scrollRef = useRef<"center" | "nearest" | null>(null)

  const current = minutesOfDay(value)
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<string | null>(null)
  const [active, setActive] = useState<number | null>(null)
  const [flipUp, setFlipUp] = useState(false)

  const options = useMemo(
    () => buildOptions(value, hintFrom),
    [value, hintFrom]
  )

  function openList() {
    if (open) return
    const input = inputRef.current
    const scroller = input?.closest<HTMLElement>("[data-event-scroll]")
    if (input && scroller) {
      const field = input.getBoundingClientRect()
      const area = scroller.getBoundingClientRect()
      const below = area.bottom - field.bottom
      const above = field.top - area.top
      setFlipUp(below < LIST_MAX_PX && above > below)
    }
    setActive(nearest(options, current))
    scrollRef.current = "center"
    setOpen(true)
  }

  function close() {
    setOpen(false)
    setEditing(null)
  }

  function commit(minutes: number) {
    onCommit(minutes)
    close()
  }

  function commitTyped() {
    if (editing === null) return
    const minutes = parseTimeInput(editing)
    if (minutes === null) close()
    else commit(minutes)
  }

  function move(step: 1 | -1) {
    if (!open) {
      openList()
      return
    }
    const index = options.findIndex((option) => option.minutes === active)
    const next =
      options[Math.min(Math.max(index + step, 0), options.length - 1)]
    if (next) {
      scrollRef.current = "nearest"
      setActive(next.minutes)
    }
  }

  // Keeps the highlighted option in view: centred when the list opens, the
  // smallest scroll that shows it while arrowing through.
  useEffect(() => {
    const mode = scrollRef.current
    const list = listRef.current
    if (!open || !mode || !list) return
    scrollRef.current = null
    const item = document.getElementById(`${listId}-${active}`)
    if (!item) return
    const top = item.offsetTop
    const bottom = top + item.offsetHeight
    if (mode === "center") {
      list.scrollTop = top - (list.clientHeight - item.offsetHeight) / 2
    } else if (top < list.scrollTop) {
      list.scrollTop = top
    } else if (bottom > list.scrollTop + list.clientHeight) {
      list.scrollTop = bottom - list.clientHeight
    }
  }, [open, active, listId])

  return (
    <div className={cn("relative", className)} {...SWIPE_IGNORE}>
      <input
        ref={inputRef}
        role="combobox"
        aria-label={label}
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-autocomplete="list"
        aria-activedescendant={
          open && active !== null ? `${listId}-${active}` : undefined
        }
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        inputMode="numeric"
        enterKeyHint="done"
        value={editing ?? formatMinutes(current)}
        className={cn(
          PILL,
          TIME_PILL_WIDTH,
          "cursor-default text-center font-mono tabular-nums"
        )}
        onFocus={(event) => {
          event.currentTarget.select()
          openList()
        }}
        onClick={openList}
        onChange={(event) => {
          const text = event.target.value
          setEditing(text)
          const parsed = parseTimeInput(text)
          if (parsed !== null) {
            scrollRef.current = "center"
            setActive(nearest(options, parsed))
          }
          if (!open) openList()
        }}
        onBlur={() => {
          commitTyped()
          setOpen(false)
          setEditing(null)
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault()
            move(event.key === "ArrowDown" ? 1 : -1)
          } else if (event.key === "Enter") {
            // Never submits the form: it only settles the time.
            event.preventDefault()
            if (editing !== null) {
              const parsed = parseTimeInput(editing)
              if (parsed !== null) commit(parsed)
              else close()
            } else if (open && active !== null) {
              commit(active)
            } else {
              openList()
            }
          } else if (event.key === "Escape" && open) {
            // Closes the list, not the sheet behind it.
            event.preventDefault()
            event.stopPropagation()
            close()
          }
        }}
      />
      {open ? (
        <ul
          ref={listRef}
          id={listId}
          role="listbox"
          aria-label={label}
          // Pressing an option must not blur the input before it is chosen.
          onMouseDown={(event) => event.preventDefault()}
          style={{ maxHeight: LIST_MAX_PX }}
          className={cn(
            "absolute right-0 z-20 w-max min-w-full animate-pop-in overflow-y-auto overscroll-contain rounded-lg bg-popover p-1 text-sm shadow-md ring-1 ring-foreground/10",
            flipUp
              ? "bottom-full mb-1 origin-bottom-right"
              : "top-full mt-1 origin-top-right"
          )}
        >
          {options.map((option) => (
            <li
              key={option.minutes}
              id={`${listId}-${option.minutes}`}
              role="option"
              aria-selected={option.minutes === current}
              data-active={option.minutes === active}
              onMouseMove={() => {
                if (active !== option.minutes) setActive(option.minutes)
              }}
              onClick={() => commit(option.minutes)}
              className="flex cursor-default items-baseline justify-between gap-4 rounded-md px-2.5 py-1.5 whitespace-nowrap select-none aria-selected:font-medium data-[active=true]:bg-muted max-md:py-2.5"
            >
              <span className="font-mono tabular-nums">
                {formatMinutes(option.minutes)}
              </span>
              {option.hint ? (
                <span className="text-xs text-muted-foreground">
                  {option.hint}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}
