import { Fragment, useEffect, useRef } from "react"
import { IconRepeat, IconSelector } from "@tabler/icons-react"
import type { RecurrenceRule } from "api/calendar-recurrence"

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@workspace/ui/components/dropdown-menu"
import { cn } from "@workspace/ui/lib/utils"

import { FormRow } from "@/components/calendar/event-sheet/form-row"
import { PILL } from "@/components/calendar/event-sheet/pill"
import { SWIPE_IGNORE } from "@/components/calendar/event-sheet/swipe-ignore"
import { capitalize } from "@/lib/calendar/dates"
import {
  describeRule,
  followStart,
  matchPreset,
  recurrencePresets,
} from "@/lib/calendar/recurrence-copy"

const CURRENT = "current"

const ROW =
  "flex min-h-11 items-center justify-between gap-3 px-3.5 pointer-fine:md:min-h-10"

/**
 * The "Repetir" section of the event form: one row with the current rule in a
 * pill, whose menu offers the presets for the event's start. A rule that is
 * no preset (a series cut by "Este e os seguintes" ends on a date) shows as
 * an extra checked item on top, so the menu stays truthful. Controlled:
 * `value` is the rule (null: does not repeat) and `onChange` receives the
 * next one.
 *
 * It also keeps the rule coherent with `start`: when the start moves to
 * another weekday or week of the month, a rule that was only the old start's
 * ("every Thursday", "the 1st Thursday") follows it. See `followStart`.
 */
export function RepeatField({
  value,
  onChange,
  start,
  allDay,
}: {
  value: RecurrenceRule | null
  onChange: (rule: RecurrenceRule | null) => void
  start: Date
  allDay: boolean
}) {
  const presets = recurrencePresets(start, allDay)
  const matched = matchPreset(value, start)

  // Follow the start: only the day matters, not the time of day.
  const latest = useRef({ value, onChange })
  useEffect(() => {
    latest.current = { value, onChange }
  })
  const previousStart = useRef(start)
  const startDay = start.getTime()
  useEffect(() => {
    const previous = previousStart.current
    const current = new Date(startDay)
    previousStart.current = current
    const { value: rule, onChange: change } = latest.current
    if (!rule) return
    const next = followStart(rule, previous, current)
    if (next !== rule) change(next)
  }, [startDay])

  const selected = matched === null ? CURRENT : matched.key
  const label =
    value === null
      ? "Não se repete"
      : (matched?.label ?? describeRule(value, start))

  function choose(key: string) {
    if (key === CURRENT) return
    const preset = presets.find((item) => item.key === key)
    if (preset) onChange(preset.rule)
  }

  return (
    <FormRow icon={<IconRepeat aria-hidden className="size-5" />}>
      <div>
        <div className="rounded-lg border bg-card">
          <div className={ROW}>
            <span className="shrink-0 text-sm">Repetir</span>
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <button
                    type="button"
                    aria-label={`Repetir: ${label}`}
                    title={label}
                    className={cn(PILL, "min-w-0 gap-1 pr-1.5")}
                    {...SWIPE_IGNORE}
                  />
                }
              >
                <span key={label} className="animate-quiet-fade truncate">
                  {label}
                </span>
                <IconSelector
                  aria-hidden
                  className="size-4 shrink-0 text-muted-foreground"
                />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-auto min-w-64">
                <DropdownMenuRadioGroup
                  value={selected}
                  onValueChange={(next) => choose(String(next))}
                >
                  {value !== null && matched === null ? (
                    <>
                      <DropdownMenuRadioItem
                        value={CURRENT}
                        closeOnClick
                        title={label}
                        className="pointer-coarse:min-h-11"
                      >
                        <span className="max-w-72 truncate">
                          {capitalize(label)}
                        </span>
                      </DropdownMenuRadioItem>
                      <DropdownMenuSeparator />
                    </>
                  ) : null}
                  {presets.map((preset, index) => (
                    <Fragment key={preset.key}>
                      <DropdownMenuRadioItem
                        value={preset.key}
                        closeOnClick
                        className="pointer-coarse:min-h-11"
                      >
                        {preset.label}
                      </DropdownMenuRadioItem>
                      {index === 0 ? <DropdownMenuSeparator /> : null}
                    </Fragment>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </div>
    </FormRow>
  )
}
