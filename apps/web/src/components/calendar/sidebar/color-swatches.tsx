import { useCallback, useEffect, useId, useRef, useState } from "react"
import type { CSSProperties } from "react"
import { IconCheck } from "@tabler/icons-react"
import { CALENDAR_COLORS, type CalendarColor } from "api/calendar-shared"

import { cn } from "@workspace/ui/lib/utils"

import { calendarColorStyle } from "@/lib/calendar/colors"

/** Soft fades only on the side(s) that still have swatches past the edge. */
function fadeMask(start: boolean, end: boolean): CSSProperties {
  if (!start && !end) return {}
  const image = `linear-gradient(to right, ${start ? "transparent" : "black"}, black 12px, black calc(100% - 12px), ${end ? "transparent" : "black"})`
  return { maskImage: image, WebkitMaskImage: image }
}

/**
 * The eight pastels as one row that scrolls sideways when it does not fit.
 * Native radios (the browser gives the tab stop and the arrow keys); the
 * chosen one is scrolled into view. The only place colour is chrome rather
 * than data, and only because choosing a colour means seeing it.
 */
export function ColorSwatches({
  value,
  onChange,
}: {
  value: CalendarColor
  onChange: (color: CalendarColor) => void
}) {
  const name = useId()
  const scrollerRef = useRef<HTMLDivElement>(null)
  const [edges, setEdges] = useState({ start: false, end: false })

  const measure = useCallback(() => {
    const scroller = scrollerRef.current
    if (!scroller) return
    const start = scroller.scrollLeft > 1
    const end =
      scroller.scrollLeft + scroller.clientWidth < scroller.scrollWidth - 1
    setEdges((current) =>
      current.start === start && current.end === end ? current : { start, end }
    )
  }, [])

  useEffect(() => {
    const scroller = scrollerRef.current
    if (!scroller) return undefined
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(scroller)
    return () => observer.disconnect()
  }, [measure])

  return (
    <fieldset className="m-0 min-w-0 border-0 p-0">
      <legend className="sr-only">Cor do calendário</legend>
      <div
        ref={scrollerRef}
        onScroll={measure}
        style={fadeMask(edges.start, edges.end)}
        className="-mx-1.5 flex touch-pan-x snap-x snap-proximity scroll-px-4 [scrollbar-width:none] gap-2.5 overflow-x-auto overscroll-x-contain px-1.5 py-1.5 [&::-webkit-scrollbar]:hidden"
      >
        {CALENDAR_COLORS.map((color) => {
          const style = calendarColorStyle(color)
          const selected = color === value

          return (
            <label
              key={color}
              title={style.label}
              className={cn(
                "relative flex size-7 shrink-0 cursor-pointer snap-center items-center justify-center rounded-full transition-[scale,box-shadow] duration-[160ms] ease-[var(--ease-out-strong)] select-none after:absolute after:-inset-1 hover:scale-100 active:scale-90 has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50 motion-reduce:transition-none pointer-coarse:size-8",
                style.swatch,
                selected
                  ? "scale-100 ring-2 ring-foreground ring-offset-2 ring-offset-card has-[:focus-visible]:ring-foreground"
                  : "scale-[0.92]"
              )}
            >
              <input
                type="radio"
                name={name}
                value={color}
                checked={selected}
                aria-label={style.label}
                onChange={(event) => {
                  onChange(color)
                  event.currentTarget.parentElement?.scrollIntoView({
                    inline: "nearest",
                    block: "nearest",
                  })
                }}
                className="sr-only"
              />
              <IconCheck
                aria-hidden
                className={cn(
                  "size-3.5 text-[oklch(0.205_0_0)] transition-[scale,opacity] duration-[160ms] ease-[var(--ease-out-strong)] motion-reduce:transition-none",
                  selected ? "scale-100 opacity-100" : "scale-50 opacity-0"
                )}
              />
            </label>
          )
        })}
      </div>
    </fieldset>
  )
}
