import { useState } from "react"
import { IconChevronRight, IconHistory } from "@tabler/icons-react"

import { cn } from "@workspace/ui/lib/utils"

import { ActorAvatar } from "@/components/calendar/event-sheet/actor-avatar"
import { useHistoryActions } from "@/components/calendar/event-sheet/use-history-deck"
import {
  minuteToDate,
  useMinute,
} from "@/components/calendar/views/time-grid/use-clock"
import { useSessionUser } from "@/lib/auth/use-session-user"
import { describeLatest, recentActors } from "@/lib/calendar/activity-copy"
import { useEventActivity } from "@/lib/calendar/queries"
import type { VisibleEvent } from "@/lib/calendar/types"

/** How many people the stack shows before it stops adding faces. */
const MAX_FACES = 3

/**
 * The way into an event's history, at the end of the sheet: who touched it
 * last and when, with the faces of those who did. Full width with a hairline
 * above, so it reads as a row of the sheet and not as a button in the form.
 * While the history loads, a skeleton holds the exact height; if it fails the
 * row still opens the card, which carries the error and the retry. Holiday
 * events have no history, so no row.
 */
export function HistoryRow({
  event,
  className,
}: {
  event: VisibleEvent
  /** Spacing from the sheet it sits in (the bottom bleed, the safe area). */
  className?: string
}) {
  const { show } = useHistoryActions()
  const viewerId = useSessionUser()?.id ?? null
  const hasHistory = event.calendar.kind !== "holidays"
  const activity = useEventActivity(hasHistory ? event.eventId : null)
  const now = minuteToDate(useMinute())

  // The row fades in only when the answer came after it was already on
  // screen; when it was cached, it is simply there.
  const [waited, setWaited] = useState(activity.isPending)
  if (activity.isPending && !waited) setWaited(true)
  const fade = waited ? "animate-quiet-fade" : undefined

  if (!hasHistory) return null

  const entries = activity.data
  const latest = entries?.[0]
  const actors = entries ? recentActors(entries, MAX_FACES) : []

  return (
    <div className={cn("-mx-4 border-t sm:-mx-6", className)}>
      <button
        type="button"
        onClick={(click) => show(click.currentTarget)}
        className="group/history flex min-h-11 w-full touch-manipulation items-center gap-3 px-4 py-2 text-left transition-[background-color,scale] duration-[160ms] ease-out-strong outline-none select-none hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset motion-safe:active:scale-[0.99] sm:px-6 pointer-coarse:min-h-12"
      >
        {activity.isPending ? (
          <span
            aria-hidden
            className="block size-6 shrink-0 animate-pulse rounded-full bg-muted"
          />
        ) : actors.length > 0 ? (
          <span className={cn("flex shrink-0 items-center", fade)}>
            {actors.map((actor, index) => (
              <span
                key={actor?.id ?? "gone"}
                // The most recent face on top.
                style={{ zIndex: actors.length - index }}
                className={cn("relative flex", index > 0 && "-ml-1.5")}
              >
                <ActorAvatar actor={actor} className="ring-2 ring-card" />
              </span>
            ))}
          </span>
        ) : (
          <span
            aria-hidden
            className={cn(
              "flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground",
              fade
            )}
          >
            <IconHistory className="size-3.5" />
          </span>
        )}

        <span className="flex min-w-0 flex-1 flex-col">
          <span className="flex h-5 items-center text-sm font-medium">
            Histórico
          </span>
          {activity.isPending ? (
            <span className="flex h-4 items-center">
              <span
                aria-hidden
                className="block h-3 w-36 max-w-full animate-pulse rounded-md bg-muted"
              />
            </span>
          ) : (
            <span
              className={cn(
                "h-4 truncate text-xs leading-4 text-muted-foreground",
                fade
              )}
            >
              {latest
                ? describeLatest(latest, viewerId, now)
                : activity.isError
                  ? "Não foi possível carregar"
                  : "Sem registros ainda"}
            </span>
          )}
        </span>

        <IconChevronRight
          aria-hidden
          className="size-4 shrink-0 text-muted-foreground transition-transform duration-[160ms] ease-out-strong motion-safe:pointer-fine:group-hover/history:translate-x-0.5"
        />
      </button>
    </div>
  )
}
