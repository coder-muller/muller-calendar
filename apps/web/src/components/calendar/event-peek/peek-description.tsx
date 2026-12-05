import { IconChevronDown } from "@tabler/icons-react"
import { motion, useReducedMotion } from "motion/react"
import { useId, useLayoutEffect, useState } from "react"

import { cn } from "@workspace/ui/lib/utils"

// Same family as the popover's ease-out-strong.
const EASE = [0.23, 1, 0.32, 1] as const
const DURATION = 0.22

const LINES = 3

type Measure = { clamped: number; full: number; overflow: boolean }

/**
 * Measures the paragraph: how tall three lines are, how tall the whole text
 * is, and whether it overflows. Read from the line height so it stays right
 * while open (a rotation can make the text fit again).
 */
function useClamp() {
  // A callback ref: a plain useRef broke when the paragraph remounted.
  const [el, ref] = useState<HTMLParagraphElement | null>(null)
  const [measure, setMeasure] = useState<Measure | null>(null)

  useLayoutEffect(() => {
    if (!el) return undefined
    const read = () => {
      const full = el.scrollHeight
      const lineHeight = Number.parseFloat(getComputedStyle(el).lineHeight)
      const clamped = Math.min(full, lineHeight * LINES)
      setMeasure({ clamped, full, overflow: full > clamped + 1 })
    }
    read()
    const observer = new ResizeObserver(read)
    observer.observe(el)
    return () => observer.disconnect()
  }, [el])

  return { ref, measure }
}

/**
 * The event description: three lines, the rest on demand. The card is keyed
 * by event, so the open state resets with each event.
 */
export function PeekDescription({
  text,
  phone,
}: {
  text: string
  phone: boolean
}) {
  const id = useId()
  const reduce = useReducedMotion()
  const [open, setOpen] = useState(false)
  // The clamp comes back only once the height has finished closing.
  const [clampOn, setClampOn] = useState(true)
  const { ref, measure } = useClamp()

  const overflow = measure?.overflow ?? false
  const height =
    measure && overflow ? (open ? measure.full : measure.clamped) : "auto"

  function toggle() {
    if (open) {
      setOpen(false)
      // No animation to wait for.
      if (reduce) setClampOn(true)
    } else {
      setOpen(true)
      setClampOn(false)
    }
  }

  return (
    <div className="relative mt-1">
      <motion.div
        initial={false}
        animate={{ height }}
        transition={{ duration: reduce ? 0 : DURATION, ease: EASE }}
        onAnimationComplete={() => {
          if (!open) setClampOn(true)
        }}
        data-open={open}
        // overflow-hidden only here, so nothing else in the card is clipped.
        // The text size here too, so the fade (in em) is one line tall.
        className={cn(
          "overflow-hidden text-[13px]",
          overflow && "peek-desc-fade"
        )}
      >
        <p
          ref={ref}
          id={id}
          className={cn(
            "text-[13px] [overflow-wrap:anywhere] whitespace-pre-line text-muted-foreground",
            clampOn && "line-clamp-3"
          )}
        >
          {text}
        </p>
      </motion.div>

      {overflow ? (
        // Not a data-peek-action row: arrow keys keep walking the actions.
        <button
          type="button"
          onClick={toggle}
          aria-expanded={open}
          aria-controls={id}
          className={cn(
            "mt-1 -ml-2 inline-flex items-center gap-1 rounded-md px-2 text-xs font-medium text-muted-foreground transition-colors duration-100 outline-none hover:text-foreground focus-visible:bg-muted focus-visible:text-foreground",
            phone ? "h-11" : "h-7"
          )}
        >
          {open ? "Mostrar menos" : "Mostrar mais"}
          <IconChevronDown
            aria-hidden
            className={cn(
              "size-3.5 transition-transform duration-220 ease-out-strong motion-reduce:transition-none",
              open && "rotate-180"
            )}
          />
        </button>
      ) : null}
    </div>
  )
}
