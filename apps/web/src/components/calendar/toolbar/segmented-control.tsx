import { useId, useLayoutEffect, useRef, useState } from "react"
import type { ReactNode } from "react"
import { animate, useReducedMotion } from "motion/react"
import type { AnimationPlaybackControls } from "motion/react"

import { cn } from "@workspace/ui/lib/utils"

import { EASE_OUT_STRONG } from "@/lib/motion"

import { ShortcutTooltip } from "./shortcut-tooltip"

export type SegmentOption<Value extends string> = {
  value: Value
  /** What the segment shows. */
  label: ReactNode
  /** The full name for assistive tech when `label` is short ("Sem" → "Semana"). */
  name?: string
  disabled?: boolean
  /** Why it is disabled (shown as a tooltip). */
  hint?: string
  shortcut?: string
  /**
   * Only there while it is the chosen one (a custom period next to Dia /
   * Semana / Mês). It must be the last option; it grows in from nothing as
   * the pill travels to it, and shrinks away as the pill leaves it.
   */
  transient?: boolean
}

/** The segment's appearance and the pill's move are one gesture: same clock. */
const ENTER_SECONDS = 0.2
/** Leaving is the same gesture backwards, a little shorter. */
const LEAVE_SECONDS = 0.16

/** Where the pill sits: the chosen label's box, measured from the fieldset. */
type Rect = { x: number; w: number }

/**
 * `count` equal columns and, while the transient one is in, a last one that
 * is `progress` of a normal share: at rest (progress 1) it is a plain
 * `repeat(count + 1, minmax(0, 1fr))`, so every segment is the same width.
 */
function setTracks(fieldset: HTMLElement, count: number, progress: number) {
  const tracks = `repeat(${count}, minmax(0, 1fr))`
  fieldset.style.gridTemplateColumns =
    progress > 0 ? `${tracks} minmax(0, ${progress}fr)` : tracks
}

/**
 * One bordered group of segments with a single ink pill under the chosen
 * one. The pill is one element that glides from where it is to the chosen
 * label, so a quick back-and-forth retargets from the middle of the move.
 *
 * The pill is placed by MEASURING the chosen label (not by `index * 100%`),
 * so it lands exactly whatever the labels' widths: the container query
 * swapping "Semana" for "Sem", the sidebar opening, a font arriving, a
 * segment growing in. A ResizeObserver keeps it there between moves.
 *
 * A `transient` option makes the group grow a column. That column's width
 * and the pill's travel are driven by ONE progress value (200ms in, 160ms
 * out, the house ease-out), and every frame the pill is re-aimed at the
 * label's live box: it can never drift off the segment while the columns
 * slide under it. The first paint and prefers-reduced-motion skip the glide.
 *
 * It is a set of native radios: the browser gives it the tab stop (the chosen
 * one), the arrow keys and the announcement. The inputs are visually hidden;
 * their labels are the segments.
 */
export function SegmentedControl<Value extends string>({
  value,
  options,
  onChange,
  "aria-label": ariaLabel,
  className,
  itemClassName,
}: {
  value: Value
  options: readonly SegmentOption<Value>[]
  onChange: (value: Value) => void
  "aria-label": string
  className?: string
  itemClassName?: string
}) {
  const name = useId()
  const reduce = useReducedMotion() ?? false
  const fieldsetRef = useRef<HTMLFieldSetElement>(null)
  const pillRef = useRef<HTMLSpanElement>(null)
  const ghostLabelRef = useRef<HTMLLabelElement>(null)
  const ghostSizeRef = useRef<HTMLSpanElement>(null)
  /** What is on screen right now: the extra column's share (0..1) and the pill. */
  const drawn = useRef({ ghost: 0, x: 0, w: 0, ready: false })
  const running = useRef<AnimationPlaybackControls | null>(null)

  const base = options.filter((option) => !option.transient)
  const transient = options.find((option) => option.transient)
  const hasTransient = transient !== undefined

  // The column stays in the DOM while it leaves (so it can shrink away), and
  // keeps the last option it showed to draw itself with. Options are rebuilt
  // every render, so "changed" means a different value or name, not identity.
  const [mounted, setMounted] = useState(hasTransient)
  const [lastTransient, setLastTransient] = useState(transient)
  if (hasTransient && !mounted) setMounted(true)
  if (
    transient &&
    (lastTransient?.value !== transient.value ||
      lastTransient.name !== transient.name)
  ) {
    setLastTransient(transient)
  }
  const ghost = transient ?? (mounted ? lastTransient : undefined)
  // A count change ("5 dias" → "3 dias") re-measures the column, no re-entrance.
  const ghostKey = ghost?.name ?? ghost?.value

  useLayoutEffect(() => {
    const fieldset = fieldsetRef.current
    const pill = pillRef.current
    if (!fieldset || !pill) return undefined

    const target = (): Rect | null => {
      const label = fieldset
        .querySelector("input:checked")
        ?.closest<HTMLLabelElement>("label")
      return label ? { x: label.offsetLeft, w: label.offsetWidth } : null
    }

    const to = hasTransient ? 1 : 0
    const from = drawn.current.ghost
    const start: Rect = { x: drawn.current.x, w: drawn.current.w }
    const { ready } = drawn.current

    /** One frame of the gesture: the column's width, its label, the pill. */
    const frame = (progress: number) => {
      const share = from + (to - from) * progress
      drawn.current.ghost = share
      setTracks(fieldset, base.length, share)
      if (ghostLabelRef.current) {
        ghostLabelRef.current.style.opacity = String(share)
      }
      // Measured after the column moved: the label's box is where it is NOW.
      const end = target()
      if (!end) return
      const x = start.x + (end.x - start.x) * progress
      const w = start.w + (end.w - start.w) * progress
      drawn.current.x = x
      drawn.current.w = w
      pill.style.width = `${w}px`
      pill.style.transform = `translateX(${x}px)`
    }

    const finish = () => {
      running.current = null
      drawn.current.ready = true
      if (!hasTransient) {
        drawn.current.ghost = 0
        setTracks(fieldset, base.length, 0)
        setMounted(false)
      }
    }

    running.current?.stop()
    const end = target()
    const unchanged =
      from === to &&
      end !== null &&
      Math.abs(end.x - start.x) < 0.5 &&
      Math.abs(end.w - start.w) < 0.5
    if (reduce || !ready || unchanged) {
      frame(1)
      finish()
      return undefined
    }

    frame(0)
    running.current = animate(0, 1, {
      duration: hasTransient || from === to ? ENTER_SECONDS : LEAVE_SECONDS,
      ease: EASE_OUT_STRONG,
      onUpdate: frame,
      onComplete: finish,
    })
    return () => {
      running.current?.stop()
      running.current = null
    }
    // `ghostKey` only re-runs the move when the period's length changes.
    // oxlint-disable-next-line react/exhaustive-effect-dependencies
  }, [value, hasTransient, ghostKey, reduce, base.length])

  // Between moves: keep the pill (and the column's width) on the real boxes
  // when anything resizes them: the toolbar's container query, the sidebar,
  // a font, a label's text.
  useLayoutEffect(() => {
    const fieldset = fieldsetRef.current
    const pill = pillRef.current
    if (!fieldset || !pill) return undefined

    const sync = () => {
      if (running.current) return
      if (hasTransient && ghostSizeRef.current && ghostLabelRef.current) {
        drawn.current.ghost = 1
        setTracks(fieldset, base.length, 1)
        ghostLabelRef.current.style.opacity = "1"
      }
      const label = fieldset
        .querySelector("input:checked")
        ?.closest<HTMLLabelElement>("label")
      if (!label) return
      drawn.current.x = label.offsetLeft
      drawn.current.w = label.offsetWidth
      pill.style.width = `${label.offsetWidth}px`
      pill.style.transform = `translateX(${label.offsetLeft}px)`
    }

    const observer = new ResizeObserver(sync)
    observer.observe(fieldset)
    for (const label of fieldset.querySelectorAll("label")) {
      observer.observe(label)
    }
    if (ghostSizeRef.current) observer.observe(ghostSizeRef.current)
    return () => observer.disconnect()
    // The observed boxes come and go with these, so the observer is rebuilt.
    // oxlint-disable-next-line react/exhaustive-effect-dependencies
  }, [hasTransient, mounted, base.length])

  return (
    <fieldset
      ref={fieldsetRef}
      className={cn(
        "relative m-0 grid min-w-0 shrink-0 items-stretch rounded-lg border bg-muted/60 p-0.5",
        className
      )}
    >
      <legend className="sr-only">{ariaLabel}</legend>
      <span
        ref={pillRef}
        aria-hidden
        className="pointer-events-none absolute inset-y-0.5 left-0 w-0 rounded-md bg-primary shadow-xs"
      />
      {base.map((option) => {
        const label = (
          <label
            className={cn(
              "relative z-10 flex min-w-0 cursor-pointer items-center justify-center gap-1.5 rounded-md px-2.5 text-sm font-medium whitespace-nowrap text-muted-foreground transition-[color,scale] duration-150 ease-[var(--ease-out-strong)] select-none hover:text-foreground active:scale-[0.97] has-[:checked]:text-primary-foreground has-[:checked]:hover:text-primary-foreground has-[:disabled]:pointer-events-none has-[:disabled]:opacity-50 has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50 [&_svg]:size-3.5 [&_svg]:shrink-0",
              itemClassName
            )}
          >
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={option.value === value}
              disabled={option.disabled}
              aria-label={option.name}
              onChange={() => onChange(option.value)}
              className="sr-only"
            />
            {option.label}
          </label>
        )

        if (option.disabled && option.hint) {
          // A disabled control takes no pointer events, so the tooltip hangs
          // on a wrapper that does.
          return (
            <ShortcutTooltip key={option.value} label={option.hint}>
              <span className="flex min-w-0 [&>label]:flex-1">{label}</span>
            </ShortcutTooltip>
          )
        }
        if (option.name && option.shortcut) {
          return (
            <ShortcutTooltip
              key={option.value}
              label={option.name}
              shortcut={option.shortcut}
            >
              {label}
            </ShortcutTooltip>
          )
        }
        return (
          <span key={option.value} className="contents">
            {label}
          </span>
        )
      })}
      {ghost ? (
        // Its track grows from 0 to the label's own width. The padding lives
        // on the inner span (which keeps its natural size, and is what gets
        // measured) so the clipped label really can be 0 wide.
        <label
          ref={ghostLabelRef}
          inert={!hasTransient}
          className={cn(
            "relative z-10 flex min-w-0 cursor-pointer items-center justify-center overflow-hidden rounded-md text-sm font-medium whitespace-nowrap text-muted-foreground select-none has-[:checked]:text-primary-foreground has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50 [&_svg]:size-3.5 [&_svg]:shrink-0",
            itemClassName,
            "min-w-0 px-0"
          )}
          style={{ opacity: 0 }}
        >
          <input
            type="radio"
            name={name}
            value={ghost.value}
            checked={ghost.value === value}
            aria-label={ghost.name}
            onChange={() => onChange(ghost.value)}
            className="sr-only"
          />
          <span
            ref={ghostSizeRef}
            className="flex shrink-0 items-center justify-center gap-1.5 px-2.5"
          >
            {ghost.label}
          </span>
        </label>
      ) : null}
    </fieldset>
  )
}
