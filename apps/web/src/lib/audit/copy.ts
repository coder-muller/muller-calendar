import {
  isAuditAction,
  type AuditAction,
  type AuditChange,
  type AuditDetails,
  type AuditDomain,
  type AuditRef,
  type AuditRisk,
  type WireAuditEntry,
} from "api/audit-shared"
import { isCalendarColor } from "api/calendar-shared"
import { HOLIDAY_CATEGORY_INFO, isHolidayCategory } from "api/holidays"
import { PERMISSION_CATALOG } from "api/spaces-shared"

import {
  describeRepeat,
  describeTimeChange,
  dayLabel,
} from "@/lib/calendar/activity-copy"
import { calendarColorStyle } from "@/lib/calendar/colors"
import { formatTime, parseDateKey, toDateKey } from "@/lib/calendar/dates"
import { describeLink } from "@/lib/calendar/links"
import { formatCount } from "@/lib/format"

/**
 * pt-BR copy for the audit log, pure so it can be tested. A row reads as one
 * sentence ("Ana excluiu o evento Reunião semanal"), a second quiet line, and,
 * opened, the before → after of what changed. `now` is always passed in.
 */

export const RISK_LABELS: Record<AuditRisk, string> = {
  low: "Baixo",
  medium: "Médio",
  high: "Alto",
}

export const DOMAIN_LABELS: Record<AuditDomain, string> = {
  event: "Eventos",
  calendar: "Calendários",
  holidays: "Feriados",
  template: "Modelos",
  space: "Espaço",
  member: "Membros",
  invitation: "Convites",
  role: "Cargos (histórico)",
}

// ---------------------------------------------------------------------------
// The sentence
// ---------------------------------------------------------------------------

/** What the person did, without them. A new action in the API fails the type. */
const VERBS = {
  "event.create": "criou o evento",
  "event.update": "editou o evento",
  "event.delete": "excluiu o evento",
  "event.restore": "restaurou o evento",
  "event.import": "importou eventos para",
  "calendar.create": "criou o calendário",
  "calendar.update": "editou o calendário",
  "calendar.delete": "excluiu o calendário",
  "holidays.update": "alterou os feriados",
  "template.create": "criou o modelo",
  "template.update": "editou o modelo",
  "template.delete": "excluiu o modelo",
  "space.create": "criou o espaço",
  "space.update": "editou o espaço",
  "space.transfer": "transferiu a posse do espaço para",
  "member.join": "entrou no espaço",
  "member.leave": "saiu do espaço",
  "member.update": "mudou o cargo de",
  "member.access": "alterou o acesso de",
  "member.remove": "removeu",
  "invitation.create": "convidou",
  "invitation.resend": "reenviou o convite para",
  "invitation.cancel": "cancelou o convite de",
  "invitation.reject": "recusou o convite",
  "role.create": "criou o cargo",
  "role.update": "editou o cargo",
  "role.delete": "excluiu o cargo",
} as const satisfies Record<AuditAction, string>

/** Actions whose target is already the actor's own (so the sentence skips it). */
const OWN_TARGET: ReadonlySet<string> = new Set(["invitation.reject"])

/** "Você" for the signed-in user, the name for anyone else. */
function actorName(
  actor: WireAuditEntry["actor"],
  viewerId: string | null
): string {
  if (!actor) return "Alguém"
  if (actor.id !== null && actor.id === viewerId) return "Você"
  return actor.name.trim() === "" ? "Alguém" : actor.name
}

export type AuditSentence = {
  actor: string
  verb: string
  target: string | null
}

/**
 * The three parts of a row's sentence. An action this build does not know
 * still reads, with a neutral verb (its raw code is on the second line).
 */
export function describeAudit(
  entry: Pick<WireAuditEntry, "action" | "actor" | "target">,
  viewerId: string | null
): AuditSentence {
  return {
    actor: actorName(entry.actor, viewerId),
    verb: isAuditAction(entry.action)
      ? VERBS[entry.action]
      : "fez uma alteração",
    target:
      OWN_TARGET.has(entry.action) || !entry.target?.label.trim()
        ? null
        : entry.target.label,
  }
}

/** The sentence as plain text, for a tooltip. */
export function sentenceText({ actor, verb, target }: AuditSentence): string {
  return target ? `${actor} ${verb} ${target}` : `${actor} ${verb}`
}

// ---------------------------------------------------------------------------
// The quiet line
// ---------------------------------------------------------------------------

const SCOPES = {
  this: "Só esta ocorrência",
  following: "Esta e as próximas",
  all: "Toda a série",
} as const

/** "12.345", or null for a count that cannot be one (NaN, negative). */
function validCount(count: number): string | null {
  return Number.isFinite(count) && count >= 0 ? formatCount(count) : null
}

/** What the count is of: "12.345 eventos" for a deleted calendar, else the bare number. */
function countText(action: string, count: number | undefined): string | null {
  if (count === undefined) return null
  const text = validCount(count)
  if (text === null) return null
  return action === "calendar.delete"
    ? `${text} ${count === 1 ? "evento" : "eventos"}`
    : text
}

export type AuditMeta = {
  calendar: AuditRef | null
  scope: string | null
  count: string | null
}

/** What the second line adds to the code: calendar, scope of a series edit, count. */
export function describeMeta(
  entry: Pick<WireAuditEntry, "action" | "details">
): AuditMeta {
  const { calendar, scope, count } = entry.details
  return {
    calendar: calendar ?? null,
    // A scope this build does not know reads as none.
    scope: scope ? (SCOPES[scope] ?? null) : null,
    count: countText(entry.action, count),
  }
}

// ---------------------------------------------------------------------------
// Days and instants
// ---------------------------------------------------------------------------

export type AuditDay = {
  /** "YYYY-MM-DD" of the local day. */
  key: string
  /** "Hoje", "Ontem", else "qui., 3 de dez." (the year only when not this one). */
  label: string
  entries: WireAuditEntry[]
}

/** Newest-first entries split by local day, in the same order. */
export function groupAuditByDay(
  entries: readonly WireAuditEntry[],
  now: Date
): AuditDay[] {
  const days: AuditDay[] = []
  for (const entry of entries) {
    const at = new Date(entry.at)
    const key = toDateKey(at)
    const last = days.at(-1)
    if (last?.key === key) last.entries.push(entry)
    else days.push({ key, label: dayLabel(at, now), entries: [entry] })
  }
  return days
}

const fullDate = new Intl.DateTimeFormat("pt-BR", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
})

/** "sábado, 5 de dezembro de 2026, 14:32:08": the full date, to the second. */
export function formatStamp(at: Date): string {
  const seconds = String(at.getSeconds()).padStart(2, "0")
  return `${fullDate.format(at)}, ${formatTime(at)}:${seconds}`
}

// ---------------------------------------------------------------------------
// What changed
// ---------------------------------------------------------------------------

export type ChangeView =
  /** A value that became another: the old one is struck, the new one is ink. */
  | { kind: "swap"; label: string; from: string; to: string }
  /** Things added and removed from a set. */
  | { kind: "list"; label: string; added: string[]; removed: string[] }
  /** A change with no before and after to show. */
  | { kind: "note"; label: string; text: string }

const NONE = "Nenhum"

const PERMISSION_LABELS: ReadonlyMap<string, string> = new Map(
  PERMISSION_CATALOG.flatMap((entry) =>
    entry.actions.map(
      ({ action, label }) => [`${entry.resource}.${action}`, label] as const
    )
  )
)

const PALETTES: Record<string, string> = { soft: "Suaves", vivid: "Vivas" }

const PRESETS: Record<string, string> = {
  basic: "Básico",
  full: "Acesso total",
  custom: "Personalizado",
}

const ACCESS: Record<string, string> = {
  all: "Todos os calendários",
  restricted: "Só alguns calendários",
}

const LEVELS: Record<string, string> = {
  write: "Cria e edita",
  read: "Só vê",
  hidden: "Não vê",
}

function colorName(color: string): string {
  return isCalendarColor(color) ? calendarColorStyle(color).label : color
}

function holidaysState(state: AuditHolidayState): string {
  if (!state.enabled) return "Desativados"
  const names = state.categories.map((category) =>
    isHolidayCategory(category)
      ? HOLIDAY_CATEGORY_INFO[category].label
      : category
  )
  return names.length > 0 ? names.join(", ") : "Nenhuma categoria"
}

type AuditHolidayState = { enabled: boolean; categories: string[] }

function viewsOf(change: AuditChange, now: Date): ChangeView[] {
  switch (change.field) {
    case "title":
      return [swap("Título", change.from, change.to, "Sem título")]
    case "name":
      return [swap("Nome", change.from, change.to)]
    case "label":
      // The owner's position today; a role's name in older entries, so the
      // label names neither.
      return [swap("Nome exibido", change.from, change.to)]
    case "email":
      return [swap("E-mail", change.from, change.to)]
    case "role":
      return [swap("Cargo", change.from, change.to)]
    case "logo":
      return [
        {
          kind: "note",
          label: "Logo",
          text: !change.to
            ? "Removido"
            : change.from
              ? "Trocado"
              : "Adicionado",
        },
      ]
    case "palette":
      return [
        swap(
          "Cores",
          change.from && (PALETTES[change.from] ?? change.from),
          change.to && (PALETTES[change.to] ?? change.to)
        ),
      ]
    case "description":
      return [{ kind: "note", label: "Descrição", text: "Texto editado" }]
    case "calendar":
      return [
        swap(
          "Calendário",
          change.from?.name ?? "Outro calendário",
          change.to?.name ?? "Outro calendário"
        ),
      ]
    case "color":
      return [swap("Cor", colorName(change.from), colorName(change.to))]
    case "time": {
      const times = describeTimeChange(change.from, change.to, now)
      return [swap("Horário", times.from, times.to)]
    }
    case "recurrence":
      return [
        swap(
          "Repetição",
          describeRepeat(change.from, change.fromAnchor),
          describeRepeat(change.to, change.toAnchor)
        ),
      ]
    case "links":
      return [
        {
          kind: "list",
          label: "Links",
          added: change.added.map((url) => describeLink(url).label),
          removed: change.removed.map((url) => describeLink(url).label),
        },
      ]
    case "permissions":
      return [
        {
          kind: "list",
          label: "Permissões",
          added: change.added.map((key) => PERMISSION_LABELS.get(key) ?? key),
          removed: change.removed.map(
            (key) => PERMISSION_LABELS.get(key) ?? key
          ),
        },
      ]
    case "calendarAccess":
      return [
        ...(change.from === change.to
          ? []
          : [
              swap(
                "Acesso",
                ACCESS[change.from] ?? change.from,
                ACCESS[change.to] ?? change.to
              ),
            ]),
        ...change.calendars.map((item) =>
          swap(
            item.calendar.name,
            LEVELS[item.from] ?? item.from,
            LEVELS[item.to] ?? item.to
          )
        ),
      ]
    case "holidays":
      return [
        swap("Feriados", holidaysState(change.from), holidaysState(change.to)),
      ]
    default:
      // A field only a newer server knows: nothing to draw, nothing to break.
      return []
  }
}

function swap(
  label: string,
  from: string | null,
  to: string | null,
  none: string = NONE
): ChangeView {
  return { kind: "swap", label, from: from ?? none, to: to ?? none }
}

/** Every change of an entry as a line to draw, in the order the server sent. */
export function describeChanges(
  details: AuditDetails,
  now: Date
): ChangeView[] {
  return (details.changes ?? []).flatMap((change) => {
    try {
      return viewsOf(change, now)
    } catch {
      // A change shaped by a newer server must not take the page down.
      return []
    }
  })
}

// ---------------------------------------------------------------------------
// The facts under the changes
// ---------------------------------------------------------------------------

export type AuditFact = { label: string; value: string }

/** The occurrence a series edit targeted: "qua., 2 de dez. · 14:00". */
function describeOccurrence(
  occurrence: NonNullable<AuditDetails["occurrence"]>,
  now: Date
): string | null {
  const date = occurrence.allDay
    ? parseDateKey(occurrence.start)
    : new Date(occurrence.start)
  if (!date || Number.isNaN(date.getTime())) return null
  const day = dayLabel(date, now)
  return occurrence.allDay
    ? `${day} · Dia inteiro`
    : `${day} · ${formatTime(date)}`
}

/** What the entry says besides its changes (not the code, the time or the risk). */
export function describeFacts(
  entry: Pick<WireAuditEntry, "action" | "target" | "details">,
  now: Date
): AuditFact[] {
  const { details } = entry
  const facts: AuditFact[] = []

  // The second line truncates these on a phone: the full values live here.
  if (details.calendar?.name.trim()) {
    facts.push({ label: "Calendário", value: details.calendar.name })
  }
  if (details.scope && SCOPES[details.scope]) {
    facts.push({ label: "Alcance", value: SCOPES[details.scope] })
  }
  if (details.occurrence) {
    const value = describeOccurrence(details.occurrence, now)
    if (value) facts.push({ label: "Ocorrência", value })
  }
  if (entry.action === "invitation.reject" && entry.target) {
    facts.push({ label: "E-mail", value: entry.target.label })
  }
  if (details.email && details.email !== entry.target?.label) {
    facts.push({ label: "E-mail", value: details.email })
  }
  if (details.accessPreset) {
    facts.push({
      label: "Acesso",
      value: PRESETS[details.accessPreset] ?? details.accessPreset,
    })
  }
  if (details.role) facts.push({ label: "Cargo", value: details.role.label })
  if (details.note === "left") {
    facts.push({ label: "Depois", value: "Saiu do espaço" })
  } else if (details.note) {
    facts.push({ label: "Nota", value: details.note })
  }
  const count = countText(entry.action, details.count)
  if (count) {
    facts.push({
      label: entry.action === "calendar.delete" ? "Eventos" : "Quantidade",
      value: count,
    })
  }
  return facts
}

/**
 * Who and what, in full: the row's sentence truncates a 200-character title
 * and a phone has no tooltip, so the opened row spells both out.
 */
export function describeParties(
  entry: Pick<WireAuditEntry, "action" | "actor" | "target">
): AuditFact[] {
  const parties: AuditFact[] = [
    { label: "Pessoa", value: entry.actor?.name.trim() || "Não identificada" },
  ]
  if (!OWN_TARGET.has(entry.action) && entry.target?.label.trim()) {
    parties.push({ label: "Alvo", value: entry.target.label })
  }
  return parties
}
