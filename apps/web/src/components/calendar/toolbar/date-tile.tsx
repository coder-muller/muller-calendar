import { formatDayLong, formatMonthShort } from "@/lib/calendar/dates"

import { ShortcutTooltip } from "./shortcut-tooltip"

/**
 * Today, as a small calendar page: month over day number, in mono. It is the
 * one place that always shows the real date, and it is a button for the thing
 * you want when you look at it: go to today. Hidden when the toolbar is too
 * narrow for it (the "Hoje" button is always there).
 */
export function DateTile({
  today,
  onClick,
}: {
  today: Date
  onClick: () => void
}) {
  return (
    <ShortcutTooltip label="Ir para hoje" shortcut="T">
      <button
        type="button"
        onClick={onClick}
        aria-label={`Hoje é ${formatDayLong(today)}. Ir para hoje`}
        className="hidden size-10 shrink-0 flex-col overflow-hidden rounded-lg border bg-card shadow-xs transition-[background-color,scale] duration-150 ease-[var(--ease-out-strong)] outline-none select-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 active:scale-[0.96] @2xl:flex"
      >
        <span className="flex h-[14px] items-center justify-center border-b bg-muted/70 text-[9px] leading-none font-medium tracking-wider text-muted-foreground">
          {formatMonthShort(today)}
        </span>
        <span className="flex flex-1 items-center justify-center font-mono text-base leading-none font-semibold tabular-nums">
          {today.getDate()}
        </span>
      </button>
    </ShortcutTooltip>
  )
}
