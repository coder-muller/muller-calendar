import type { AuditSearch } from "@/lib/audit/search"

/**
 * Every query key in one place. Anything about the active space starts with
 * `["space", spaceId]`, so switching spaces never shows another space's data
 * and one `invalidateQueries({ queryKey: ["space"] })` refreshes them all.
 */
export const queryKeys = {
  /** Prefix of everything scoped to a space. */
  spaceScope: ["space"] as const,
  current: (spaceId: string | null) => ["space", spaceId, "current"] as const,
  members: (spaceId: string | null) => ["space", spaceId, "members"] as const,
  calendars: (spaceId: string | null) =>
    ["space", spaceId, "calendars"] as const,
  /** The space's Brazilian-holidays setting (on/off and categories). */
  holidays: (spaceId: string | null) => ["space", spaceId, "holidays"] as const,
  /** The space's event templates ("Modelos"). */
  templates: (spaceId: string | null) =>
    ["space", spaceId, "templates"] as const,
  /** Prefix of every cached events window of the space. */
  events: (spaceId: string | null) => ["space", spaceId, "events"] as const,
  /**
   * Prefix of every cached global search of the space. Deliberately NOT under
   * `events`: the event mutations read every query under that prefix as a
   * list of events, and a search answer is a different shape.
   */
  eventSearches: (spaceId: string | null) =>
    ["space", spaceId, "event-search"] as const,
  /** One global search: the text and how many results were asked for. */
  eventSearch: (spaceId: string | null, q: string, limit: number) =>
    ["space", spaceId, "event-search", q, limit] as const,
  eventsRange: (spaceId: string | null, from: string, to: string) =>
    ["space", spaceId, "events", from, to] as const,
  /**
   * A few events by id, wherever they are in time. Under `events` on purpose:
   * its data is a list of events like a window, so the optimistic edits,
   * `findCachedEvent` and every invalidation of that prefix cover it.
   */
  eventsLookup: (spaceId: string | null, ids: readonly string[]) =>
    ["space", spaceId, "events", "lookup", ...ids] as const,
  /**
   * The events an export reads for a period. Not under `events` for the same
   * reason as the histories: those mutations treat that prefix as event lists.
   */
  exportEvents: (spaceId: string | null, from: string, to: string) =>
    ["space", spaceId, "export-events", from, to] as const,
  /** Prefix of every cached export window of the space. */
  exportEventsAll: (spaceId: string | null) =>
    ["space", spaceId, "export-events"] as const,
  /**
   * Prefix of every event history of the space. Deliberately NOT under
   * `events`: the event mutations read every query under that prefix as a
   * list of events.
   */
  eventActivities: (spaceId: string | null) =>
    ["space", spaceId, "event-activity"] as const,
  /** One event's history; a series' id stands for any of its occurrences. */
  eventActivity: (spaceId: string | null, eventId: string | null) =>
    ["space", spaceId, "event-activity", eventId] as const,
  /** Prefix of every cached page of the space's audit log. */
  audit: (spaceId: string | null) => ["space", spaceId, "audit"] as const,
  /** The audit log under one set of filters (an infinite list of pages). */
  auditLog: (spaceId: string | null, filters: AuditSearch) =>
    ["space", spaceId, "audit", filters] as const,
  /** The data snapshot of one audit entry (immutable once written). */
  auditSnapshot: (spaceId: string | null, entryId: string) =>
    ["space", spaceId, "audit", "snapshot", entryId] as const,

  /** Prefix of every cached page of the platform's accounts (/admin). */
  adminUsers: ["admin", "users"] as const,
  /** The accounts matching one search (an infinite list of pages). */
  adminUserSearch: (q: string) => ["admin", "users", q] as const,

  /** Prefix of every cached activity report of the platform (/admin). */
  adminActivity: ["admin", "activity"] as const,
  /** One period's report, in the admin's time zone. */
  adminActivityReport: (range: string, tz: string) =>
    ["admin", "activity", range, tz] as const,

  /** The spaces I belong to (better-auth `organization.list`). */
  mySpaces: ["spaces", "mine"] as const,
  /** Invitations sent to my e-mail (`GET /api/account/invitations`). */
  myInvitations: ["invitations", "mine"] as const,
  /** The public preview behind an invite link. */
  invitation: (invitationId: string) => ["invitation", invitationId] as const,

  ownedSpaces: ["account", "owned-spaces"] as const,
  sessions: ["account", "sessions"] as const,
  /** My registered passkeys (better-auth `passkey.listUserPasskeys`). */
  passkeys: ["account", "passkeys"] as const,
} as const
