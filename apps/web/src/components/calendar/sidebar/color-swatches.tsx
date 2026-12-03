import { useId } from "react"
import { IconCheck } from "@tabler/icons-react"
import { CALENDAR_COLORS, type CalendarColor } from "api/calendar-shared"

import { cn } from "@workspace/ui/lib/utils"

import { calendarColorStyle } from "@/lib/calendar/colors"

/**
 * The eight pastels as native radios (the browser gives the tab stop and the
 * arrow keys). The only place colour is chrome rather than data, and only
 * because choosing a colour means seeing it.
 */
export function ColorSwatches({
  value,
  onChange,
}: {
  value: CalendarColor
  onChange: (color: CalendarColor) => void
}) {
  const name = useId()

  return (
    <fieldset className="m-0 grid min-w-0 grid-cols-8 justify-items-center border-0 p-0">
      <legend className="sr-only">Cor do calendário</legend>
      {CALENDAR_COLORS.map((color) => {
        const style = calendarColorStyle(color)
        const selected = color === value

        return (
          <label
            key={color}
            title={style.label}
            className={cn(
              "relative flex size-6 cursor-pointer items-center justify-center rounded-full transition-[scale,box-shadow] duration-150 ease-[var(--ease-out-strong)] select-none after:absolute after:-inset-1 active:scale-90 has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50 max-md:size-7",
              style.swatch,
              selected &&
                "ring-2 ring-foreground ring-offset-2 ring-offset-card"
            )}
          >
            <input
              type="radio"
              name={name}
              value={color}
              checked={selected}
              aria-label={style.label}
              onChange={() => onChange(color)}
              className="sr-only"
            />
            {selected ? (
              <IconCheck
                aria-hidden
                className="size-3.5 text-[oklch(0.205_0_0)]"
              />
            ) : null}
          </label>
        )
      })}
    </fieldset>
  )
}
