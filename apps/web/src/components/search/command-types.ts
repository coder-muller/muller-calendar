import type { CalendarView } from "@/lib/calendar/dates"

/**
 * Something the palette asks a page to do once it is on screen: the page that
 * owns the dialog or panel picks it up (see `useCommandIntent`), so nothing
 * has to be lifted out of it.
 */
export type CommandIntent =
  | "new-event"
  | "new-event-from-template"
  | "new-calendar"
  | "export"
  | "toggle-sidebar"
  | "invite-member"
  | "add-passkey"
  | "create-space"

type SettingsPath =
  | "/settings/space"
  | "/settings/members"
  | "/settings/templates"
  | "/settings/audit"
  | "/settings/account"
  | "/settings/invitations"

/** A sub-list the palette drills into. */
export type CommandPage = "theme" | "space" | "sign-out" | "template"

/** What running a command does; the provider carries it out. */
export type CommandAction =
  /** Goes to a settings page, optionally to one of its sections (`hash`). */
  | { type: "navigate"; to: SettingsPath; hash?: string }
  /** Goes to where `intent` lives (the calendar or a settings page), then asks for it. */
  | {
      type: "intent"
      intent: Exclude<CommandIntent, "new-event-from-template">
    }
  | { type: "view"; view: Extract<CalendarView, "day" | "week" | "month"> }
  | { type: "today" }
  | { type: "page"; page: CommandPage }
  | { type: "theme"; theme: "light" | "dark" | "system" }
  | { type: "space"; spaceId: string }
  /** Opens the new-event sheet with this template applied. */
  | { type: "template"; templateId: string }
  | { type: "sign-out" }
