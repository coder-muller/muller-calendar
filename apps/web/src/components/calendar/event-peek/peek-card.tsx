import {
  IconArrowLeft,
  IconCheck,
  IconChevronRight,
  IconCopy,
  IconCopyPlus,
  IconExternalLink,
  IconEye,
  IconFolderSymlink,
  IconHistory,
  IconLock,
  IconPencil,
  IconRepeat,
  IconTrash,
  IconVideo,
} from "@tabler/icons-react"
import {
  AnimatePresence,
  m,
  useIsPresent,
  useReducedMotion,
} from "motion/react"
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react"

import { Separator } from "@workspace/ui/components/separator"
import { cn } from "@workspace/ui/lib/utils"

import {
  canDuplicateIn,
  moveTargets,
  useEventActions,
} from "@/components/calendar/event-actions/use-event-actions"
import { writableCalendars } from "@/components/calendar/event-sheet/calendar-memory"
import { useEventSheetActions } from "@/components/calendar/event-sheet/event-sheet-provider"
import { describeWhen } from "@/components/calendar/event-sheet/format"
import { SWIPE_IGNORE } from "@/components/calendar/event-sheet/swipe-ignore"
import { Kbd } from "@/components/calendar/event-peek/key-cap"
import { PeekDescription } from "@/components/calendar/event-peek/peek-description"
import { calendarColorStyle } from "@/lib/calendar/colors"
import { describeEventStatus } from "@/lib/calendar/event-status"
import {
  describeLink,
  isHttpUrl,
  primaryMeetingLink,
} from "@/lib/calendar/links"
import { useCalendars } from "@/lib/calendar/queries"
import { describeRule } from "@/lib/calendar/recurrence-copy"
import type { VisibleEvent } from "@/lib/calendar/types"
import { toast } from "@/lib/toast"

/** Marks the rows the arrow keys walk through. */
export const ACTION_ATTR = "data-peek-action"

/** At most this many links besides the call get a row of their own. */
const MAX_OTHER_LINKS = 2

const COPIED_MS = 1600
const STATUS_REFRESH_MS = 15_000

// The view swap is the card's own motion: same curve as the popup, a short
// slide so forward and back read as directions, shorter on the way out.
const EASE = [0.23, 1, 0.32, 1] as const
const SLIDE_PX = 8
const ENTER_S = 0.15
const EXIT_S = 0.1

type View = "rows" | "move"

/**
 * What the frame needs from the card: its keys. Set by the card, read by the
 * frame's key handler and by Esc, which goes back before it closes.
 */
export type PeekApi = {
  /** The calendar list is showing: the letter keys are not actions there. */
  isMoving: () => boolean
  /** Leaves the calendar list; false when there was nothing to leave. */
  back: () => boolean
  /** Null when no calendar can take a copy. */
  duplicate: (() => void) | null
  history: () => void
}

type Command = {
  id: string
  label: string
  icon: ReactNode
  keys?: string
  shortcut?: string
  danger?: boolean
  /** Opens a deeper view: a chevron instead of a key. */
  drill?: boolean
  run: () => void
}

function rowClass(phone: boolean, danger?: boolean) {
  return cn(
    "flex w-full min-w-0 items-center gap-2.5 rounded-md px-2.5 text-left text-sm transition-[background-color,color] duration-100 outline-none select-none hover:bg-muted focus-visible:bg-muted active:bg-muted [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-muted-foreground",
    phone ? "h-12 text-base" : "h-9",
    danger &&
      "text-destructive hover:bg-destructive/10 focus-visible:bg-destructive/10 active:bg-destructive/10 [&_svg]:text-destructive/80"
  )
}

/**
 * One view of the swap. While it leaves it is out of the layout (popLayout)
 * and inert, so the arrows and Tab never land on a row that is fading away.
 */
function Pane({
  direction,
  reduce,
  children,
}: {
  direction: number
  reduce: boolean
  children: ReactNode
}) {
  const present = useIsPresent()
  const shift = reduce ? 0 : SLIDE_PX
  return (
    <m.div
      custom={direction}
      variants={{
        enter: (dir: number) => ({ opacity: 0, x: dir * shift }),
        center: {
          opacity: 1,
          x: 0,
          transition: { duration: ENTER_S, ease: EASE },
        },
        exit: (dir: number) => ({
          opacity: 0,
          x: -dir * shift,
          transition: { duration: EXIT_S, ease: EASE },
        }),
      }}
      initial="enter"
      animate="center"
      exit="exit"
      inert={!present}
    >
      {children}
    </m.div>
  )
}

function openLink(url: string) {
  window.open(url, "_blank", "noopener,noreferrer")
}

/** "Começa em 15 min" and friends, refreshed every 15 s while the card is open. */
function useEventStatus(event: VisibleEvent, active: boolean) {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    if (!active) return undefined
    const timer = setInterval(() => setNow(new Date()), STATUS_REFRESH_MS)
    return () => clearInterval(timer)
  }, [active])
  return describeEventStatus(event, now)
}

/**
 * The card of an event: a compact summary, then every action as a row with
 * its key, like an action list. The keys themselves live on the frame.
 */
export function PeekCard({
  event,
  phone,
  active,
  titleId,
  apiRef,
  onEdit,
  onDelete,
  onClose,
}: {
  event: VisibleEvent
  phone: boolean
  /** The card is on screen: keeps the relative status ticking. */
  active: boolean
  titleId: string
  apiRef: RefObject<PeekApi | null>
  onEdit: () => void
  onDelete: () => void
  /** Closes the card without handing focus on. */
  onClose: () => void
}) {
  const color = calendarColorStyle(event.calendar.color)
  const status = useEventStatus(event, active)
  // The icon answers for a moment; a second copy restarts the moment.
  const [copy, setCopy] = useState({ copied: false, count: 0 })
  const copied = copy.copied
  useEffect(() => {
    if (!copy.copied) return undefined
    const timer = setTimeout(
      () => setCopy((current) => ({ ...current, copied: false })),
      COPIED_MS
    )
    return () => clearTimeout(timer)
  }, [copy])

  const { duplicate, moveTo } = useEventActions()
  const { openHistory } = useEventSheetActions()
  const calendars = useCalendars()
  const writable = useMemo(
    () => writableCalendars(calendars.data ?? []),
    [calendars.data]
  )
  const canDuplicate = canDuplicateIn(event, writable)
  const canMove = moveTargets(event, writable).length > 0

  // The calendar list is a view of the same card; direction is +1 going in.
  const reduce = useReducedMotion() ?? false
  const [nav, setNav] = useState<{ view: View; direction: number }>({
    view: "rows",
    direction: 1,
  })
  const { view, direction } = nav
  const bodyRef = useRef<HTMLDivElement>(null)
  const shownView = useRef<View>("rows")

  const goMove = () => setNav({ view: "move", direction: 1 })
  const goBack = () => setNav({ view: "rows", direction: -1 })

  // Focus follows the swap: the current calendar going in, the row that
  // opened the list coming back. Not on the first render (the card's own
  // autofocus handles it).
  useEffect(() => {
    if (shownView.current === view) return
    shownView.current = view
    const target = bodyRef.current?.querySelector<HTMLElement>(
      view === "move" ? "[data-move-start]" : "[data-move-trigger]"
    )
    target?.focus()
  }, [view])

  const moving = view === "move"
  // Every action runs once: during the exit the rows and keys are still
  // live, and a second D (or a double tap) must not make a second copy.
  const duplicateNow = canDuplicate
    ? () => {
        if (!active) return
        onClose()
        void duplicate(event)
      }
    : null
  const historyNow = () => {
    if (active) openHistory(event)
  }
  // Read by the frame's key handler: fresh each render, dropped on unmount.
  useEffect(() => {
    apiRef.current = {
      isMoving: () => moving,
      back: () => {
        if (!moving) return false
        goBack()
        return true
      },
      duplicate: duplicateNow,
      history: historyNow,
    }
    return () => {
      apiRef.current = null
    }
  })

  function pickCalendar(calendarId: string) {
    if (!active) return
    if (calendarId === event.calendarId) {
      goBack()
      return
    }
    onClose()
    void moveTo(event, calendarId)
  }

  const title = event.title.trim()
  const when = describeWhen(event)
  const rule = event.series
    ? describeRule(event.series.rule, event.start)
    : null
  const isPrivate = event.calendar.visibility === "private"
  const meetingUrl = primaryMeetingLink(event.links)
  const meeting = meetingUrl
    ? { url: meetingUrl, label: describeLink(meetingUrl).label }
    : null
  const otherLinks = event.links
    .filter((url) => url !== meetingUrl && isHttpUrl(url))
    .slice(0, MAX_OTHER_LINKS)
    .map((url) => ({ url, label: describeLink(url).label }))

  async function copyMeeting(url: string) {
    // "Link copiado" only once the browser said so.
    try {
      if (!navigator.clipboard) throw new Error("no clipboard")
      await navigator.clipboard.writeText(url)
    } catch {
      toast.error("Não foi possível copiar o link.")
      return
    }
    setCopy((current) => ({ copied: true, count: current.count + 1 }))
  }

  const commands: Command[] = []
  if (meeting) {
    commands.push({
      id: "join",
      label: `Entrar no ${meeting.label}`,
      icon: <IconVideo />,
      keys: "↵",
      shortcut: "Enter",
      run: () => openLink(meeting.url),
    })
    commands.push({
      id: "copy",
      label: copied ? "Link copiado" : "Copiar link da reunião",
      icon: copied ? <IconCheck /> : <IconCopy />,
      run: () => void copyMeeting(meeting.url),
    })
  }
  for (const link of otherLinks) {
    commands.push({
      id: link.url,
      label: `Abrir ${link.label}`,
      icon: <IconExternalLink />,
      run: () => openLink(link.url),
    })
  }
  commands.push({
    id: "edit",
    label: event.canEdit ? "Editar evento" : "Ver detalhes",
    icon: event.canEdit ? <IconPencil /> : <IconEye />,
    keys: "E",
    shortcut: "E",
    run: onEdit,
  })
  if (canDuplicate) {
    commands.push({
      id: "duplicate",
      label: "Duplicar",
      icon: <IconCopyPlus />,
      keys: "D",
      shortcut: "D",
      run: () => duplicateNow?.(),
    })
  }
  if (canMove) {
    commands.push({
      id: "move",
      label: "Mover para…",
      icon: <IconFolderSymlink />,
      drill: true,
      run: goMove,
    })
  }
  commands.push({
    id: "history",
    label: "Ver histórico",
    icon: <IconHistory />,
    keys: "H",
    shortcut: "H",
    run: historyNow,
  })
  if (event.canDelete) {
    commands.push({
      id: "delete",
      label: "Excluir evento",
      icon: <IconTrash />,
      keys: "⌫",
      shortcut: "Delete Backspace",
      danger: true,
      run: onDelete,
    })
  }

  return (
    <div className="flex flex-col">
      <div
        className={cn(
          "flex flex-col gap-1.5",
          phone ? "px-5 pt-2 pb-4" : "px-4 pt-3.5 pb-3"
        )}
      >
        <p className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
          <span
            aria-hidden
            className={cn("size-2 shrink-0 rounded-full", color.dot)}
          />
          <span className="truncate" dir="auto" title={event.calendar.name}>
            {event.calendar.name}
          </span>
          {isPrivate ? (
            <IconLock
              // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- an svg icon, not an <img>
              role="img"
              aria-label="Só eu"
              className="size-3 shrink-0"
            />
          ) : null}
          {rule ? (
            <IconRepeat
              // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- an svg icon, not an <img>
              role="img"
              aria-label="Repete"
              className="size-3 shrink-0"
            />
          ) : null}
        </p>
        <h2
          id={titleId}
          className={cn(
            "font-medium text-pretty [overflow-wrap:anywhere]",
            phone ? "text-xl leading-snug" : "text-[15px] leading-snug",
            !title && "text-muted-foreground"
          )}
        >
          <span className="line-clamp-3">{title || "Sem título"}</span>
        </h2>
        <p className="text-[13px] text-muted-foreground">
          <span className="first-letter:uppercase">{when.primary}</span>
          {when.secondary ? (
            <span className="font-mono tabular-nums"> · {when.secondary}</span>
          ) : null}
        </p>
        {rule ? (
          <p className="text-[13px] text-muted-foreground first-letter:uppercase">
            {rule}
          </p>
        ) : null}
        {status ? (
          <p className="text-[13px] font-medium tabular-nums">{status}</p>
        ) : null}
        {event.description ? (
          <PeekDescription text={event.description} phone={phone} />
        ) : null}
      </div>

      <Separator />

      {/* Only the actions swap; the summary above never moves. */}
      <div ref={bodyRef} className="relative overflow-hidden">
        <AnimatePresence initial={false} mode="popLayout" custom={direction}>
          {moving ? (
            <Pane key="move" direction={direction} reduce={reduce}>
              <div className="flex flex-col gap-px p-1.5 pb-0">
                <button
                  type="button"
                  {...{ [ACTION_ATTR]: "" }}
                  onClick={goBack}
                  className={rowClass(phone)}
                >
                  <IconArrowLeft />
                  <span className="min-w-0 flex-1 truncate">Voltar</span>
                </button>
              </div>
              <Separator className="mt-1.5" />
              <div
                // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- a list of rows, not a form's fieldset
                role="group"
                aria-label="Mover para"
                // Its own scroll: a drag here must not become the drawer's.
                {...(phone ? SWIPE_IGNORE : null)}
                className={cn(
                  "flex flex-col gap-px overflow-y-auto overscroll-contain p-1.5",
                  phone ? "max-h-[45dvh]" : "max-h-64"
                )}
              >
                {writable.map((calendar, index) => {
                  const current = calendar.id === event.calendarId
                  const hasCurrent = writable.some(
                    (other) => other.id === event.calendarId
                  )
                  return (
                    <button
                      key={calendar.id}
                      type="button"
                      // A press moves at once (not a choice to confirm): plain
                      // buttons, the current calendar marked as such.
                      aria-current={current ? "true" : undefined}
                      {...{ [ACTION_ATTR]: "" }}
                      data-move-start={
                        current || (!hasCurrent && index === 0) ? "" : undefined
                      }
                      onClick={() => pickCalendar(calendar.id)}
                      className={rowClass(phone)}
                    >
                      <span
                        aria-hidden
                        className={cn(
                          "size-2 shrink-0 rounded-full",
                          calendarColorStyle(calendar.color).dot
                        )}
                      />
                      <span
                        className="min-w-0 flex-1 truncate"
                        dir="auto"
                        title={calendar.name}
                      >
                        {calendar.name}
                      </span>
                      {calendar.visibility === "private" ? (
                        <IconLock
                          // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- an svg icon, not an <img>
                          role="img"
                          aria-label="Só eu"
                          className="size-3!"
                        />
                      ) : null}
                      {current ? (
                        <IconCheck aria-hidden className="text-foreground!" />
                      ) : null}
                    </button>
                  )
                })}
              </div>
            </Pane>
          ) : (
            <Pane key="rows" direction={direction} reduce={reduce}>
              <div className="flex flex-col gap-px p-1.5">
                {commands.map((command, index) => (
                  <button
                    key={command.id}
                    type="button"
                    {...{ [ACTION_ATTR]: "" }}
                    data-autofocus={index === 0 ? "" : undefined}
                    data-move-trigger={command.drill ? "" : undefined}
                    onClick={command.run}
                    aria-keyshortcuts={command.shortcut}
                    className={rowClass(phone, command.danger)}
                  >
                    {command.icon}
                    <span className="min-w-0 flex-1 truncate">
                      {command.label}
                    </span>
                    {command.keys && !phone ? <Kbd>{command.keys}</Kbd> : null}
                    {command.drill ? <IconChevronRight aria-hidden /> : null}
                  </button>
                ))}
              </div>
            </Pane>
          )}
        </AnimatePresence>
      </div>
    </div>
  )
}
