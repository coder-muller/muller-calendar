import { useId } from "react"
import type { CSSProperties, ReactNode } from "react"

import { cn } from "@workspace/ui/lib/utils"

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
}

/**
 * One bordered group of equal segments with a single ink pill under the
 * chosen one. The pill is one element that slides with a CSS transform
 * (200ms, the house ease-out) instead of each segment fading its own
 * background, so a quick back-and-forth retargets from where it is.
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
  const index = Math.max(
    0,
    options.findIndex((option) => option.value === value)
  )
  const style: CSSProperties & Record<"--segments", number> = {
    "--segments": options.length,
  }

  return (
    <fieldset
      style={style}
      className={cn(
        "relative m-0 grid min-w-0 shrink-0 grid-cols-[repeat(var(--segments),minmax(0,1fr))] items-stretch rounded-lg border bg-muted/60 p-0.5",
        className
      )}
    >
      <legend className="sr-only">{ariaLabel}</legend>
      <span
        aria-hidden
        className="pointer-events-none absolute inset-y-0.5 left-0.5 w-[calc((100%-4px)/var(--segments))] rounded-md bg-primary shadow-xs transition-transform duration-200 ease-[var(--ease-out-strong)] motion-reduce:transition-none"
        style={{ transform: `translateX(${index * 100}%)` }}
      />
      {options.map((option) => {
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
    </fieldset>
  )
}
