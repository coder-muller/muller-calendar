import type { ReactNode } from "react"
import { IconCalendar, IconClock } from "@tabler/icons-react"

import { cn } from "@workspace/ui/lib/utils"

import { calendarColorStyle } from "@/lib/calendar/colors"

type Position = "first" | "middle" | "last"

type Entry = {
  id: string
  actor: string
  initials: string
  action: string
  when: string
  /** Before → after lines; an entry without any is a plain sentence. */
  changes?: ReactNode
}

/** The rail is one hairline behind the avatars, cut short at both ends. */
const RAIL: Record<Position, string> = {
  first: "after:top-3 after:bottom-0",
  middle: "after:inset-y-0",
  last: "after:top-0 after:h-3",
}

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
  return <span className="mx-1.5 text-muted-foreground">→</span>
}

function Dot({ color }: { color: "blue" | "rose" }) {
  return (
    <span
      className={cn(
        "mr-1.5 inline-block size-2 rounded-full align-middle",
        calendarColorStyle(color).dot
      )}
    />
  )
}

function ChangeLine({
  icon,
  children,
}: {
  icon: ReactNode
  children: ReactNode
}) {
  return (
    <li className="grid grid-cols-[0.875rem_minmax(0,1fr)] gap-x-2 text-sm leading-5">
      <span className="mt-[3px] size-3.5 text-muted-foreground [&>svg]:size-3.5">
        {icon}
      </span>
      <div className="min-w-0 [overflow-wrap:anywhere] tabular-nums">
        {children}
      </div>
    </li>
  )
}

const ENTRIES: readonly Entry[] = [
  {
    id: "reschedule",
    actor: "Marina Costa",
    initials: "MC",
    action: "alterou o evento",
    when: "há 12 min",
    changes: (
      <ul className="mt-1.5 flex flex-col gap-1">
        <ChangeLine icon={<IconClock aria-hidden />}>
          <Before>14:00 - 15:00</Before>
          <Arrow />
          <After>15:30 - 16:30</After>
        </ChangeLine>
        <ChangeLine icon={<IconCalendar aria-hidden />}>
          <Before>
            <Dot color="blue" />
            Geral
          </Before>
          <Arrow />
          <After>
            <Dot color="rose" />
            Audiências
          </After>
        </ChangeLine>
      </ul>
    ),
  },
  {
    id: "description",
    actor: "Rafael Teles",
    initials: "RT",
    action: "editou a descrição",
    when: "há 3 h",
  },
  {
    id: "created",
    actor: "Marina Costa",
    initials: "MC",
    action: "criou o evento",
    when: "ontem",
  },
]

function positionOf(index: number): Position {
  if (index === 0) return "first"
  return index === ENTRIES.length - 1 ? "last" : "middle"
}

/** The event sheet's history: who, what, when, and the edit before → after. */
export function FeatureHistory() {
  return (
    <div className="flex flex-col">
      <div className="flex items-center gap-3 border-b border-border px-4 py-3 sm:px-6">
        <span className="h-8 w-[3px] shrink-0 rounded-full bg-event-rose" />
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">
            Audiência de instrução · Ramos
          </p>
          <p className="text-xs text-muted-foreground">Histórico</p>
        </div>
      </div>
      <div className="pt-5 pb-4 sm:pb-5">
        {ENTRIES.map((entry, index) => {
          const position = positionOf(index)
          return (
            <div
              key={entry.id}
              className="grid grid-cols-[1.5rem_minmax(0,1fr)] gap-x-3 px-4 sm:px-6"
            >
              <div
                className={cn(
                  "relative flex justify-center after:absolute after:left-1/2 after:w-px after:-translate-x-1/2 after:bg-border",
                  RAIL[position]
                )}
              >
                <span className="relative z-10 grid size-6 place-items-center rounded-full bg-muted text-[10px] font-medium text-muted-foreground ring-4 ring-card">
                  {entry.initials}
                </span>
              </div>
              <div className={cn("min-w-0 pt-0.5", index < 2 && "pb-5")}>
                <div className="flex items-start justify-between gap-3">
                  <p className="min-w-0 text-sm leading-5 [overflow-wrap:anywhere] text-muted-foreground">
                    <span className="font-medium text-foreground">
                      {entry.actor}
                    </span>{" "}
                    {entry.action}
                  </p>
                  <span className="shrink-0 text-xs leading-5 whitespace-nowrap text-muted-foreground tabular-nums">
                    {entry.when}
                  </span>
                </div>
                {entry.changes}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
