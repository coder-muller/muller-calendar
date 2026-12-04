import { cn } from "@workspace/ui/lib/utils"

import { ActivityChanges } from "@/components/calendar/event-sheet/activity-changes"
import { ActorAvatar } from "@/components/calendar/event-sheet/actor-avatar"
import type { ActivityEntry } from "@/lib/calendar/activity"
import {
  actorLabel,
  describeEntry,
  describeInstant,
  describeScope,
  formatRelative,
} from "@/lib/calendar/activity-copy"

/** Where an entry sits in the whole history: it decides how its rail runs. */
export type EntryPosition = "only" | "first" | "middle" | "last"

/**
 * The rail is one hairline behind the avatars, centred on them. The first
 * entry starts it at its avatar, the oldest ends it there, and the avatars
 * (with a card-coloured ring) cut the gap around themselves, so the line also
 * runs unbroken behind the day headings between them.
 */
const RAIL: Record<EntryPosition, string> = {
  only: "after:hidden",
  first: "after:top-3 after:bottom-0",
  middle: "after:inset-y-0",
  last: "after:top-0 after:h-3",
}

/**
 * One line of the history: the person on the rail, what they did, when, and
 * (for an edit) what it was before and what it is now. Quiet words, the name
 * and the new values in ink.
 */
export function ActivityEntryView({
  entry,
  position,
  viewerId,
  anchor,
  now,
}: {
  entry: ActivityEntry
  position: EntryPosition
  viewerId: string | null
  /** The date a repetition is described from. */
  anchor: Date
  now: Date
}) {
  const at = new Date(entry.at)
  const scope = describeScope(entry, now)

  return (
    <div className="grid grid-cols-[1.5rem_minmax(0,1fr)] gap-x-3 px-4 sm:px-6">
      <div
        className={cn(
          "relative flex justify-center after:absolute after:left-1/2 after:w-px after:-translate-x-1/2 after:bg-border",
          RAIL[position]
        )}
      >
        <ActorAvatar
          actor={entry.actor}
          className="relative z-10 ring-4 ring-card"
        />
      </div>

      <div
        className={cn(
          "min-w-0 pt-0.5",
          position === "first" || position === "middle" ? "pb-5" : "pb-0"
        )}
      >
        <div className="flex items-start justify-between gap-3">
          <p className="min-w-0 text-sm leading-5 [overflow-wrap:anywhere] text-muted-foreground">
            <span className="font-medium text-foreground">
              {actorLabel(entry.actor, viewerId)}
            </span>{" "}
            {describeEntry(entry, now)}
          </p>
          <time
            dateTime={entry.at}
            title={describeInstant(at)}
            className="shrink-0 text-xs leading-5 whitespace-nowrap text-muted-foreground tabular-nums"
          >
            {formatRelative(at, now)}
          </time>
        </div>

        {scope ? (
          <p className="mt-1.5">
            <span className="inline-flex rounded-full bg-muted px-2 py-0.5 text-xs leading-4 text-muted-foreground">
              {scope}
            </span>
          </p>
        ) : null}

        <ActivityChanges changes={entry.changes} anchor={anchor} now={now} />
      </div>
    </div>
  )
}
