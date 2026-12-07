import type { KeyboardEvent } from "react"

import type { ProtoData } from "./data"
import { describeLink, primaryMeetingLink } from "@/lib/calendar/links"
import { formatTime } from "@/lib/calendar/dates"
import type { Calendar, VisibleEvent } from "@/lib/calendar/types"
import { toast } from "@/lib/toast"

/** Props every variant's menu receives. */
export type MenuProps = {
  event: VisibleEvent
  data: ProtoData
  close: () => void
}

/**
 * What the menu may offer for one event, and what each action would do. The
 * three variants differ only in how they lay this out.
 */
export type MenuModel = {
  event: VisibleEvent
  title: string
  when: string
  recurring: boolean
  meeting: { url: string; label: string } | null
  canEdit: boolean
  canDelete: boolean
  canDuplicate: boolean
  /** Writable calendars, for "Mover para"; empty when the event can't move. */
  targets: Calendar[]
  open: () => void
  edit: () => void
  join: () => void
  copyLink: () => void
  duplicate: () => void
  move: (calendarId: string) => void
  history: () => void
  remove: () => void
  /** The menu's own keys: E, D, H, Delete and Enter on the popup itself. */
  onKeyDownCapture: (event: KeyboardEvent<HTMLElement>) => void
}

const WEEKDAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"]
const MONTHS = [
  "jan",
  "fev",
  "mar",
  "abr",
  "mai",
  "jun",
  "jul",
  "ago",
  "set",
  "out",
  "nov",
  "dez",
]

const SCOPE_NOTE = "Depois, perguntaria o alcance: este, os próximos ou todos."

/** "Qua, 9 dez · 14:00–15:00" */
function describeTime(event: VisibleEvent) {
  const day = `${WEEKDAYS[event.start.getDay()]}, ${event.start.getDate()} ${MONTHS[event.start.getMonth()]}`
  return event.allDay
    ? `${day} · Dia inteiro`
    : `${day} · ${formatTime(event.start)}–${formatTime(event.end)}`
}

/** A toast must never overflow on an unbroken title. */
function clip(text: string, max = 44) {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}

export function createMenuModel(
  event: VisibleEvent,
  data: ProtoData,
  close: () => void
): MenuModel {
  const title = event.title.trim() || "Sem título"
  const recurring = event.series !== null
  const url = primaryMeetingLink(event.links)
  const meeting = url ? { url, label: describeLink(url).label } : null
  const canEdit = event.canEdit
  const targets = canEdit
    ? data.calendars.filter(
        (calendar) =>
          calendar.kind === "standard" &&
          calendar.canEdit &&
          calendar.access === "write"
      )
    : []
  const say = (message: string, scope = false) =>
    toast(message, { description: scope ? SCOPE_NOTE : clip(title) })

  const model: MenuModel = {
    event,
    title,
    when: describeTime(event),
    recurring,
    meeting,
    canEdit,
    canDelete: event.canDelete,
    canDuplicate: data.canCreate,
    targets,
    open: () => say("Abriria o cartão do evento"),
    edit: () =>
      canEdit
        ? say("Abriria a edição do evento", recurring)
        : say("Abriria os detalhes do evento"),
    join: () => say(`Abriria o ${meeting?.label} em outra aba`),
    copyLink: () => say("Copiaria o link da reunião"),
    duplicate: () => say("Duplicaria o evento"),
    move: (calendarId) => {
      const target = data.calendars.find((c) => c.id === calendarId)
      toast(`Moveria para ${clip(target?.name ?? "outro calendário", 36)}`, {
        description: recurring ? SCOPE_NOTE : clip(title),
      })
    },
    history: () => say("Abriria o histórico do evento"),
    remove: () => say("Pediria confirmação para excluir o evento", recurring),
    onKeyDownCapture: (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || e.repeat) return
      // The submenu is a portal: its keys (typing a calendar name) stay its own.
      if (!(e.target instanceof Node) || !e.currentTarget.contains(e.target)) {
        return
      }
      const key = e.key.toLowerCase()
      let run: (() => void) | null = null
      if (key === "e") run = model.edit
      else if (key === "d" && model.canDuplicate) run = model.duplicate
      else if (key === "h") run = model.history
      else if ((key === "delete" || key === "backspace") && model.canDelete) {
        run = model.remove
      } else if (key === "enter" && e.target === e.currentTarget) {
        run = model.open
      }
      if (!run) return
      e.preventDefault()
      e.stopPropagation()
      run()
      close()
    },
  }
  return model
}
