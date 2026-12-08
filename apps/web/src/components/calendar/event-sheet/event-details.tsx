import {
  IconAlignLeft,
  IconClock,
  IconLink,
  IconRepeat,
} from "@tabler/icons-react"

import { cn } from "@workspace/ui/lib/utils"

import { DeleteAction } from "@/components/calendar/event-sheet/delete-action"
import {
  FrameClose,
  FrameTitle,
} from "@/components/calendar/event-sheet/frame-controls"
import { HeaderWash } from "@/components/calendar/event-sheet/event-sheet-frame"
import { describeWhen } from "@/components/calendar/event-sheet/format"
import { HistoryRow } from "@/components/calendar/event-sheet/history-row"
import { JoinButton } from "@/components/calendar/event-sheet/join-button"
import { FormRow } from "@/components/calendar/event-sheet/form-row"
import { calendarColorStyle } from "@/lib/calendar/colors"
import type { DeleteUndo } from "@/components/calendar/event-sheet/use-delete-flow"
import {
  describeLink,
  isHttpUrl,
  primaryMeetingLink,
} from "@/lib/calendar/links"
import { describeRule } from "@/lib/calendar/recurrence-copy"
import type { VisibleEvent } from "@/lib/calendar/types"

/**
 * The same sheet for an event the person cannot edit: what, when, where it
 * lives, and the way into the call. Nothing here is a field.
 */
export function EventDetails({
  event,
  onClose,
  onRestore,
}: {
  event: VisibleEvent
  onClose: () => void
  onRestore: (undo: DeleteUndo) => void
}) {
  const style = calendarColorStyle(event.calendar.color)
  const when = describeWhen(event)
  const meeting = primaryMeetingLink(event.links)

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="relative shrink-0">
        <HeaderWash color={event.calendar.color} />
        <div className="relative flex flex-col gap-2 px-4 pt-3 pb-4 sm:px-6 sm:pt-4">
          <div className="flex min-h-9 items-center justify-between gap-2">
            <FrameTitle className="text-muted-foreground">Evento</FrameTitle>
            <FrameClose className="-mr-2 sm:-mr-3" />
          </div>
          <h2 className="font-display text-[22px] leading-tight font-medium tracking-tight [overflow-wrap:anywhere] sm:text-2xl">
            {event.title}
          </h2>
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <span
              aria-hidden
              className={cn("size-2.5 shrink-0 rounded-full", style.dot)}
            />
            <span className="truncate">{event.calendar.name}</span>
          </p>
          {meeting ? <JoinButton href={meeting} primary /> : null}
        </div>
      </header>

      <div
        data-event-scroll
        className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6"
      >
        <div className="flex flex-col gap-2">
          <FormRow icon={<IconClock aria-hidden className="size-5" />}>
            <p className="text-sm">{when.primary}</p>
            {when.secondary ? (
              <p className="text-sm text-muted-foreground tabular-nums">
                {when.secondary}
              </p>
            ) : null}
          </FormRow>

          {event.series ? (
            <FormRow icon={<IconRepeat aria-hidden className="size-5" />}>
              <p className="text-sm">
                {describeRule(event.series.rule, event.start)}
              </p>
            </FormRow>
          ) : null}
        </div>

        {event.description ? (
          <FormRow icon={<IconAlignLeft aria-hidden className="size-5" />}>
            <p className="text-sm [overflow-wrap:anywhere] whitespace-pre-wrap">
              {event.description}
            </p>
          </FormRow>
        ) : null}

        {event.links.length > 0 ? (
          <FormRow icon={<IconLink aria-hidden className="size-5" />}>
            <ul className="flex flex-col gap-1.5" aria-label="Links do evento">
              {event.links.map((url) => {
                const link = describeLink(url)
                return (
                  <li key={url}>
                    {isHttpUrl(url) ? (
                      <a
                        href={url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex min-h-11 flex-col justify-center rounded-lg border bg-card px-3 py-1.5 text-sm transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
                      >
                        <span className="truncate font-medium">
                          {link.label}
                        </span>
                        {link.kind !== "link" ? (
                          <span className="truncate text-xs text-muted-foreground">
                            {link.host}
                          </span>
                        ) : null}
                      </a>
                    ) : (
                      <span className="flex min-h-11 flex-col justify-center rounded-lg border bg-card px-3 py-1.5 text-sm">
                        <span className="truncate font-medium">
                          {link.label}
                        </span>
                        {link.kind !== "link" ? (
                          <span className="truncate text-xs text-muted-foreground">
                            {link.host}
                          </span>
                        ) : null}
                      </span>
                    )}
                  </li>
                )
              })}
            </ul>
          </FormRow>
        ) : null}

        {/* Bleeds to the sheet's edges and bottom; with no footer below it,
            the phone's home indicator is its own to clear. */}
        <HistoryRow
          event={event}
          className={cn(
            "-mb-4",
            !event.canDelete && "pb-[env(safe-area-inset-bottom,0px)]"
          )}
        />
      </div>

      {event.canDelete ? (
        <footer className="flex shrink-0 items-center border-t bg-card px-4 pt-3 pb-[calc(env(safe-area-inset-bottom,0px)+0.75rem)] sm:px-6 sm:pb-3">
          <DeleteAction event={event} onDone={onClose} onRestore={onRestore} />
        </footer>
      ) : null}
    </div>
  )
}
