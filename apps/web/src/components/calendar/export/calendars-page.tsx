import { cn } from "@workspace/ui/lib/utils"

import { calendarColorStyle } from "@/lib/calendar/colors"
import type { Calendar } from "@/lib/calendar/types"

import {
  SelectionHeader,
  SettingsChoice,
  SettingsChoices,
} from "./export-settings"

/** The calendar's colour as a small dot: the one place colour shows here. */
function Dot({ calendar }: { calendar: Calendar }) {
  return (
    <span
      aria-hidden
      className={cn(
        "size-2.5 shrink-0 rounded-full",
        calendarColorStyle(calendar.color).dot
      )}
    />
  )
}

/** Which calendars go in; the last one cannot be switched off. */
export function CalendarsPage({
  calendars,
  chosen,
  onToggle,
  onAll,
  onVisible,
  hasVisible,
}: {
  calendars: Calendar[]
  chosen: ReadonlySet<string>
  onToggle: (id: string) => void
  onAll: () => void
  onVisible: () => void
  /** Whether the sidebar shows any calendar at all. */
  hasVisible: boolean
}) {
  return (
    <div className="flex flex-col gap-2">
      <SelectionHeader
        summary={`${chosen.size} de ${calendars.length} ${
          calendars.length === 1 ? "calendário" : "calendários"
        }`}
        actions={[
          { label: "Todos", onClick: onAll },
          { label: "Visíveis", onClick: onVisible, disabled: !hasVisible },
        ]}
      />
      <SettingsChoices label="Calendários" multiple>
        {calendars.map((calendar) => {
          const selected = chosen.has(calendar.id)

          return (
            <SettingsChoice
              key={calendar.id}
              selected={selected}
              locked={selected && chosen.size === 1}
              onSelect={() => onToggle(calendar.id)}
              label={calendar.name}
              leading={<Dot calendar={calendar} />}
            />
          )
        })}
      </SettingsChoices>
    </div>
  )
}
