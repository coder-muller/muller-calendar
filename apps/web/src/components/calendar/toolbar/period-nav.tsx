import { IconChevronLeft, IconChevronRight } from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"

import {
  clampCount,
  isRangeView,
  type CalendarView,
} from "@/lib/calendar/dates"

import { ShortcutTooltip } from "./shortcut-tooltip"

type Labels = { previous: string; next: string }

const LABELS: Record<"day" | "week" | "month", Labels> = {
  day: { previous: "Dia anterior", next: "Próximo dia" },
  week: { previous: "Semana anterior", next: "Próxima semana" },
  month: { previous: "Mês anterior", next: "Próximo mês" },
}

/** A custom period steps by its own length: "3 dias anteriores". */
function periodLabels(view: "days" | "weeks", count: number | undefined) {
  const n = clampCount(view, count ?? 0)
  return view === "days"
    ? { previous: `${n} dias anteriores`, next: `Próximos ${n} dias` }
    : { previous: `${n} semanas anteriores`, next: `Próximas ${n} semanas` }
}

/** The phone's week is three days. */
const COMPACT_WEEK_LABELS = {
  previous: "3 dias anteriores",
  next: "Próximos 3 dias",
}

/** Inside the group the buttons are flat; the group carries the border. */
const SEGMENT =
  "h-full rounded-none px-0 focus-visible:ring-inset focus-visible:border-transparent"

/** ‹ Hoje ›: one bordered group, the way a segmented control reads. */
export function PeriodNav({
  view,
  compact,
  count,
  onPrevious,
  onToday,
  onNext,
}: {
  view: CalendarView
  compact: boolean
  count: number | undefined
  onPrevious: () => void
  onToday: () => void
  onNext: () => void
}) {
  const labels: Labels = isRangeView(view)
    ? periodLabels(view, count)
    : compact && view === "week"
      ? COMPACT_WEEK_LABELS
      : LABELS[view]

  return (
    <fieldset className="m-0 flex h-11 min-w-0 shrink-0 items-stretch divide-x overflow-hidden rounded-lg border bg-card p-0 shadow-xs">
      <legend className="sr-only">Navegar pelo calendário</legend>
      <ShortcutTooltip label={labels.previous} shortcut="←">
        <Button
          type="button"
          variant="ghost"
          aria-label={labels.previous}
          onClick={onPrevious}
          className={`${SEGMENT} w-11 pointer-fine:md:w-9`}
        >
          <IconChevronLeft aria-hidden />
        </Button>
      </ShortcutTooltip>
      <ShortcutTooltip label="Ir para hoje" shortcut="T">
        <Button
          type="button"
          variant="ghost"
          onClick={onToday}
          className={`${SEGMENT} px-3.5`}
        >
          Hoje
        </Button>
      </ShortcutTooltip>
      <ShortcutTooltip label={labels.next} shortcut="→">
        <Button
          type="button"
          variant="ghost"
          aria-label={labels.next}
          onClick={onNext}
          className={`${SEGMENT} w-11 pointer-fine:md:w-9`}
        >
          <IconChevronRight aria-hidden />
        </Button>
      </ShortcutTooltip>
    </fieldset>
  )
}
