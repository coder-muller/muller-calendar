import { AnimatePresence, m, useReducedMotion } from "motion/react"

import { cn } from "@workspace/ui/lib/utils"

import {
  ActivityEntryView,
  type EntryPosition,
} from "@/components/calendar/event-sheet/activity-entry"
import {
  minuteToDate,
  useMinute,
} from "@/components/calendar/views/time-grid/use-clock"
import { useSessionUser } from "@/lib/auth/use-session-user"
import type { ActivityEntry } from "@/lib/calendar/activity"
import { groupByDay } from "@/lib/calendar/activity-copy"
import { EASE_OUT_STRONG } from "@/lib/motion"

/**
 * What a line that arrives while the card is open does (a change by someone
 * else, over realtime): it opens its height and fades in over 220ms, and the
 * lines below are carried down with it, since the height is in the flow. Not
 * on the lines that are there when the card opens: the card carries them.
 * Overflow is clipped only while it opens, and never on the day heading's
 * section, so the avatar rings and the sticky headings are never cut. Reduced motion: opacity only.
 */
function arrival(reduce: boolean) {
  const transition = { duration: reduce ? 0.15 : 0.22, ease: EASE_OUT_STRONG }
  return reduce
    ? {
        initial: { opacity: 0 },
        animate: { opacity: 1 },
        transition,
      }
    : {
        initial: { height: 0, opacity: 0, overflow: "hidden" },
        animate: {
          height: "auto",
          opacity: 1,
          transitionEnd: { overflow: "visible" },
        },
        transition,
      }
}

function positionOf(
  entry: ActivityEntry,
  entries: readonly ActivityEntry[]
): EntryPosition {
  const first = entry === entries[0]
  const last = entry === entries.at(-1)
  if (first && last) return "only"
  if (first) return "first"
  return last ? "last" : "middle"
}

/**
 * The history, newest first, split by day. A day heading sticks to the top of
 * the scroll area while its day goes by. The rail runs through all of it.
 * A history that is only its creation (every event from before histories
 * existed) says so, instead of leaving a lone line looking unfinished.
 */
export function ActivityTimeline({
  entries,
}: {
  entries: readonly ActivityEntry[]
}) {
  const viewerId = useSessionUser()?.id ?? null
  const now = minuteToDate(useMinute())
  const reduce = useReducedMotion() ?? false
  const motion = arrival(reduce)
  const groups = groupByDay(entries, now)
  const onlyCreation = entries.length === 1 && entries[0]?.action === "created"

  return (
    <div className="pb-2">
      <AnimatePresence initial={false}>
        {groups.map((group, index) => (
          <section key={group.key}>
            <h3 className="sticky top-0 z-20 grid grid-cols-[1.5rem_minmax(0,1fr)] gap-x-3 bg-card px-4 sm:px-6">
              {/* The rail goes on through the heading, from the group above. */}
              <span
                aria-hidden
                className={cn("mx-auto w-px", index > 0 && "bg-border")}
              />
              <span className="py-2 text-xs font-medium text-muted-foreground">
                {group.label}
              </span>
            </h3>
            {/* The day arrives on its list, never on the section holding the
                sticky heading: clipping that would break the stick. */}
            <m.div {...motion}>
              <ol>
                <AnimatePresence initial={false}>
                  {group.entries.map((entry) => (
                    <m.li key={entry.id} {...motion}>
                      <ActivityEntryView
                        entry={entry}
                        position={positionOf(entry, entries)}
                        viewerId={viewerId}
                        now={now}
                      />
                    </m.li>
                  ))}
                </AnimatePresence>
              </ol>
            </m.div>
          </section>
        ))}
      </AnimatePresence>

      {entries.length === 0 || onlyCreation ? (
        <div className="grid grid-cols-[1.5rem_minmax(0,1fr)] gap-x-3 px-4 pt-5 sm:px-6">
          <span aria-hidden />
          <p className="text-xs text-pretty text-muted-foreground">
            {onlyCreation
              ? "Nada mudou desde que o evento foi criado. As próximas alterações aparecem aqui."
              : "Ainda não há registros para este evento."}
          </p>
        </div>
      ) : null}
    </div>
  )
}
