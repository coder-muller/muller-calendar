import type { ReactNode } from "react"
import {
  IconAlignLeft,
  IconCalendar,
  IconClock,
  IconLetterCase,
  IconLink,
  IconRepeat,
} from "@tabler/icons-react"

import { cn } from "@workspace/ui/lib/utils"

import type { ActivityCalendar, ActivityChange } from "@/lib/calendar/activity"
import {
  describeRepeat,
  describeTimeChange,
} from "@/lib/calendar/activity-copy"
import { calendarColorStyle } from "@/lib/calendar/colors"
import { describeLink } from "@/lib/calendar/links"

const ICON = "mt-[3px] size-3.5 shrink-0 text-muted-foreground"

/** One thing that changed: a quiet icon in a fixed gutter, the words beside it. */
function Line({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <li className="grid grid-cols-[0.875rem_minmax(0,1fr)] gap-x-2 text-sm leading-5">
      {icon}
      <div className="min-w-0 [overflow-wrap:anywhere]">{children}</div>
    </li>
  )
}

/** What it was: struck through and quiet, never gone from the page. */
function Before({ children }: { children: ReactNode }) {
  return (
    <del className="text-muted-foreground line-through decoration-muted-foreground/40">
      {children}
    </del>
  )
}

function After({ children }: { children: ReactNode }) {
  return <ins className="text-foreground no-underline">{children}</ins>
}

function Arrow() {
  return (
    <>
      <span aria-hidden className="mx-1.5 text-muted-foreground">
        →
      </span>
      <span className="sr-only"> para </span>
    </>
  )
}

/** A calendar with its dot; one that is gone or hidden is "outro calendário". */
function CalendarName({ calendar }: { calendar: ActivityCalendar | null }) {
  if (!calendar) return "outro calendário"
  return (
    <>
      <span
        aria-hidden
        className={cn(
          "mr-1.5 inline-block size-2 rounded-full align-middle",
          calendarColorStyle(calendar.color).dot
        )}
      />
      {calendar.name}
    </>
  )
}

function LinkLine({
  sign,
  label,
  url,
  removed,
}: {
  sign: "+" | "−"
  label: string
  url: string
  removed?: boolean
}) {
  const { label: name } = describeLink(url)
  return (
    <li className="flex gap-1.5">
      <span aria-hidden className="w-2.5 shrink-0 text-muted-foreground">
        {sign}
      </span>
      <span className="sr-only">{label} </span>
      {removed ? <Before>{name}</Before> : <After>{name}</After>}
    </li>
  )
}

function ChangeLine({
  change,
  anchor,
  now,
}: {
  change: ActivityChange
  /** The date a repetition is described from. */
  anchor: Date
  now: Date
}) {
  switch (change.field) {
    case "title":
      return (
        <Line icon={<IconLetterCase aria-hidden className={ICON} />}>
          <Before>{change.from}</Before>
          <Arrow />
          <After>{change.to}</After>
        </Line>
      )
    case "time": {
      const times = describeTimeChange(change.from, change.to, now)
      return (
        <Line icon={<IconClock aria-hidden className={ICON} />}>
          <Before>{times.from}</Before>
          <Arrow />
          <After>{times.to}</After>
        </Line>
      )
    }
    case "calendar":
      return (
        <Line icon={<IconCalendar aria-hidden className={ICON} />}>
          <Before>
            <CalendarName calendar={change.from} />
          </Before>
          <Arrow />
          <After>
            <CalendarName calendar={change.to} />
          </After>
        </Line>
      )
    case "recurrence":
      return (
        <Line icon={<IconRepeat aria-hidden className={ICON} />}>
          <Before>{describeRepeat(change.from, anchor)}</Before>
          <Arrow />
          <After>{describeRepeat(change.to, anchor)}</After>
        </Line>
      )
    case "links":
      return (
        <Line icon={<IconLink aria-hidden className={ICON} />}>
          <ul className="flex flex-col">
            {change.added.map((url) => (
              <LinkLine key={`+${url}`} sign="+" label="Adicionou" url={url} />
            ))}
            {change.removed.map((url) => (
              <LinkLine
                key={`-${url}`}
                sign="−"
                label="Removeu"
                url={url}
                removed
              />
            ))}
          </ul>
        </Line>
      )
    default:
      // Description.
      return (
        <Line icon={<IconAlignLeft aria-hidden className={ICON} />}>
          <span className="text-muted-foreground">Descrição editada</span>
        </Line>
      )
  }
}

/**
 * The before → after of an edit. A lone description change has no lines: its
 * sentence ("editou a descrição") says all there is to say, since the text
 * itself is never kept. Alongside other changes it gets its own quiet line.
 */
export function ActivityChanges({
  changes,
  anchor,
  now,
}: {
  changes: readonly ActivityChange[]
  anchor: Date
  now: Date
}) {
  const shown =
    changes.length === 1
      ? changes.filter((change) => change.field !== "description")
      : changes
  if (shown.length === 0) return null

  return (
    <ul className="mt-1.5 flex flex-col gap-1">
      {shown.map((change) => (
        <ChangeLine
          key={change.field}
          change={change}
          anchor={anchor}
          now={now}
        />
      ))}
    </ul>
  )
}
