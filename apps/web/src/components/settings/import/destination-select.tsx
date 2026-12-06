import { IconBan, IconLock, IconUsers } from "@tabler/icons-react"

import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components/select"
import { cn } from "@workspace/ui/lib/utils"

import { SWIPE_IGNORE } from "@/components/calendar/event-sheet/swipe-ignore"
import { formatCount } from "@/components/settings/import/format"
import { BASE_CHECK, rowName } from "@/components/settings/import/plan"
import { ColorDot } from "@/components/settings/import/small-parts"
import type { Destination, ImportRow } from "@/components/settings/import/types"
import type { Calendar } from "@/lib/calendar/types"

function encode(destination: Destination): string {
  if (destination.kind === "new") return `new:${destination.visibility}`
  if (destination.kind === "existing") {
    return `existing:${destination.calendarId}`
  }
  return "skip"
}

function decode(value: string): Destination | null {
  if (value === "skip") return { kind: "skip" }
  if (value === "new:private") return { kind: "new", visibility: "private" }
  if (value === "new:space") return { kind: "new", visibility: "space" }
  if (value.startsWith("existing:")) {
    return { kind: "existing", calendarId: value.slice("existing:".length) }
  }
  return null
}

/**
 * Where one Google calendar goes: a new calendar (only mine, or the
 * space's), one that already exists, or nowhere. A calendar that already
 * holds events from the file says how many, in the list.
 */
export function DestinationSelect({
  row,
  calendars,
  canShare,
  onChange,
  className,
}: {
  row: ImportRow
  /** Writable calendars of the space. */
  calendars: readonly Calendar[]
  canShare: boolean
  onChange: (destination: Destination) => void
  className?: string
}) {
  const { destination } = row
  const base = row.checks[BASE_CHECK]
  const known = base?.state === "ready" ? base.report.existingCalendars : []

  return (
    <Select
      value={encode(destination)}
      onValueChange={(next) => {
        const parsed = typeof next === "string" ? decode(next) : null
        if (parsed) onChange(parsed)
      }}
    >
      <SelectTrigger
        {...SWIPE_IGNORE}
        aria-label={`Destino de ${rowName(row)}`}
        className={cn(
          "w-full rounded-lg px-3 text-sm data-[size=default]:h-11 *:data-[slot=select-value]:gap-2 sm:data-[size=default]:h-10",
          className
        )}
      >
        <SelectValue>
          {(current: string | null) => {
            const value = current ? decode(current) : null
            if (!value || value.kind === "skip") {
              return (
                <>
                  <IconBan
                    aria-hidden
                    className="size-4 shrink-0 text-muted-foreground"
                  />
                  <span className="truncate text-muted-foreground">
                    Não importar
                  </span>
                </>
              )
            }
            if (value.kind === "new") {
              const Icon = value.visibility === "private" ? IconLock : IconUsers
              return (
                <>
                  <ColorDot color={row.color} />
                  <span className="truncate">Novo calendário</span>
                  <span className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
                    <Icon aria-hidden className="size-3" />
                    {value.visibility === "private" ? "Só eu" : "Espaço"}
                  </span>
                </>
              )
            }
            const calendar = calendars.find(
              (item) => item.id === value.calendarId
            )
            return (
              <>
                <ColorDot color={calendar?.color ?? row.color} />
                <span className="truncate" title={calendar?.name}>
                  {calendar?.name ?? "Calendário"}
                </span>
              </>
            )
          }}
        </SelectValue>
      </SelectTrigger>
      <SelectContent
        alignItemWithTrigger={false}
        align="end"
        className="min-w-64"
      >
        <SelectGroup>
          <SelectLabel>Novo calendário</SelectLabel>
          <SelectItem value="new:private" className="max-md:min-h-11">
            <IconLock aria-hidden className="text-muted-foreground" />
            <span>Só eu</span>
          </SelectItem>
          {canShare ? (
            <SelectItem value="new:space" className="max-md:min-h-11">
              <IconUsers aria-hidden className="text-muted-foreground" />
              <span>Espaço</span>
            </SelectItem>
          ) : null}
        </SelectGroup>
        {calendars.length > 0 ? (
          <>
            <SelectSeparator />
            <SelectGroup>
              <SelectLabel>Calendário existente</SelectLabel>
              {calendars.map((calendar) => {
                const entry = known.find(
                  (item) => item.calendarId === calendar.id
                )
                return (
                  <SelectItem
                    key={calendar.id}
                    value={`existing:${calendar.id}`}
                    className="max-md:min-h-11"
                  >
                    {/* The popup's item text never shrinks: cap it here. */}
                    <span className="flex w-full max-w-[min(18rem,calc(100vw-5.5rem))] items-center gap-2">
                      <ColorDot color={calendar.color} />
                      <span className="min-w-0 flex-1 truncate">
                        <bdi>{calendar.name}</bdi>
                      </span>
                      {entry ? (
                        <span className="shrink-0 text-xs whitespace-nowrap text-muted-foreground tabular-nums">
                          {formatCount(entry.count)}{" "}
                          {entry.count === 1 ? "já importado" : "já importados"}
                        </span>
                      ) : null}
                    </span>
                  </SelectItem>
                )
              })}
            </SelectGroup>
          </>
        ) : null}
        <SelectSeparator />
        <SelectItem value="skip" className="max-md:min-h-11">
          <IconBan aria-hidden className="text-muted-foreground" />
          <span>Não importar</span>
        </SelectItem>
      </SelectContent>
    </Select>
  )
}
