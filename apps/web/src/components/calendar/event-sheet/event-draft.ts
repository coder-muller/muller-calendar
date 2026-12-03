/** What the grid needs to draw the event that is being created. */
export type EventDraft = {
  start: Date
  end: Date
  allDay: boolean
  calendarId?: string
}
