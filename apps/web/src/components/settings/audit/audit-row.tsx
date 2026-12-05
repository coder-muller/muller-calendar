import { useId, useState } from "react"
import { IconChevronDown, IconUser } from "@tabler/icons-react"
import { AnimatePresence, m, useReducedMotion } from "motion/react"
import { isCalendarColor } from "api/calendar-shared"
import type { WireAuditEntry } from "api/audit-shared"

import { Avatar, AvatarFallback } from "@workspace/ui/components/avatar"
import { cn } from "@workspace/ui/lib/utils"

import { EntryDetails } from "@/components/settings/audit/audit-details"
import { RiskMark } from "@/components/settings/audit/risk-mark"
import { MemberAvatar } from "@/components/spaces/member-avatar"
import { describeAudit, describeMeta, sentenceText } from "@/lib/audit/copy"
import { calendarColorStyle } from "@/lib/calendar/colors"
import { formatTime } from "@/lib/calendar/dates"
import { EASE_OUT_STRONG } from "@/lib/motion"

/** One timing for the row's whole gesture: the height, the words, the chevron. */
const OPEN_SECONDS = 0.2
/** Closing is the user's decision already made: it leaves faster than it came. */
const CLOSE_SECONDS = 0.14
/** A row that arrives live takes a touch longer: it makes room for itself. */
const ARRIVE_SECONDS = 0.22

/** The calendar's own dot; a colour this build does not know gets a grey one. */
function calendarDot(color: string | undefined): string {
  return color !== undefined && isCalendarColor(color)
    ? calendarColorStyle(color).dot
    : "bg-muted-foreground/40"
}

function Separator() {
  return (
    <span aria-hidden className="shrink-0">
      ·
    </span>
  )
}

function ActorFace({ actor }: { actor: WireAuditEntry["actor"] }) {
  if (actor) {
    return <MemberAvatar name={actor.name} image={actor.image} size="sm" />
  }
  return (
    <Avatar size="sm">
      <AvatarFallback aria-hidden>
        <IconUser className="size-3.5" />
      </AvatarFallback>
    </Avatar>
  )
}

/**
 * One line of the log, and the way into its details. The row is a button
 * (aria-expanded) at least 56px tall: who did what on the first line, the
 * code and the rest of the context on the second, the risk (only when it
 * deserves a look) and the time on the trailing side. Several rows can be
 * open at once. Only a row that arrives live, above what is on screen,
 * animates in (height and opacity); everything else is simply there.
 */
export function AuditRow({
  entry,
  viewerId,
  now,
  open,
  fresh,
  onToggle,
}: {
  entry: WireAuditEntry
  viewerId: string | null
  now: Date
  open: boolean
  /** Arrived after the list was already on screen. */
  fresh: boolean
  onToggle: () => void
}) {
  const panelId = useId()
  const reduce = useReducedMotion() ?? false
  // The arriving row clips while its height grows; once it has settled the
  // clip goes, or it would cut the focus ring.
  const [settled, setSettled] = useState(!fresh)

  const sentence = describeAudit(entry, viewerId)
  const meta = describeMeta(entry)
  const at = new Date(entry.at)

  return (
    <m.li
      initial={
        fresh ? (reduce ? { opacity: 0 } : { height: 0, opacity: 0 }) : false
      }
      animate={reduce ? { opacity: 1 } : { height: "auto", opacity: 1 }}
      transition={{
        duration: reduce ? 0.12 : ARRIVE_SECONDS,
        ease: EASE_OUT_STRONG,
      }}
      onAnimationComplete={() => setSettled(true)}
      style={settled ? undefined : { overflow: "hidden" }}
      className="border-b last:border-b-0"
    >
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={onToggle}
        className="group/row flex min-h-14 w-full touch-manipulation items-center gap-3 px-3 py-2 text-left outline-none select-none hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-inset active:bg-muted/70"
      >
        <span className="flex shrink-0">
          <ActorFace actor={entry.actor} />
        </span>

        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span
            className="truncate text-sm leading-5"
            title={sentenceText(sentence)}
          >
            <span className="font-medium">{sentence.actor}</span>{" "}
            {sentence.verb}
            {sentence.target ? (
              <>
                {" "}
                <span className="font-medium">{sentence.target}</span>
              </>
            ) : null}
          </span>
          <span className="flex min-w-0 items-center gap-1.5 overflow-hidden text-xs leading-4 whitespace-nowrap text-muted-foreground">
            {/* The code is what the row is about, so it never truncates; only an unknown, longer one is capped (every known code fits in 24ch). */}
            <span
              className="max-w-[24ch] shrink-0 truncate font-mono"
              title={entry.action}
            >
              {entry.action}
            </span>
            {meta.calendar ? (
              <>
                <Separator />
                {/* The calendar comes next in line for room: it shrinks last. */}
                <span className="flex min-w-0 items-center gap-1.5">
                  <span
                    aria-hidden
                    className={cn(
                      "size-2 shrink-0 translate-y-px rounded-full",
                      calendarDot(meta.calendar.color)
                    )}
                  />
                  <span className="truncate" title={meta.calendar.name}>
                    {meta.calendar.name}
                  </span>
                </span>
              </>
            ) : null}
            {meta.scope ? (
              // On a phone the calendar has the line; the scope is in the details.
              <span
                className={cn(
                  "flex min-w-0 shrink-[3] items-center gap-1.5",
                  meta.calendar && "max-sm:hidden"
                )}
              >
                <Separator />
                <span className="truncate">{meta.scope}</span>
              </span>
            ) : null}
            {meta.count ? (
              // The count is in the details; a phone's line is for the calendar.
              <span className="flex shrink-0 items-center gap-1.5 max-sm:hidden">
                <Separator />
                <span className="tabular-nums">{meta.count}</span>
              </span>
            ) : null}
          </span>
        </span>

        <span className="flex shrink-0 items-center gap-2">
          <span className="flex items-center gap-3 max-sm:flex-col-reverse max-sm:items-end max-sm:gap-0.5">
            {entry.risk === "low" ? null : <RiskMark risk={entry.risk} />}
            <time
              dateTime={entry.at}
              className="font-mono text-xs leading-4 text-muted-foreground tabular-nums"
            >
              {formatTime(at)}
            </time>
          </span>
          <IconChevronDown
            aria-hidden
            className="size-4 text-muted-foreground transition-transform duration-200 ease-out-strong group-aria-expanded/row:rotate-180 motion-reduce:transition-none"
          />
        </span>
      </button>

      <AnimatePresence initial={false}>
        {open ? (
          <m.div
            key="details"
            id={panelId}
            initial={reduce ? { opacity: 0 } : { height: 0, opacity: 0 }}
            animate={reduce ? { opacity: 1 } : { height: "auto", opacity: 1 }}
            exit={
              reduce
                ? { opacity: 0, transition: { duration: 0.08 } }
                : {
                    height: 0,
                    opacity: 0,
                    transition: {
                      duration: CLOSE_SECONDS,
                      ease: EASE_OUT_STRONG,
                    },
                  }
            }
            transition={{
              duration: reduce ? 0.1 : OPEN_SECONDS,
              ease: EASE_OUT_STRONG,
            }}
            className="overflow-hidden"
          >
            <EntryDetails entry={entry} now={now} />
          </m.div>
        ) : null}
      </AnimatePresence>
    </m.li>
  )
}
