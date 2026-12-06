import type { ReactNode } from "react"
import type { CalendarColor } from "api/calendar-shared"

import { cn } from "@workspace/ui/lib/utils"

import { calendarColorStyle } from "@/lib/calendar/colors"

export function ColorDot({
  color,
  className,
}: {
  color: CalendarColor
  className?: string
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "size-2.5 shrink-0 rounded-full",
        calendarColorStyle(color).dot,
        className
      )}
    />
  )
}

/** A key hint; hidden on touch, where there is no keyboard to press it on. */
export function KeyHint({
  children,
  onPrimary,
}: {
  children: ReactNode
  /** On the dark primary button the hint is a quiet tint of its own colour. */
  onPrimary?: boolean
}) {
  return (
    <kbd
      aria-hidden
      className={cn(
        "inline-flex h-5 min-w-5 items-center justify-center rounded-[5px] border px-1 font-sans text-[11px] leading-none font-medium pointer-coarse:hidden",
        onPrimary
          ? "border-transparent bg-primary-foreground/15 text-primary-foreground/70"
          : "border-border bg-muted/60 text-muted-foreground"
      )}
    >
      {children}
    </kbd>
  )
}

const HOW_TO: ReadonlyArray<{ title: string; body: string }> = [
  {
    title: "Abra as configurações",
    body: "No Google Agenda, vá em Configurações › Importar e exportar.",
  },
  {
    title: "Exporte seus calendários",
    body: "Clique em Exportar. Baixa um .zip com um .ics por calendário.",
  },
  {
    title: "Solte o arquivo aqui",
    body: "Pode ser o .zip inteiro ou só os .ics que quiser trazer.",
  },
]

/** The three steps in Google, short; a real sequence, so it is numbered. */
export function HowTo() {
  return (
    <ol className="grid gap-4 sm:grid-cols-3 sm:gap-6">
      {HOW_TO.map((step, index) => (
        <li key={step.title} className="flex gap-3 sm:flex-col sm:gap-2.5">
          <span
            aria-hidden
            className="grid size-6 shrink-0 place-items-center rounded-full border text-xs font-medium text-muted-foreground tabular-nums"
          >
            {index + 1}
          </span>
          <div className="min-w-0">
            <p className="text-sm font-medium">{step.title}</p>
            <p className="mt-0.5 text-[13px] text-pretty text-muted-foreground">
              {step.body}
            </p>
          </div>
        </li>
      ))}
    </ol>
  )
}

/** A hairline bar; `value` from 0 to 1. */
export function ProgressBar({
  value,
  label,
  className,
}: {
  value: number
  label: string
  className?: string
}) {
  const clamped = Math.min(1, Math.max(0, value))
  return (
    <div className={cn("h-1 overflow-hidden rounded-full bg-muted", className)}>
      <progress
        className="sr-only"
        aria-label={label}
        value={Math.round(clamped * 100)}
        max={100}
      />
      <div
        aria-hidden
        className="h-full origin-left rounded-full bg-foreground transition-transform duration-200 ease-(--ease-out-strong) motion-reduce:transition-none"
        style={{ transform: `scaleX(${clamped})` }}
      />
    </div>
  )
}
