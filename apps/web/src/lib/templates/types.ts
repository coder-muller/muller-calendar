/** An event template as the API sends it. */
export type Template = {
  id: string
  name: string
  /** May hold `{Campo}` markers the event form turns into fields. */
  title: string
  description: string
  /** A shared calendar of the space, or null when none was chosen. */
  calendarId: string | null
  useCount: number
  /** ISO instant, null for a template never used. */
  lastUsedAt: string | null
  updatedAt: string
}

/** What creating or editing a template takes. */
export type TemplateInput = {
  name: string
  title: string
  description: string
  calendarId: string | null
}
