import { useId } from "react"
import { m, useReducedMotion } from "motion/react"

import { cn } from "@workspace/ui/lib/utils"

import { RiskDot } from "@/components/settings/audit/risk-mark"
import type { AuditSearch } from "@/lib/audit/search"

type RiskValue = NonNullable<AuditSearch["risk"]> | "all"

const OPTIONS: readonly {
  value: RiskValue
  label: string
  /** Only the options that filter by risk carry its dot. */
  dot?: "medium" | "high"
}[] = [
  { value: "all", label: "Todos" },
  { value: "medium", label: "Médio e alto", dot: "medium" },
  { value: "high", label: "Alto", dot: "high" },
]

/** The pill glides to the chosen segment: one spring, no bounce. */
const PILL_SPRING = { type: "spring", visualDuration: 0.25, bounce: 0 } as const

/**
 * "Todos / Médio e alto / Alto": the minimum risk to list. The same look as
 * the calendar toolbar's control (an ink pill under the chosen segment), here
 * with the pill as a shared-layout element so it travels between segments.
 * Native radios underneath: the browser gives it the arrow keys and the
 * announcement. Full width on a phone, as wide as its labels from `sm`.
 */
export function RiskControl({
  value,
  onChange,
}: {
  value: RiskValue
  onChange: (value: RiskValue) => void
}) {
  const name = useId()
  const reduce = useReducedMotion() ?? false

  return (
    <fieldset className="relative m-0 grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_minmax(0,1fr)] rounded-lg border bg-muted/60 p-0.5 sm:inline-grid sm:w-fit sm:grid-cols-[repeat(3,auto)]">
      <legend className="sr-only">Nível de risco</legend>
      {OPTIONS.map((option) => {
        const checked = option.value === value
        return (
          <label
            key={option.value}
            className={cn(
              "relative flex h-10 min-w-0 cursor-pointer touch-manipulation items-center justify-center gap-1.5 rounded-md px-2 text-sm font-medium whitespace-nowrap text-muted-foreground transition-[color,scale] duration-150 ease-out-strong select-none hover:text-foreground active:scale-[0.97] has-focus-visible:ring-3 has-focus-visible:ring-ring/50 sm:h-8 sm:px-3.5",
              checked && "text-primary-foreground hover:text-primary-foreground"
            )}
          >
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={checked}
              onChange={() => onChange(option.value)}
              className="sr-only"
            />
            {checked ? (
              <m.span
                layoutId={`${name}-pill`}
                aria-hidden
                transition={reduce ? { duration: 0 } : PILL_SPRING}
                className="absolute inset-0 rounded-md bg-primary shadow-xs"
              />
            ) : null}
            {option.dot ? (
              <RiskDot risk={option.dot} className="relative" />
            ) : null}
            <span className="relative truncate">{option.label}</span>
          </label>
        )
      })}
    </fieldset>
  )
}
