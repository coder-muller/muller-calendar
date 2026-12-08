/* oxlint-disable jsx-a11y/click-events-have-key-events, jsx-a11y/interactive-supports-focus, jsx-a11y/prefer-tag-over-role, jsx-a11y/no-static-element-interactions, jsx-a11y/no-noninteractive-element-interactions --
   ARIA combobox pattern: focus stays on the input, which owns every key (arrows, Enter, Esc);
   options are pointer targets only, and the dialog is a modal layer built by hand. */
import {
  IconCheck,
  IconChevronRight,
  IconDeviceDesktop,
  IconLogout,
  IconMoon,
  IconArrowLeft,
  IconSearch,
  IconSun,
  IconX,
  type Icon,
} from "@tabler/icons-react"
import {
  SEARCH_MAX_LIMIT,
  SEARCH_DEFAULT_LIMIT,
  SEARCH_QUERY_MAX,
  searchTerms,
} from "api/calendar-shared"
import {
  AnimatePresence,
  domAnimation,
  LazyMotion,
  m,
  useIsPresent,
  useReducedMotion,
} from "motion/react"
import {
  Fragment,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useReducer,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react"

import { useQuery, useQueryClient } from "@tanstack/react-query"

import { useIsMobile } from "@workspace/ui/hooks/use-mobile"
import { cn } from "@workspace/ui/lib/utils"

import { CalendarDot } from "@/components/calendar/calendar-dot"
import { useToday } from "@/components/calendar/use-calendar-nav"
import { useTheme } from "@/components/theme-provider"
import {
  LABEL_WORD,
  matchCommand,
  type CommandMatch,
} from "@/components/search/command-match"
import type {
  CommandAction,
  CommandPage,
} from "@/components/search/command-types"
import {
  suggestedCommands,
  useCommands,
  type PaletteCommand,
} from "@/components/search/commands"
import { Highlight } from "@/components/search/highlight"
import { MOD } from "@/components/search/modifier"
import {
  readRecents,
  reconcileRecents,
  recentToEvent,
  writeRecents,
  type RecentEvent,
  type RecentLookup,
} from "@/components/search/recent-events"
import { queryKeys } from "@/lib/query-keys"
import { useSessionUser } from "@/lib/auth/use-session-user"
import {
  explainMatch,
  shortDay,
  type MatchWhy,
  type Range,
} from "@/lib/calendar/event-search"
import { useEventSearch } from "@/lib/calendar/event-search-query"
import { primaryMeetingLink } from "@/lib/calendar/links"
import { findCachedEvent } from "@/lib/calendar/cached-event"
import { eventsLookupQueryOptions, useCalendars } from "@/lib/calendar/queries"
import type { Calendar, CalendarEvent } from "@/lib/calendar/types"
import { SpaceLogo } from "@/components/spaces/space-logo"
import { useMySpaces } from "@/lib/spaces/queries"
import { TemplateDot } from "@/components/calendar/event-sheet/template-dot"
import { useTemplates } from "@/lib/templates/queries"
import { sortTemplates } from "@/lib/templates/suggest"
import { useActiveSpaceId } from "@/lib/spaces/use-active-space-id"

/** The drawer curve (`--ease-drawer`), for Motion. */
const EASE_DRAWER = [0.32, 0.72, 0, 1] as const

/** `--ease-out-strong`, for the swap between the list and a sub-page. */
const EASE_OUT = [0.23, 1, 0.32, 1] as const

/** Shown only when the first answer is still missing after this long. */
const SLOW_MS = 400

/** Recent events shown before anything is typed. */
const RECENTS_SHOWN = 4

/** Commands per section while typing. */
const COMMAND_CAP = 4

type Hit = {
  event: CalendarEvent
  calendar: Calendar
  why: MatchWhy
  /** Upcoming (or happening now) vs. already over. */
  upcoming: boolean
}

type Option = {
  kind: "option"
  key: string
  label: string
  ranges: readonly Range[]
  checked: boolean
  icon?: Icon
  space?: { name: string; logo: string | null }
  /** A template's calendar: its dot before the name, its name after. */
  calendar?: Calendar | undefined
  /** Set for a template row: its dot is always shown, hollow when it has no calendar. */
  template?: true
  action: CommandAction
}

/** `heading` is the quiet label printed before the row, when it starts a section. */
type Row = (
  | { kind: "hit"; hit: Hit }
  | { kind: "more" }
  | {
      kind: "command"
      command: PaletteCommand
      ranges: readonly Range[]
    }
  | Option
) & { heading?: string }

const PAGE_META: Record<
  CommandPage,
  { chip: string; placeholder: string; label: string }
> = {
  theme: { chip: "Tema", placeholder: "Escolher tema", label: "Escolher tema" },
  space: {
    chip: "Espaço",
    placeholder: "Buscar espaço",
    label: "Buscar espaço",
  },
  "sign-out": { chip: "Sair", placeholder: "", label: "Sair da conta" },
  template: {
    chip: "Modelo",
    placeholder: "Buscar modelo",
    label: "Buscar modelo",
  },
}

const ROOT_PLACEHOLDER = "Pesquisar eventos e comandos"

const THEMES = [
  { id: "light", label: "Claro", icon: IconSun },
  { id: "dark", label: "Escuro", icon: IconMoon },
  { id: "system", label: "Sistema", icon: IconDeviceDesktop },
] as const

type Saved = { query: string; active: number }

type PaneMotion = { dir: 1 | -1; reduced: boolean }

const paneVariants = {
  enter: ({ dir, reduced }: PaneMotion) => ({
    opacity: 0,
    x: reduced ? 0 : dir * 8,
  }),
  center: {
    opacity: 1,
    x: 0,
    transition: { duration: 0.16, ease: EASE_OUT },
  },
  exit: ({ dir, reduced }: PaneMotion) => ({
    opacity: 0,
    x: reduced ? 0 : -dir * 8,
    transition: { duration: 0.16, ease: EASE_OUT },
  }),
}

/** True once `active` has held for `delay` ms; false the moment it stops. */
function useHeldFor(active: boolean, delay: number) {
  const [held, setHeld] = useState(false)
  useEffect(() => {
    if (!active) return undefined
    const timer = window.setTimeout(() => setHeld(true), delay)
    return () => {
      window.clearTimeout(timer)
      setHeld(false)
    }
  }, [active, delay])
  return active && held
}

/**
 * The visible area above the software keyboard. iOS Safari lays the page out
 * under the keyboard (`interactive-widget` is ignored), so the sheet follows
 * the visual viewport and the list never ends behind the keys.
 */
function useVisibleArea(enabled: boolean) {
  const [area, setArea] = useState<{
    top: number
    height: number
    keyboard: boolean
  } | null>(null)
  useEffect(() => {
    const viewport = window.visualViewport
    if (!enabled || !viewport) return undefined
    const sync = () =>
      setArea({
        top: viewport.offsetTop,
        height: viewport.height,
        keyboard: window.innerHeight - viewport.height > 120,
      })
    sync()
    viewport.addEventListener("resize", sync)
    viewport.addEventListener("scroll", sync)
    return () => {
      viewport.removeEventListener("resize", sync)
      viewport.removeEventListener("scroll", sync)
    }
  }, [enabled])
  return enabled ? area : null
}

function join(hit: Hit | null) {
  const link = hit?.upcoming ? primaryMeetingLink(hit.event.links) : undefined
  if (link) window.open(link, "_blank", "noopener,noreferrer")
}

/* ------------------------------------------------------------------ rows */

/** The 20px column before every title, so dots and icons line up. */
function Slot({ children }: { children: ReactNode }) {
  return (
    <span className="grid size-5 shrink-0 place-items-center">{children}</span>
  )
}

function Trail({ children }: { children: ReactNode }) {
  return (
    <span className="flex h-5 shrink-0 items-center gap-2 text-[13px] whitespace-nowrap text-muted-foreground tabular-nums">
      {children}
    </span>
  )
}

/** Why it matched, when the title does not say it: one quiet line. */
function Why({ hit }: { hit: Hit }) {
  const { why } = hit
  if (why.field === "title" || !why.snippet) return null
  return (
    <span className="mt-0.5 block truncate text-xs leading-4 text-muted-foreground">
      <Highlight text={why.snippet.text} ranges={why.snippet.ranges} />
    </span>
  )
}

const ACTIVE_ROW = "bg-foreground/[0.05] dark:bg-foreground/[0.08]"

/** Every row: a finger gets press feedback, a double tap never zooms, a long press selects nothing. */
const ROW_TOUCH =
  "touch-manipulation select-none active:bg-foreground/[0.08] dark:active:bg-foreground/[0.12]"

function ResultRow({
  id,
  hit,
  active,
  today,
  phone,
  onPointerMove,
  onSelect,
}: {
  id: string
  hit: Hit
  active: boolean
  today: Date
  phone: boolean
  onPointerMove: (event: ReactPointerEvent) => void
  onSelect: () => void
}) {
  // Joining only makes sense for a meeting still ahead.
  const meeting = hit.upcoming ? primaryMeetingLink(hit.event.links) : undefined
  const showWhy = hit.why.field !== "title"
  return (
    <div
      id={id}
      role="option"
      aria-selected={active}
      onPointerMove={onPointerMove}
      onClick={onSelect}
      className={cn(
        "flex cursor-default gap-3 rounded-[8px] px-3",
        ROW_TOUCH,
        phone
          ? "min-h-[52px] items-center py-2"
          : showWhy
            ? "items-start py-2"
            : "h-10 items-center",
        active && ACTIVE_ROW
      )}
    >
      <span className="flex h-5 items-center">
        <Slot>
          <CalendarDot color={hit.calendar.color} className="size-1.5" />
        </Slot>
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm leading-5 text-foreground/85">
          <Highlight text={hit.event.title} ranges={hit.why.titleRanges} />
        </span>
        <Why hit={hit} />
      </span>
      <span className="flex h-5 shrink-0 items-center gap-2 text-[13px] whitespace-nowrap text-muted-foreground tabular-nums">
        {active && meeting && !phone ? (
          <span className="text-foreground/70">
            Entrar <span className="text-muted-foreground">{MOD}↵</span>
          </span>
        ) : (
          shortDay(hit.event.start, today)
        )}
      </span>
    </div>
  )
}

/** Commands and sub-page options: the same row as an event, an icon for the dot. */
function CommandRow({
  id,
  row,
  active,
  phone,
  onPointerMove,
  onSelect,
}: {
  id: string
  row: Extract<Row, { kind: "command" | "option" }>
  active: boolean
  phone: boolean
  onPointerMove: (event: ReactPointerEvent) => void
  onSelect: () => void
}) {
  let lead: ReactNode
  let label: string
  let trail: ReactNode = null
  if (row.kind === "command") {
    const { command } = row
    const CommandIcon = command.icon
    lead = (
      <CommandIcon
        aria-hidden
        className="size-4 text-muted-foreground"
        stroke={1.75}
      />
    )
    label = command.label
    if (command.scope) {
      trail = (
        <Trail>
          {command.scope}
          {command.shortcut && !phone ? (
            <span className="text-muted-foreground/70">{command.shortcut}</span>
          ) : null}
        </Trail>
      )
    } else if (command.shortcut && !phone) {
      trail = <Trail>{command.shortcut}</Trail>
    } else if (command.action.type === "page") {
      trail = (
        <IconChevronRight
          aria-hidden
          className="-mr-0.5 size-4 shrink-0 text-muted-foreground/70"
          stroke={1.75}
        />
      )
    }
  } else {
    const OptionIcon = row.icon
    lead = row.space ? (
      <SpaceLogo name={row.space.name} logo={row.space.logo} size="xs" />
    ) : row.template ? (
      <TemplateDot calendar={row.calendar} className="size-1.5" />
    ) : OptionIcon ? (
      <OptionIcon
        aria-hidden
        className="size-4 text-muted-foreground"
        stroke={1.75}
      />
    ) : null
    label = row.label
    if (row.calendar) trail = <Trail>{row.calendar.name}</Trail>
    else if (row.checked) {
      trail = (
        <IconCheck
          aria-label="Atual"
          className="-mr-0.5 size-4 shrink-0 text-foreground/70"
          stroke={1.75}
        />
      )
    }
  }
  return (
    <div
      id={id}
      role="option"
      aria-selected={active}
      onPointerMove={onPointerMove}
      onClick={onSelect}
      className={cn(
        "flex cursor-default items-center gap-3 rounded-[8px] px-3",
        ROW_TOUCH,
        phone ? "min-h-[52px] py-2" : "h-10",
        active && ACTIVE_ROW
      )}
    >
      <Slot>{lead}</Slot>
      <span className="min-w-0 flex-1 truncate text-sm leading-5 text-foreground/85">
        <Highlight text={label} ranges={row.ranges} />
      </span>
      {trail}
    </div>
  )
}

/** The exiting pane is inert: no pointer, no screen reader. */
function Present({ children }: { children: ReactNode }) {
  const present = useIsPresent()
  return (
    <div inert={!present} aria-hidden={!present || undefined}>
      {children}
    </div>
  )
}

/* --------------------------------------------------------------- palette */

/**
 * The stored recents, each as the freshest copy there is: one lookup by id
 * asks the server for the current state of all of them, so an event that
 * moved to another day or calendar is followed wherever it went. Rows whose
 * event the lookup does not return (deleted, or out of my sight) are dropped,
 * and the reconciled list is stored back so the next open starts right.
 * While the lookup is loading, or if it fails, each row is its newest cached
 * copy, else its snapshot; nothing is dropped on a guess.
 */
function useFreshRecents(
  userId: string | null,
  spaceId: string | null,
  stored: RecentEvent[]
) {
  const queryClient = useQueryClient()
  const lookup = useQuery(
    eventsLookupQueryOptions(
      spaceId,
      stored.map((recent) => recent.id)
    )
  )
  // Only an answer that is not being refreshed may say an event is gone: data
  // kept from an earlier open could predate an undo that brought it back.
  const answered = lookup.isSuccess && !lookup.isFetching

  // Until it is answered, the cached copies decide; a change to any events
  // window re-renders. Once answered, the lookup's own data does that.
  const [, bump] = useReducer((count: number) => count + 1, 0)
  useEffect(() => {
    if (answered) return undefined
    const prefix = queryKeys.events(spaceId)
    return queryClient.getQueryCache().subscribe((cacheEvent) => {
      // Only a change to the cached data counts: observers coming and going
      // notify too, and bumping on those re-renders into the next one.
      if (cacheEvent.type === "observerResultsUpdated") return
      if (cacheEvent.type === "observerAdded") return
      if (cacheEvent.type === "observerRemoved") return
      if (cacheEvent.type === "observerOptionsUpdated") return
      const key = cacheEvent.query.queryKey
      if (prefix.every((part, index) => key[index] === part)) bump()
    })
  }, [answered, queryClient, spaceId])

  const snapshots = useMemo(
    () => new Map(stored.map((recent) => [recent, recentToEvent(recent)])),
    [stored]
  )
  const current = answered ? lookup.data : undefined
  const computed = reconcileRecents(
    stored,
    (recent): RecentLookup => {
      if (current) {
        const event = current.find((item) => item.id === recent.id)
        return event ? { state: "found", event } : { state: "missing" }
      }
      const cached = findCachedEvent(queryClient, spaceId, recent.id)
      return cached ? { state: "found", event: cached } : { state: "pending" }
    },
    (recent) => snapshots.get(recent) ?? recentToEvent(recent)
  )
  // Same events as last time: the same array, so memos downstream hold.
  const [fresh, setFresh] = useState(computed)
  if (
    fresh.length !== computed.length ||
    computed.some((item, index) => fresh[index]?.event !== item.event)
  ) {
    setFresh(computed)
  }

  const reconciled = fresh.map((item) => item.recent)
  const latest = useRef(reconciled)
  useEffect(() => {
    latest.current = reconciled
  })
  const next = JSON.stringify(reconciled)
  const before = JSON.stringify(stored)
  useEffect(() => {
    if (userId && spaceId && next !== before) {
      writeRecents(userId, spaceId, latest.current)
    }
  }, [next, before, userId, spaceId])

  return fresh
}

export function SearchPalette({
  onClose,
  onSelect,
  onCommand,
}: {
  onClose: () => void
  onSelect: (event: CalendarEvent) => void
  onCommand: (action: CommandAction) => void
}) {
  const uid = useId()
  const phone = useIsMobile()
  const today = useToday()
  // Fixed while open: a row does not flip to "past" under the pointer.
  const [now] = useState(() => Date.now())
  const user = useSessionUser()
  const spaceId = useActiveSpaceId()
  const calendars = useCalendars()
  const spaces = useMySpaces()
  const templates = useTemplates()
  const commands = useCommands()
  const { theme } = useTheme()
  const reduced = useReducedMotion() ?? false
  const visible = useVisibleArea(phone)

  const [query, setQuery] = useState("")
  const [page, setPage] = useState<CommandPage | null>(null)
  const [saved, setSaved] = useState<Saved | null>(null)
  const [dir, setDir] = useState<1 | -1>(1)
  const [limit, setLimit] = useState(SEARCH_DEFAULT_LIMIT)
  // `null`: the default row (the checked option in a page, else the first).
  const [active, setActive] = useState<number | null>(null)
  const paneMotion = useMemo<PaneMotion>(
    () => ({ dir, reduced }),
    [dir, reduced]
  )
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const dialog = useRef<HTMLDivElement>(null)
  const keyboardMove = useRef(false)
  const lastPointer = useRef<{ x: number; y: number } | null>(null)

  const [stored] = useState(() =>
    user && spaceId ? readRecents(user.id, spaceId) : []
  )
  const recents = useFreshRecents(user?.id ?? null, spaceId, stored)

  useEffect(() => {
    input.current?.focus()
  }, [])

  const inRoot = page === null
  const search = useEventSearch(inRoot ? query : "", limit)
  const trimmed = query.trim()
  const pageKey = page ?? "root"
  const listId = `${uid}-${pageKey}`

  const byId = useMemo(
    () =>
      new Map(
        (calendars.data ?? []).map((calendar) => [calendar.id, calendar])
      ),
    [calendars.data]
  )

  const hits = useMemo(() => {
    if (!inRoot) return []
    if (trimmed === "") {
      // Recents of a calendar that is gone, or hidden now, are skipped. The
      // calendar is the event's current one, not the one it had when opened.
      return recents
        .flatMap(({ event }): Hit[] => {
          const calendar = byId.get(event.calendarId)
          if (!calendar || calendar.hidden) return []
          return [
            {
              event,
              calendar,
              why: { field: "title", titleRanges: [] },
              upcoming: event.end.getTime() > now,
            },
          ]
        })
        .slice(0, RECENTS_SHOWN)
    }
    const terms = searchTerms(search.q)
    return search.events.flatMap((event): Hit[] => {
      const calendar = byId.get(event.calendarId)
      if (!calendar) return []
      return [
        {
          event,
          calendar,
          why: explainMatch(event, calendar.name, terms),
          upcoming: event.end.getTime() > now,
        },
      ]
    })
  }, [inRoot, trimmed, recents, byId, search.events, search.q, now])

  const canShowAll =
    inRoot && trimmed !== "" && search.hasMore && limit < SEARCH_MAX_LIMIT

  const rows = useMemo<Row[]>(() => {
    if (page === "theme") {
      return THEMES.flatMap((option): Row[] => {
        const match = trimmed ? matchCommand(trimmed, option.label) : EVERY
        if (!match) return []
        return [
          {
            kind: "option",
            key: `theme-${option.id}`,
            label: option.label,
            ranges: match.ranges,
            checked: theme === option.id,
            icon: option.icon,
            action: { type: "theme", theme: option.id },
          },
        ]
      })
    }
    if (page === "space") {
      const found = (spaces.data ?? []).flatMap((space, order) => {
        const match = trimmed ? matchCommand(trimmed, space.name) : EVERY
        return match ? [{ space, match, order }] : []
      })
      const scored = trimmed
        ? found.toSorted(
            (a, b) => b.match.score - a.match.score || a.order - b.order
          )
        : found
      return scored.map(({ space, match }): Row => ({
        kind: "option",
        key: `space-${space.id}`,
        label: space.name,
        ranges: match.ranges,
        checked: space.id === spaceId,
        space: { name: space.name, logo: space.logo ?? null },
        action: { type: "space", spaceId: space.id },
      }))
    }
    if (page === "template") {
      const found = sortTemplates(templates.data ?? []).flatMap(
        (template, order) => {
          const calendar = byId.get(template.calendarId ?? "")
          const match = trimmed
            ? matchCommand(
                trimmed,
                template.name,
                calendar ? [calendar.name] : []
              )
            : EVERY
          return match ? [{ template, calendar, match, order }] : []
        }
      )
      const scored = trimmed
        ? found.toSorted(
            (a, b) => b.match.score - a.match.score || a.order - b.order
          )
        : found
      return scored.map(({ template, calendar, match }): Row => ({
        kind: "option",
        key: `template-${template.id}`,
        label: template.name,
        ranges: match.ranges,
        checked: false,
        calendar,
        template: true,
        action: { type: "template", templateId: template.id },
      }))
    }
    if (page === "sign-out") {
      return [
        {
          kind: "option",
          key: "sign-out",
          label: "Sair agora",
          ranges: [],
          checked: false,
          icon: IconLogout,
          action: { type: "sign-out" },
          heading: "Você vai sair desta conta neste dispositivo.",
        },
      ]
    }

    const withHeading = (section: Row[], heading: string): Row[] =>
      section.map((row, index) => (index === 0 ? { ...row, heading } : row))

    if (trimmed === "") {
      const recent: Row[] = hits.map((hit) => ({ kind: "hit", hit }))
      const suggested: Row[] = suggestedCommands(commands).map((command) => ({
        kind: "command",
        command,
        ranges: [],
      }))
      return [
        ...withHeading(recent, "Recentes"),
        ...withHeading(suggested, "Sugestões"),
      ]
    }

    const matches = commands
      .flatMap((command, order) => {
        const match = matchCommand(trimmed, command.label, command.keywords)
        return match ? [{ command, match, order }] : []
      })
      .toSorted((a, b) => b.match.score - a.match.score || a.order - b.order)
    const blocks = (
      [
        ["actions", "Ações"],
        ["settings", "Configurações"],
      ] as const
    ).flatMap(([group, heading]) => {
      const found = matches
        .filter(({ command }) => command.group === group)
        .slice(0, COMMAND_CAP)
      const first = found[0]
      if (!first) return []
      return [
        {
          best: first.match.score,
          rows: withHeading(
            found.map(({ command, match }): Row => ({
              kind: "command",
              command,
              ranges: match.ranges,
            })),
            heading
          ),
        },
      ]
    })
    // A block with a label word-start hit leads; the rest wait for the events.
    const lead = blocks.filter((block) => block.best >= LABEL_WORD)
    const trail = blocks.filter((block) => block.best < LABEL_WORD)
    const hasCommands = blocks.length > 0
    const pastAt = hits.findIndex((hit) => !hit.upcoming)
    const events: Row[] = hits.map((hit, index) => {
      const heading =
        index === pastAt && (index > 0 || !hasCommands)
          ? "Anteriores"
          : index === 0 && hasCommands
            ? "Eventos"
            : undefined
      return heading ? { kind: "hit", hit, heading } : { kind: "hit", hit }
    })
    if (canShowAll) events.push({ kind: "more" })
    return [
      ...lead.flatMap((block) => block.rows),
      ...events,
      ...trail.flatMap((block) => block.rows),
    ]
  }, [
    page,
    trimmed,
    theme,
    spaces.data,
    spaceId,
    templates.data,
    byId,
    commands,
    hits,
    canShowAll,
  ])

  const defaultIndex = useMemo(() => {
    if (trimmed !== "") return 0
    const checked = rows.findIndex(
      (row) => row.kind === "option" && row.checked
    )
    return checked === -1 ? 0 : checked
  }, [rows, trimmed])

  const current = Math.min(active ?? defaultIndex, Math.max(0, rows.length - 1))
  const currentRow = rows[current]
  const activeHit = currentRow?.kind === "hit" ? currentRow.hit : null

  useEffect(() => {
    if (!keyboardMove.current) return
    keyboardMove.current = false
    if (current === 0 && list.current) {
      list.current.scrollTop = 0
      return
    }
    document
      .getElementById(`${listId}-opt-${current}`)
      ?.scrollIntoView({ block: "nearest" })
  }, [current, listId])

  const enter = (next: CommandPage) => {
    setSaved({ query, active: current })
    setDir(1)
    setPage(next)
    setQuery("")
    setLimit(SEARCH_DEFAULT_LIMIT)
    setActive(null)
    keyboardMove.current = true
  }

  const back = useCallback(() => {
    setDir(-1)
    setPage(null)
    setQuery(saved?.query ?? "")
    setLimit(SEARCH_DEFAULT_LIMIT)
    setActive(saved?.active ?? null)
    setSaved(null)
    keyboardMove.current = true
  }, [saved])

  const move = (next: number) => {
    if (rows.length === 0) return
    keyboardMove.current = true
    setActive((next + rows.length) % rows.length)
  }

  const activate = (row: Row | undefined) => {
    if (!row) return
    if (row.kind === "more") setLimit(SEARCH_MAX_LIMIT)
    else if (row.kind === "hit") onSelect(row.hit.event)
    else {
      const action = row.kind === "command" ? row.command.action : row.action
      if (action.type === "page") enter(action.page)
      else onCommand(action)
    }
  }

  const clearQuery = () => {
    if (list.current) list.current.scrollTop = 0
    setQuery("")
    setLimit(SEARCH_DEFAULT_LIMIT)
    setActive(null)
  }

  const onInputKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return
    if (event.key === "ArrowDown" || (event.ctrlKey && event.key === "n")) {
      event.preventDefault()
      move(current + 1)
    } else if (
      event.key === "ArrowUp" ||
      (event.ctrlKey && event.key === "p")
    ) {
      event.preventDefault()
      move(current - 1)
    } else if (event.key === "Enter") {
      event.preventDefault()
      if (event.metaKey || event.ctrlKey) join(activeHit)
      else activate(currentRow)
    } else if (event.key === "Backspace" && query === "" && page !== null) {
      event.preventDefault()
      back()
    }
  }

  const onDialogKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      if (event.nativeEvent.isComposing) return
      event.preventDefault()
      event.stopPropagation()
      // In a page Esc steps back; at the root the first Esc clears the text,
      // the second closes.
      if (page !== null) back()
      else if (query) clearQuery()
      else onClose()
      return
    }
    if (event.key !== "Tab" || !dialog.current) return
    const focusables = Array.from(
      dialog.current.querySelectorAll<HTMLElement>("input, button, a[href]")
    )
    const first = focusables[0]
    const last = focusables.at(-1)
    if (!first || !last) return
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first.focus()
    }
  }

  const hover = (index: number) => (event: ReactPointerEvent) => {
    // Only real pointer travel counts; rows sliding under a still cursor do
    // not, and neither does a finger scrolling the list.
    if (event.pointerType === "touch") return
    const previous = lastPointer.current
    lastPointer.current = { x: event.clientX, y: event.clientY }
    if (
      !previous ||
      (previous.x === event.clientX && previous.y === event.clientY)
    ) {
      return
    }
    setActive((value) => ((value ?? current) === index ? value : index))
  }

  const failed = inRoot && trimmed !== "" && search.isError && rows.length === 0
  // Hits are matched to their calendars: none can show before those load.
  const empty = inRoot
    ? trimmed !== "" &&
      search.settled &&
      calendars.isSuccess &&
      rows.length === 0
    : rows.length === 0 &&
      (page !== "space" || spaces.isSuccess) &&
      (page !== "template" || templates.isSuccess)
  const slow = useHeldFor(inRoot && trimmed !== "" && search.loading, SLOW_MS)
  const showTail =
    inRoot &&
    trimmed !== "" &&
    search.hasMore &&
    limit >= SEARCH_MAX_LIMIT &&
    hits.length > 0
  const hasBody = rows.length > 0 || failed || empty || slow || showTail

  const meta = page ? PAGE_META[page] : null
  const placeholder = meta ? meta.placeholder : ROOT_PLACEHOLDER

  const inputRow = (
    <div className="flex h-14 shrink-0 items-center gap-3 px-4">
      {meta ? (
        // Inside a sub-list the search glass becomes the way back: a phone
        // has no Backspace-on-empty to reach for.
        <button
          type="button"
          aria-label="Voltar"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            back()
            input.current?.focus()
          }}
          className={cn(
            "grid shrink-0 touch-manipulation place-items-center rounded-full text-muted-foreground/70 outline-none select-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
            phone ? "-mx-[13px] size-11" : "-m-[3px] size-6"
          )}
        >
          <IconArrowLeft aria-hidden className="size-[18px]" stroke={1.75} />
        </button>
      ) : (
        <IconSearch
          aria-hidden
          className="size-[18px] shrink-0 text-muted-foreground/70"
          stroke={1.75}
        />
      )}
      {meta && (
        <m.span
          key={page}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.16, ease: EASE_OUT }}
          className="flex h-5 shrink-0 items-center rounded-[6px] bg-muted px-1.5 text-xs whitespace-nowrap text-muted-foreground select-none"
        >
          {meta.chip}
        </m.span>
      )}
      <input
        ref={input}
        type="text"
        role="combobox"
        aria-expanded={rows.length > 0}
        aria-controls={listId}
        aria-activedescendant={
          rows.length > 0 ? `${listId}-opt-${current}` : undefined
        }
        aria-autocomplete="list"
        aria-label={meta ? meta.label : ROOT_PLACEHOLDER}
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint={page === null ? "search" : "go"}
        maxLength={SEARCH_QUERY_MAX}
        readOnly={page === "sign-out"}
        value={query}
        placeholder={placeholder}
        onChange={(event) => {
          // `current` may stay 0, so the scroll effect would not run.
          if (list.current) list.current.scrollTop = 0
          setQuery(event.target.value)
          setActive(null)
          setLimit(SEARCH_DEFAULT_LIMIT)
          keyboardMove.current = true
        }}
        onKeyDown={onInputKeyDown}
        className="h-full min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground/60"
      />
      {query && (
        <button
          type="button"
          aria-label="Limpar pesquisa"
          onClick={() => {
            clearQuery()
            input.current?.focus()
          }}
          className={cn(
            "grid shrink-0 touch-manipulation place-items-center rounded-full text-muted-foreground/70 outline-none select-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring active:text-foreground",
            // 44px target on a phone; the negative margin keeps the row's rhythm.
            phone ? "-mx-2.5 size-11" : "size-6"
          )}
        >
          <IconX aria-hidden className="size-3.5" />
        </button>
      )}
      {phone && (
        <button
          type="button"
          onClick={onClose}
          className="-mr-2 h-11 shrink-0 touch-manipulation rounded-md px-2 text-[15px] whitespace-nowrap text-foreground outline-none select-none focus-visible:ring-2 focus-visible:ring-ring active:opacity-60"
        >
          Cancelar
        </button>
      )}
    </div>
  )

  const pane = (
    <m.div
      key={pageKey}
      custom={paneMotion}
      initial="enter"
      animate="center"
      exit="exit"
      variants={paneVariants}
    >
      <Present>
        <div
          id={listId}
          role="listbox"
          aria-label="Resultados"
          className={cn(rows.length === 0 && "hidden")}
        >
          {rows.map((row, index) => {
            const id = `${listId}-opt-${index}`
            const heading = row.heading && (
              <div
                role="presentation"
                className={cn(
                  "px-3 pb-1 text-xs text-muted-foreground/70",
                  index > 0 ? "pt-3" : "pt-1.5"
                )}
              >
                {row.heading}
              </div>
            )
            if (row.kind === "more") {
              return (
                <div
                  key="more"
                  id={id}
                  role="option"
                  aria-selected={index === current}
                  onPointerMove={hover(index)}
                  onClick={() => setLimit(SEARCH_MAX_LIMIT)}
                  className={cn(
                    "flex cursor-default items-center rounded-[8px] px-3 text-[13px] text-muted-foreground",
                    ROW_TOUCH,
                    phone ? "min-h-[52px]" : "h-10",
                    index === current && `${ACTIVE_ROW} text-foreground`
                  )}
                >
                  Mostrar todos
                </div>
              )
            }
            if (row.kind === "hit") {
              return (
                <Fragment key={`hit-${row.hit.event.id}`}>
                  {heading}
                  <ResultRow
                    id={id}
                    hit={row.hit}
                    active={index === current}
                    today={today}
                    phone={phone}
                    onPointerMove={hover(index)}
                    onSelect={() => onSelect(row.hit.event)}
                  />
                </Fragment>
              )
            }
            return (
              <Fragment key={row.kind === "command" ? row.command.id : row.key}>
                {heading}
                <CommandRow
                  id={id}
                  row={row}
                  active={index === current}
                  phone={phone}
                  onPointerMove={hover(index)}
                  onSelect={() => activate(row)}
                />
              </Fragment>
            )
          })}
        </div>
        {showTail && (
          <p className="px-3 py-2 text-[13px] text-muted-foreground">
            Refine a busca para ver mais
          </p>
        )}
        {empty && inRoot && (
          <div role="status" className="px-3 py-8 text-center">
            <p className="truncate text-sm text-foreground/85">
              Nada para “{trimmed}”
            </p>
            <p className="mt-1 text-[13px] text-muted-foreground">
              Busque por evento, ação ou configuração.
            </p>
          </div>
        )}
        {empty && !inRoot && (
          <p
            role="status"
            className="px-3 py-8 text-center text-[13px] text-muted-foreground"
          >
            {trimmed !== ""
              ? `Nada para “${trimmed}”`
              : page === "space"
                ? "Nenhum espaço"
                : page === "template"
                  ? "Nenhum modelo"
                  : "Nenhum tema"}
          </p>
        )}
        {failed && (
          <p
            role="status"
            className="px-3 py-8 text-center text-[13px] text-muted-foreground"
          >
            Não foi possível pesquisar. Tente de novo.
          </p>
        )}
        {slow && !failed && !empty && rows.length === 0 && (
          <p
            role="status"
            className="px-3 py-8 text-center text-[13px] text-muted-foreground"
          >
            Pesquisando…
          </p>
        )}
      </Present>
    </m.div>
  )

  const results = (
    <div
      ref={list}
      className={cn(
        "relative min-h-0 overflow-y-auto overscroll-contain p-1.5",
        phone ? "flex-1" : "max-h-[min(440px,60vh)]"
      )}
      onMouseDown={(event) => event.preventDefault()}
    >
      <AnimatePresence mode="popLayout" initial={false} custom={paneMotion}>
        {pane}
      </AnimatePresence>
    </div>
  )

  if (phone) {
    return (
      <LazyMotion features={domAnimation} strict>
        <m.div
          role="dialog"
          aria-modal="true"
          data-search-palette=""
          aria-label="Pesquisar"
          ref={dialog}
          onKeyDown={onDialogKeyDown}
          initial={reduced ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22, ease: EASE_DRAWER }}
          style={
            visible ? { top: visible.top, height: visible.height } : undefined
          }
          className={cn(
            "fixed inset-0 z-50 flex flex-col bg-background pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)]",
            // The keyboard already covers the home indicator.
            visible?.keyboard ? "pb-0" : "pb-[env(safe-area-inset-bottom)]"
          )}
        >
          <div className="border-b">{inputRow}</div>
          {results}
        </m.div>
      </LazyMotion>
    )
  }

  return (
    <LazyMotion features={domAnimation} strict>
      <div
        className="fixed inset-0 z-50 bg-black/[0.06] dark:bg-black/45"
        onPointerDown={(event) => {
          if (event.target === event.currentTarget) onClose()
        }}
      >
        <div
          ref={dialog}
          role="dialog"
          aria-modal="true"
          data-search-palette=""
          aria-label="Pesquisar"
          onKeyDown={onDialogKeyDown}
          className={cn(
            "fixed top-[14vh] left-1/2 flex w-[min(600px,calc(100vw-32px))] -translate-x-1/2 flex-col overflow-hidden rounded-[14px] bg-popover text-popover-foreground",
            "shadow-[0_0_0_1px_oklch(0_0_0/0.07),0_2px_4px_oklch(0_0_0/0.03),0_16px_40px_-12px_oklch(0_0_0/0.18),0_40px_100px_-32px_oklch(0_0_0/0.22)]",
            "dark:shadow-[0_0_0_1px_oklch(1_0_0/0.09),0_16px_40px_-12px_oklch(0_0_0/0.6),0_40px_100px_-32px_oklch(0_0_0/0.7)]"
          )}
        >
          {inputRow}
          {hasBody && (
            <div className="flex min-h-0 border-t border-border/70">
              <div className="flex min-w-0 flex-1 flex-col">{results}</div>
            </div>
          )}
        </div>
      </div>
    </LazyMotion>
  )
}

/** "Nothing typed" in a page: every option shows, none highlighted. */
const EVERY: Pick<CommandMatch, "score" | "ranges"> = {
  score: 0,
  ranges: [],
}
