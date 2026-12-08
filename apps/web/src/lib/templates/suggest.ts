import { matchCommand } from "@/components/search/command-match"
import type { Calendar } from "@/lib/calendar/types"
import type { Range } from "@/lib/calendar/event-search"
import type { Template } from "@/lib/templates/types"

/** Templates a plain title (no "/") may suggest at most. */
export const PLAIN_SUGGESTIONS = 3

/** The shortest plain title that suggests anything. */
const PLAIN_MIN = 2

// One collator, reused: `localeCompare` with a locale builds a new one per call.
const NAMES = new Intl.Collator("pt-BR")

// A list is sorted once per fetch, not once per keystroke of the title.
const sorted = new WeakMap<readonly Template[], readonly Template[]>()

/** Most used first, then most recently used, then by name. */
export function sortTemplates(
  templates: readonly Template[]
): readonly Template[] {
  let result = sorted.get(templates)
  if (!result) {
    result = templates.toSorted(
      (a, b) =>
        b.useCount - a.useCount ||
        (b.lastUsedAt ?? "").localeCompare(a.lastUsedAt ?? "") ||
        NAMES.compare(a.name, b.name)
    )
    sorted.set(templates, result)
  }
  return result
}

export type TitleQuery =
  /** "/" first: the list is open and what follows filters it. */
  | { mode: "slash"; query: string }
  /** Plain words: at most a few suggestions that never take Enter. */
  | { mode: "plain"; query: string }

/** What the title asks of the list; null when it asks nothing. */
export function parseTitleQuery(title: string): TitleQuery | null {
  if (title.startsWith("/"))
    return { mode: "slash", query: title.slice(1).trim() }
  const query = title.trim()
  return query.length >= PLAIN_MIN ? { mode: "plain", query } : null
}

export type TemplateMatch = {
  template: Template
  calendar: Calendar | undefined
  /** Where the name matched, for the bold part. */
  ranges: readonly Range[]
}

/**
 * The templates `query` finds by name or calendar (accent- and case-
 * insensitive), most used first. An empty query is every template.
 */
export function matchTemplates(
  templates: readonly Template[],
  calendars: readonly Calendar[],
  query: string
): TemplateMatch[] {
  const byId = new Map(calendars.map((calendar) => [calendar.id, calendar]))
  return sortTemplates(templates).flatMap((template): TemplateMatch[] => {
    const calendar = template.calendarId
      ? byId.get(template.calendarId)
      : undefined
    if (!query) return [{ template, calendar, ranges: [] }]
    const match = matchCommand(
      query,
      template.name,
      calendar ? [calendar.name] : []
    )
    return match ? [{ template, calendar, ranges: match.ranges }] : []
  })
}
