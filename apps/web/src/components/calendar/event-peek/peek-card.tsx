import {
  IconCheck,
  IconCopy,
  IconExternalLink,
  IconEye,
  IconLock,
  IconPencil,
  IconRepeat,
  IconTrash,
  IconVideo,
} from "@tabler/icons-react"
import { useEffect, useState, type ReactNode } from "react"

import { Separator } from "@workspace/ui/components/separator"
import { cn } from "@workspace/ui/lib/utils"

import { describeWhen } from "@/components/calendar/event-sheet/format"
import { Kbd } from "@/components/calendar/event-peek/key-cap"
import { PeekDescription } from "@/components/calendar/event-peek/peek-description"
import { calendarColorStyle } from "@/lib/calendar/colors"
import { describeEventStatus } from "@/lib/calendar/event-status"
import {
  describeLink,
  isHttpUrl,
  primaryMeetingLink,
} from "@/lib/calendar/links"
import { describeRule } from "@/lib/calendar/recurrence-copy"
import type { VisibleEvent } from "@/lib/calendar/types"
import { toast } from "@/lib/toast"

/** Marks the rows the arrow keys walk through. */
export const ACTION_ATTR = "data-peek-action"

/** At most this many links besides the call get a row of their own. */
const MAX_OTHER_LINKS = 2

const COPIED_MS = 1600
const STATUS_REFRESH_MS = 15_000

type Command = {
  id: string
  label: string
  icon: ReactNode
  keys?: string
  shortcut?: string
  danger?: boolean
  run: () => void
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
  onEdit,
  onDelete,
}: {
  event: VisibleEvent
  phone: boolean
  /** The card is on screen: keeps the relative status ticking. */
  active: boolean
  titleId: string
  onEdit: () => void
  onDelete: () => void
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

      <div className="flex flex-col gap-px p-1.5">
        {commands.map((command, index) => (
          <button
            key={command.id}
            type="button"
            {...{ [ACTION_ATTR]: "" }}
            data-autofocus={index === 0 ? "" : undefined}
            onClick={command.run}
            aria-keyshortcuts={command.shortcut}
            className={cn(
              "flex w-full min-w-0 items-center gap-2.5 rounded-md px-2.5 text-left text-sm transition-[background-color,color] duration-100 outline-none select-none hover:bg-muted focus-visible:bg-muted [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-muted-foreground",
              phone ? "h-12 text-base" : "h-9",
              command.danger &&
                "text-destructive hover:bg-destructive/10 focus-visible:bg-destructive/10 [&_svg]:text-destructive/80"
            )}
          >
            {command.icon}
            <span className="min-w-0 flex-1 truncate">{command.label}</span>
            {command.keys && !phone ? <Kbd>{command.keys}</Kbd> : null}
          </button>
        ))}
      </div>
    </div>
  )
}
