import { Link, useLocation } from "@tanstack/react-router"
import { useState } from "react"

import { buttonVariants } from "@workspace/ui/components/button"
import { cn } from "@workspace/ui/lib/utils"

import {
  ENTRANCE_FOOTER,
  ENTRANCE_LEAD,
  ENTRANCE_SUPPORT,
} from "@/components/auth/auth-motion"

const WEEKDAYS = [
  { key: "dom", label: "D" },
  { key: "seg", label: "S" },
  { key: "ter", label: "T" },
  { key: "qua", label: "Q" },
  { key: "qui", label: "Q" },
  { key: "sex", label: "S" },
  { key: "sab", label: "S" },
]

type Cell = { key: string; day?: number; ghost?: boolean }

/**
 * The last two weeks of this month, plus the day after its last one: the
 * "day 32" the address pointed at. Weeks start on Sunday, as in the calendar.
 */
function closingWeeks(today: Date): Cell[][] {
  const year = today.getFullYear()
  const month = today.getMonth()
  const last = new Date(year, month + 1, 0).getDate()
  const ghost = last + 1
  // Weekday the missing day would fall on, had the month one more day.
  const ghostWeekday = (new Date(year, month, last).getDay() + 1) % 7
  const firstOfRow = ghost - ghostWeekday

  const row = (start: number): Cell[] =>
    Array.from({ length: 7 }, (_, index) => {
      const day = start + index
      if (day < 1 || day > ghost) return { key: `blank-${day}` }
      return { key: String(day), day, ghost: day === ghost }
    })

  return [row(firstOfRow - 7), row(firstOfRow)]
}

/**
 * Page for an address the router doesn't know. The server answers these with
 * a real 404 status; this is what the person sees.
 *
 * Entrance (once, ~440ms): the heading rises with the closing weeks fading in
 * behind it, the text and button follow 60ms later, and the now line draws
 * under the missing day last, landing as everything else settles. Reduced
 * motion keeps only the fades, and the line is simply there.
 */
export function NotFound() {
  const { pathname } = useLocation()
  // Read once: the page must not change month under the person reading it.
  const [weeks] = useState(() => closingWeeks(new Date()))
  const [monthName] = useState(() =>
    new Intl.DateTimeFormat("pt-BR", { month: "long" }).format(new Date())
  )

  return (
    <main className="flex min-h-svh flex-col items-center justify-center pt-[max(3rem,env(safe-area-inset-top))] pr-[max(1.5rem,env(safe-area-inset-right))] pb-[max(3rem,env(safe-area-inset-bottom))] pl-[max(1.5rem,env(safe-area-inset-left))] text-center">
      <div
        aria-hidden
        className={cn(
          "mb-12 [mask-image:linear-gradient(to_bottom,rgb(0_0_0/0.4),#000_75%)] select-none",
          ENTRANCE_FOOTER
        )}
      >
        <p className="mb-3 px-1 text-left text-[13px] font-medium text-muted-foreground first-letter:uppercase">
          {monthName}
        </p>
        <div className="grid grid-cols-7 font-mono text-[13px] tabular-nums">
          {WEEKDAYS.map((weekday) => (
            <span
              key={weekday.key}
              className="flex h-8 w-9 items-center justify-center text-[11px] text-muted-foreground/70 sm:w-10"
            >
              {weekday.label}
            </span>
          ))}
          {weeks.flat().map((cell) => (
            <span
              key={cell.key}
              className={cn(
                "relative flex h-10 w-9 items-center justify-center text-muted-foreground sm:w-10",
                cell.ghost && "font-medium text-foreground"
              )}
            >
              {cell.day}
              {cell.ghost && (
                <span className="absolute bottom-1.5 left-1/2 h-[2px] w-4 origin-left -translate-x-1/2 rounded-full bg-calendar-now transition-[scale] delay-[120ms] duration-[320ms] ease-[var(--ease-out-strong)] motion-reduce:transition-none starting:scale-x-0" />
              )}
            </span>
          ))}
        </div>
      </div>

      <h1
        className={cn(
          "font-display text-[1.75rem] leading-[1.15] font-semibold tracking-[-0.01em] text-balance sm:text-[2rem]",
          ENTRANCE_LEAD
        )}
      >
        Este dia não está no calendário
      </h1>
      <div className={cn("flex flex-col items-center", ENTRANCE_SUPPORT)}>
        <p className="mt-3 max-w-[40ch] text-[15px] text-pretty text-muted-foreground">
          O endereço{" "}
          <span
            title={pathname}
            className="inline-block max-w-[22ch] truncate align-bottom font-mono text-[13px] text-foreground"
          >
            {pathname}
          </span>{" "}
          não existe ou foi movido.
        </p>
        <Link
          to="/"
          className={cn(
            buttonVariants({ size: "lg" }),
            "mt-8 h-11 rounded-lg px-5 transition-transform duration-150 ease-[var(--ease-out-strong)] active:scale-[0.97]"
          )}
        >
          Voltar ao início
        </Link>
      </div>
    </main>
  )
}
