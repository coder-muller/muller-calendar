/**
 * Every query key. Anything about a space starts with `["space", spaceId]`
 * (as in the web app), so switching spaces never shows another space's data.
 */
export const queryKeys = {
  spaceScope: ["space"] as const,
  current: (spaceId: string | null) => ["space", spaceId, "current"] as const,
  members: (spaceId: string | null) => ["space", spaceId, "members"] as const,
  calendars: (spaceId: string | null) =>
    ["space", spaceId, "calendars"] as const,
  templates: (spaceId: string | null) =>
    ["space", spaceId, "templates"] as const,
  /** Prefix of every events window of the space. */
  events: (spaceId: string | null) => ["space", spaceId, "events"] as const,
  eventsRange: (spaceId: string | null, from: string, to: string) =>
    ["space", spaceId, "events", from, to] as const,
  eventSearch: (spaceId: string | null, q: string) =>
    ["space", spaceId, "event-search", q] as const,
  eventActivity: (spaceId: string | null, eventId: string | null) =>
    ["space", spaceId, "event-activity", eventId] as const,
  mySpaces: ["spaces", "mine"] as const,
  myInvitations: ["invitations", "mine"] as const,
  sessions: ["account", "sessions"] as const,
} as const
