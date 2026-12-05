import { auditLog } from "../db/schema"
import type { StoredChange } from "../calendar/activity"
import { serializeEventTimes } from "../calendar/time"
import type { SessionEnv } from "../http/session"
import type { Executor } from "../spaces/db"
import type { AuditAction, AuditChange, AuditDetails, AuditRef } from "./shared"

type AuditCalendar = {
  id: string
  visibility: string
  ownerId: string | null
}

export type AuditInput = {
  organizationId: string
  /** Null for system actions with no person behind them. */
  actor: { id: string; name: string } | null
  action: AuditAction
  target?: { id: string; label: string } | null
  /** The calendars the action touched; they decide who may read the entry. */
  calendars?: AuditCalendar[]
  details?: AuditDetails
}

/** The signed-in person behind a request. */
export function actorOf(c: { var: SessionEnv["Variables"] }) {
  return { id: c.var.user.id, name: c.var.user.name }
}

/**
 * Appends one entry. Run it in the transaction of the change it describes so
 * an entry exists exactly when its change does.
 */
export async function recordAudit(executor: Executor, input: AuditInput) {
  const calendarIds = new Set<string>()
  const privateOwnerIds = new Set<string>()
  for (const calendar of input.calendars ?? []) {
    if (calendar.visibility === "private") {
      // A private calendar without an owner has nobody who could read it.
      if (calendar.ownerId) privateOwnerIds.add(calendar.ownerId)
    } else {
      calendarIds.add(calendar.id)
    }
  }

  await executor.insert(auditLog).values({
    id: crypto.randomUUID(),
    organizationId: input.organizationId,
    actorId: input.actor?.id ?? null,
    actorName: input.actor?.name ?? null,
    action: input.action,
    targetId: input.target?.id ?? null,
    targetLabel: input.target?.label ?? null,
    calendarIds: [...calendarIds],
    privateOwnerIds: [...privateOwnerIds],
    details: input.details ?? {},
    // Set here, not by `now()`: Postgres keeps microseconds, a JS Date only
    // milliseconds, so a cursor built from a row would skip its neighbours.
    createdAt: new Date(),
  })
}

function auditTimes(times: {
  allDay: boolean
  startsAt: string
  endsAt: string
}) {
  return {
    allDay: times.allDay,
    ...serializeEventTimes({
      allDay: times.allDay,
      startsAt: new Date(times.startsAt),
      endsAt: new Date(times.endsAt),
    }),
  }
}

/**
 * An event's stored diff (`diffEvent`) as audit changes. The description's
 * text never leaves the activity history; a calendar missing from `refs`
 * keeps its id with an empty name.
 */
export function auditEventChanges(
  changes: readonly StoredChange[],
  refs: ReadonlyMap<string, AuditRef>
): AuditChange[] {
  const ref = (id: string): AuditRef => refs.get(id) ?? { id, name: "" }
  return changes.map((change): AuditChange => {
    switch (change.field) {
      case "title":
        return change
      case "description":
        return { field: "description" }
      case "calendar":
        return {
          field: "calendar",
          from: ref(change.from),
          to: ref(change.to),
        }
      case "time":
        return {
          field: "time",
          from: auditTimes(change.from),
          to: auditTimes(change.to),
        }
      case "recurrence":
        return change
      default:
        return {
          field: "links",
          added: change.to.filter((link) => !change.from.includes(link)),
          removed: change.from.filter((link) => !change.to.includes(link)),
        }
    }
  })
}

/** The name and logo changes of a space update; `next` holds only the sent fields. */
export function spaceUpdateChanges(
  current: { name: string; logo: string | null },
  next: { name?: string | null; logo?: string | null }
): AuditChange[] {
  const changes: AuditChange[] = []
  if (next.name != null && next.name !== current.name) {
    changes.push({ field: "name", from: current.name, to: next.name })
  }
  const logo = next.logo === undefined ? undefined : next.logo || null
  if (logo !== undefined && logo !== (current.logo || null)) {
    changes.push({ field: "logo", from: current.logo || null, to: logo })
  }
  return changes
}
