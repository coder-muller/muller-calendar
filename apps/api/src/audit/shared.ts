import type { RecurrenceRule } from "../calendar/recurrence"

/**
 * Shared by the API and the web (`api/audit-shared`): the audit log's action
 * catalog and wire shapes. This file must never import anything server-only.
 */

export const AUDIT_RISKS = ["low", "medium", "high"] as const
export type AuditRisk = (typeof AUDIT_RISKS)[number]

export const AUDIT_DOMAINS = [
  "event",
  "calendar",
  "holidays",
  "template",
  "space",
  "member",
  "invitation",
  "role",
] as const
export type AuditDomain = (typeof AUDIT_DOMAINS)[number]

/**
 * Every action the log records, with its risk. This map is the single source
 * of truth for risk and is intentionally not stored: retuning a level here
 * applies to the whole history with no backfill.
 */
export const AUDIT_ACTIONS = {
  "event.create": { risk: "low" },
  "event.update": { risk: "low" },
  "event.delete": { risk: "medium" },
  "event.restore": { risk: "low" },
  "event.import": { risk: "low" },
  "calendar.create": { risk: "low" },
  "calendar.update": { risk: "low" },
  "calendar.delete": { risk: "high" },
  "holidays.update": { risk: "medium" },
  "template.create": { risk: "low" },
  "template.update": { risk: "low" },
  "template.delete": { risk: "medium" },
  "space.create": { risk: "low" },
  "space.update": { risk: "medium" },
  "space.transfer": { risk: "high" },
  "member.join": { risk: "low" },
  "member.leave": { risk: "low" },
  "member.update": { risk: "high" },
  "member.access": { risk: "high" },
  "member.remove": { risk: "high" },
  "invitation.create": { risk: "medium" },
  "invitation.resend": { risk: "low" },
  "invitation.cancel": { risk: "low" },
  "invitation.reject": { risk: "low" },
  // Retired with the roles feature; kept so old entries keep their risk.
  "role.create": { risk: "medium" },
  "role.update": { risk: "high" },
  "role.delete": { risk: "medium" },
} as const satisfies Record<string, { risk: AuditRisk }>

export type AuditAction = keyof typeof AUDIT_ACTIONS

const ACTIONS = Object.keys(AUDIT_ACTIONS).filter(isAuditAction)

export function isAuditAction(value: unknown): value is AuditAction {
  return typeof value === "string" && Object.hasOwn(AUDIT_ACTIONS, value)
}

/** Entries of a retired or unknown action read as the lowest risk. */
export function riskOf(action: string): AuditRisk {
  return isAuditAction(action) ? AUDIT_ACTIONS[action].risk : "low"
}

export function domainOf(action: string): AuditDomain | null {
  const domain = action.split(".")[0]
  return AUDIT_DOMAINS.find((candidate) => candidate === domain) ?? null
}

/** Negative when `a` is the lower risk, like a sort comparator. */
export function compareRisk(a: AuditRisk, b: AuditRisk): number {
  return AUDIT_RISKS.indexOf(a) - AUDIT_RISKS.indexOf(b)
}

/** The actions whose risk is `risk` or higher: how a risk filter is stored-free. */
export function actionsAtLeast(risk: AuditRisk): AuditAction[] {
  return ACTIONS.filter(
    (action) => compareRisk(AUDIT_ACTIONS[action].risk, risk) >= 0
  )
}

export function actionsIn(domain: AuditDomain): AuditAction[] {
  return ACTIONS.filter((action) => domainOf(action) === domain)
}

export type AuditRef = { id: string; name: string; color?: string }

type AuditTimes = { allDay: boolean; start: string; end: string }

type AuditCalendarLevel = "write" | "read" | "hidden"

type AuditHolidaysState = { enabled: boolean; categories: string[] }

/** One field that changed; the description's text is never stored. */
export type AuditChange =
  | {
      field: "title" | "name" | "label" | "logo" | "palette" | "email" | "role"
      /** For "role", the role labels. */
      from: string | null
      to: string | null
    }
  | { field: "description" }
  | { field: "calendar"; from: AuditRef | null; to: AuditRef | null }
  | { field: "color"; from: string; to: string }
  | { field: "time"; from: AuditTimes; to: AuditTimes }
  | {
      field: "recurrence"
      from: RecurrenceRule | null
      to: RecurrenceRule | null
      fromAnchor: string
      toAnchor: string
    }
  | { field: "links"; added: string[]; removed: string[] }
  /** Entries like "calendar.create". */
  | { field: "permissions"; added: string[]; removed: string[] }
  | {
      field: "calendarAccess"
      from: "all" | "restricted"
      to: "all" | "restricted"
      calendars: {
        calendar: AuditRef
        from: AuditCalendarLevel
        to: AuditCalendarLevel
      }[]
    }
  | { field: "holidays"; from: AuditHolidaysState; to: AuditHolidaysState }

export type AuditDetails = {
  changes?: AuditChange[]
  scope?: "this" | "following" | "all"
  occurrence?: { start: string; allDay: boolean }
  calendar?: AuditRef
  /** Entries from before roles were removed. */
  role?: { key: string; label: string }
  /** What a person joined, was invited or left with (see `presetOf`). */
  accessPreset?: "basic" | "full" | "custom"
  email?: string
  count?: number
  /** `event.import`: what a file import did. */
  imported?: {
    created: number
    alreadyImported: number
    skipped: number
    fileCalendarName: string | null
  }
  note?: string
}

export type WireAuditEntry = {
  id: string
  action: string
  domain: AuditDomain | null
  risk: AuditRisk
  at: string
  actor: { id: string | null; name: string; image: string | null } | null
  target: { id: string; label: string } | null
  details: AuditDetails
  /** Whether a data snapshot (`AuditSnapshot`) exists for the entry. */
  hasData: boolean
}

/** The JSON data an entry kept: a full record, or only the changed fields. */
export type AuditSnapshot = {
  before: Record<string, unknown> | null
  after: Record<string, unknown> | null
}

export type AuditPage = {
  entries: WireAuditEntry[]
  nextCursor: string | null
}

export const AUDIT_PAGE_SIZE = 50
export const AUDIT_PAGE_MAX = 100
