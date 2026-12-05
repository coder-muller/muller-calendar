import { SWIPE_IGNORE } from "@/components/calendar/event-sheet/swipe-ignore"
import { DateField } from "@/components/calendar/event-sheet/date-field"
import { parseDateKey, toDateKey } from "@/lib/calendar/dates"
import {
  EXPORT_PERIOD_PRESET_COPY,
  EXPORT_PERIOD_PRESETS,
  type ExportPeriod,
  type ExportPeriodPreset,
} from "@/lib/export/options"
import {
  checkPeriod,
  describePeriod,
  lastAllowedDay,
  periodDayCount,
  resolvePeriod,
  type PeriodContext,
} from "@/lib/export/period"

import {
  SettingsChoice,
  SettingsChoices,
  SettingsGroup,
  SettingsSection,
} from "./export-settings"

const numericDay = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
})

/** "1 a 31 de dez.": the year is left out when the period is in this one. */
export function describePeriodShort(period: ExportPeriod, today: Date): string {
  const text = describePeriod(period)
  const year = String(today.getFullYear())
  return period.from.startsWith(year) && period.to.startsWith(year)
    ? text.replace(/ de \d{4}$/, "")
    : text
}

function DateRow({
  label,
  value,
  span,
  onSelect,
}: {
  label: string
  value: Date
  span: { first: Date; last: Date }
  onSelect: (day: Date) => void
}) {
  return (
    <div className="flex h-12 items-center gap-3 px-4 text-sm">
      <span className="font-medium">{label}</span>
      <DateField
        label={label}
        value={value}
        span={span}
        onSelect={onSelect}
        className="ml-auto"
      />
    </div>
  )
}

/** What the typed days amount to, or what is wrong with them. */
function Verdict({ period }: { period: ExportPeriod }) {
  const check = checkPeriod(period.from, period.to)
  let text: string
  let problem = true

  if (check === "ok") {
    const days = periodDayCount(period)
    text = days === 1 ? "1 dia" : `${days} dias`
    problem = false
  } else if (check === "reversed") {
    text = "A data final vem antes da inicial."
  } else if (check === "too-long") {
    const last = parseDateKey(lastAllowedDay(period.from))
    text = last
      ? `No máximo 1 ano (até ${numericDay.format(last)}).`
      : "No máximo 1 ano."
  } else {
    text = "Data inválida."
  }

  return (
    <p
      aria-live="polite"
      // Two lines reserved: a verdict coming or changing never moves the list.
      className={
        problem
          ? "mx-5 min-h-[2lh] text-xs text-pretty text-destructive"
          : "mx-5 min-h-[2lh] text-xs text-pretty text-muted-foreground tabular-nums"
      }
    >
      {text}
    </p>
  )
}

/**
 * The period: two dates at the top (typing one turns the choice into
 * "Personalizado"), and the usual spans below, each with its days.
 */
export function PeriodPage({
  period,
  context,
  onPreset,
  onDays,
}: {
  period: ExportPeriod
  context: PeriodContext
  onPreset: (preset: ExportPeriodPreset) => void
  onDays: (days: { from: string; to: string }) => void
}) {
  const from = parseDateKey(period.from) ?? context.today
  const to = parseDateKey(period.to) ?? from
  const span =
    from.getTime() <= to.getTime()
      ? { first: from, last: to }
      : { first: to, last: from }

  return (
    <SettingsSection>
      <div className="flex flex-col gap-2">
        <SettingsGroup label="Datas" {...SWIPE_IGNORE}>
          <DateRow
            label="De"
            value={from}
            span={span}
            onSelect={(day) => {
              // Past "Até": it comes along to the same day; more than a year
              // before it: "Até" is pulled in to the limit.
              const key = toDateKey(day)
              const last = lastAllowedDay(key)
              const end = period.to < key ? key : period.to
              onDays({ from: key, to: end > last ? last : end })
            }}
          />
          <DateRow
            label="Até"
            value={to}
            span={span}
            onSelect={(day) => {
              // Before "De": it comes along. Past a year: stops at the limit.
              const key = toDateKey(day)
              if (key < period.from) {
                onDays({ from: key, to: key })
                return
              }
              const last = lastAllowedDay(period.from)
              onDays({ from: period.from, to: key > last ? last : key })
            }}
          />
        </SettingsGroup>
        <Verdict period={period} />
      </div>

      <SettingsChoices label="Período" heading="Atalhos">
        {EXPORT_PERIOD_PRESETS.map((preset) => (
          <SettingsChoice
            key={preset}
            selected={period.preset === preset}
            onSelect={() => onPreset(preset)}
            label={EXPORT_PERIOD_PRESET_COPY[preset]}
            hint={
              preset === "custom"
                ? "Use as datas de cima"
                : describePeriodShort(
                    resolvePeriod(preset, context),
                    context.today
                  )
            }
          />
        ))}
      </SettingsChoices>
    </SettingsSection>
  )
}
