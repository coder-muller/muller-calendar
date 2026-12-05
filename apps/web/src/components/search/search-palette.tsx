/* oxlint-disable jsx-a11y/click-events-have-key-events, jsx-a11y/interactive-supports-focus, jsx-a11y/prefer-tag-over-role, jsx-a11y/no-static-element-interactions, jsx-a11y/no-noninteractive-element-interactions --
   ARIA combobox pattern: focus stays on the input, which owns every key (arrows, Enter, Esc);
   options are pointer targets only, and the dialog is a modal layer built by hand. */
import { IconSearch, IconX } from "@tabler/icons-react"
import {
  SEARCH_MAX_LIMIT,
  SEARCH_DEFAULT_LIMIT,
  SEARCH_QUERY_MAX,
  searchTerms,
} from "api/calendar-shared"
import { domAnimation, LazyMotion, m, useReducedMotion } from "motion/react"
import {
  Fragment,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react"

import { useIsMobile } from "@workspace/ui/hooks/use-mobile"
import { cn } from "@workspace/ui/lib/utils"

import { useToday } from "@/components/calendar/use-calendar-nav"
import { Highlight } from "@/components/search/highlight"
import { MOD } from "@/components/search/modifier"
import { readRecents, recentToEvent } from "@/components/search/recent-events"
import { useSessionUser } from "@/lib/auth/use-session-user"
import { calendarColorStyle } from "@/lib/calendar/colors"
import {
  explainMatch,
  shortDay,
  type MatchWhy,
} from "@/lib/calendar/event-search"
import { useEventSearch } from "@/lib/calendar/event-search-query"
import { primaryMeetingLink } from "@/lib/calendar/links"
import { useCalendars } from "@/lib/calendar/queries"
import type { Calendar, CalendarEvent } from "@/lib/calendar/types"
import { useActiveSpaceId } from "@/lib/spaces/use-active-space-id"

/** The drawer curve (`--ease-drawer`), for Motion. */
const EASE_DRAWER = [0.32, 0.72, 0, 1] as const

/** Shown only when the first answer is still missing after this long. */
const SLOW_MS = 400

type Hit = {
  event: CalendarEvent
  calendar: Calendar
  why: MatchWhy
  /** Upcoming (or happening now) vs. already over. */
  upcoming: boolean
}

type Row = { kind: "hit"; hit: Hit } | { kind: "more" }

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

function join(hit: Hit | null) {
  const link = hit?.upcoming ? primaryMeetingLink(hit.event.links) : undefined
  if (link) window.open(link, "_blank", "noopener,noreferrer")
}

/* ------------------------------------------------------------------ rows */

function Dot({ calendar }: { calendar: Calendar }) {
  return (
    <span
      aria-hidden
      className={cn(
        "size-1.5 shrink-0 rounded-full",
        calendarColorStyle(calendar.color).dot
      )}
    />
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
        phone
          ? "min-h-[52px] items-center py-2"
          : showWhy
            ? "items-start py-2"
            : "h-10 items-center",
        active && "bg-foreground/[0.05] dark:bg-foreground/[0.08]"
      )}
    >
      <span className="flex h-5 items-center">
        <Dot calendar={hit.calendar} />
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

/* --------------------------------------------------------------- palette */

export function SearchPalette({
  onClose,
  onSelect,
}: {
  onClose: () => void
  onSelect: (event: CalendarEvent) => void
}) {
  const uid = useId()
  const listId = `${uid}-list`
  const phone = useIsMobile()
  const today = useToday()
  // Fixed while open: a row does not flip to "past" under the pointer.
  const [now] = useState(() => Date.now())
  const user = useSessionUser()
  const spaceId = useActiveSpaceId()
  const calendars = useCalendars()
  const reduced = useReducedMotion()

  const [query, setQuery] = useState("")
  const [limit, setLimit] = useState(SEARCH_DEFAULT_LIMIT)
  const [active, setActive] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const dialog = useRef<HTMLDivElement>(null)
  const keyboardMove = useRef(false)
  const lastPointer = useRef<{ x: number; y: number } | null>(null)

  const [recents] = useState(() =>
    user && spaceId ? readRecents(user.id, spaceId) : []
  )

  useEffect(() => {
    input.current?.focus()
  }, [])

  const search = useEventSearch(query, limit)
  const trimmed = query.trim()

  const byId = useMemo(
    () =>
      new Map(
        (calendars.data ?? []).map((calendar) => [calendar.id, calendar])
      ),
    [calendars.data]
  )

  const hits = useMemo(() => {
    if (trimmed === "") {
      // Recents of a calendar that is gone, or hidden now, are skipped.
      return recents.flatMap((recent): Hit[] => {
        const calendar = byId.get(recent.calendarId)
        if (!calendar || calendar.hidden) return []
        const event = recentToEvent(recent)
        return [
          {
            event,
            calendar,
            why: { field: "title", titleRanges: [] },
            upcoming: event.end.getTime() > now,
          },
        ]
      })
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
  }, [trimmed, recents, byId, search.events, search.q, now])

  const canShowAll =
    trimmed !== "" && search.hasMore && limit < SEARCH_MAX_LIMIT
  const rows = useMemo<Row[]>(() => {
    const out: Row[] = hits.map((hit) => ({ kind: "hit", hit }))
    if (canShowAll) out.push({ kind: "more" })
    return out
  }, [hits, canShowAll])
  /** Index of the first past result: the one quiet label goes before it. */
  const pastAt = trimmed === "" ? -1 : hits.findIndex((hit) => !hit.upcoming)

  const current = Math.min(active, Math.max(0, rows.length - 1))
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

  const move = (next: number) => {
    if (rows.length === 0) return
    keyboardMove.current = true
    setActive((next + rows.length) % rows.length)
  }

  const activate = (row: Row | undefined) => {
    if (!row) return
    if (row.kind === "more") setLimit(SEARCH_MAX_LIMIT)
    else onSelect(row.hit.event)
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
    }
  }

  const onDialogKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      if (event.nativeEvent.isComposing) return
      event.preventDefault()
      event.stopPropagation()
      // The first Esc clears the text, the second closes.
      if (query) {
        setQuery("")
        setLimit(SEARCH_DEFAULT_LIMIT)
        setActive(0)
      } else onClose()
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
    // Only real pointer travel counts; rows sliding under a still cursor do not.
    const previous = lastPointer.current
    lastPointer.current = { x: event.clientX, y: event.clientY }
    if (
      !previous ||
      (previous.x === event.clientX && previous.y === event.clientY)
    ) {
      return
    }
    setActive((value) => (value === index ? value : index))
  }

  const failed = trimmed !== "" && search.isError && hits.length === 0
  // Hits are matched to their calendars: none can show before those load.
  const empty =
    trimmed !== "" && search.settled && calendars.isSuccess && hits.length === 0
  const slow = useHeldFor(trimmed !== "" && search.loading, SLOW_MS)
  const showTail =
    trimmed !== "" &&
    search.hasMore &&
    limit >= SEARCH_MAX_LIMIT &&
    hits.length > 0
  const hasBody = rows.length > 0 || failed || empty || slow || showTail

  const inputRow = (
    <div className="flex h-14 shrink-0 items-center gap-3 px-4">
      <IconSearch
        aria-hidden
        className="size-[18px] shrink-0 text-muted-foreground/70"
        stroke={1.75}
      />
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
        aria-label="Pesquisar eventos"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="search"
        maxLength={SEARCH_QUERY_MAX}
        value={query}
        placeholder="Pesquisar eventos"
        onChange={(event) => {
          setQuery(event.target.value)
          setActive(0)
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
            setQuery("")
            setLimit(SEARCH_DEFAULT_LIMIT)
            setActive(0)
            input.current?.focus()
          }}
          className="grid size-6 shrink-0 place-items-center rounded-full text-muted-foreground/70 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        >
          <IconX aria-hidden className="size-3.5" />
        </button>
      )}
      {phone && (
        <button
          type="button"
          onClick={onClose}
          className="h-9 shrink-0 rounded-md px-1 text-[15px] text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Cancelar
        </button>
      )}
    </div>
  )

  const results = (
    <div
      ref={list}
      className={cn(
        "min-h-0 overflow-y-auto overscroll-contain p-1.5",
        phone ? "flex-1" : "max-h-[min(440px,60vh)]"
      )}
      onMouseDown={(event) => event.preventDefault()}
    >
      <div
        id={listId}
        role="listbox"
        aria-label="Resultados"
        className={cn(rows.length === 0 && "hidden")}
      >
        {trimmed === "" && rows.length > 0 && (
          <div
            role="presentation"
            className="px-3 pt-1.5 pb-1 text-xs text-muted-foreground/70"
          >
            Recentes
          </div>
        )}
        {rows.map((row, index) => {
          const id = `${listId}-opt-${index}`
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
                  phone ? "min-h-[52px]" : "h-10",
                  index === current &&
                    "bg-foreground/[0.05] text-foreground dark:bg-foreground/[0.08]"
                )}
              >
                Mostrar todos
              </div>
            )
          }
          return (
            <Fragment key={row.hit.event.id}>
              {index === pastAt && (
                <div
                  role="presentation"
                  className={cn(
                    "px-3 pb-1 text-xs text-muted-foreground/70",
                    index > 0 ? "pt-3" : "pt-1.5"
                  )}
                >
                  Anteriores
                </div>
              )}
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
        })}
      </div>
      {showTail && (
        <p className="px-3 py-2 text-[13px] text-muted-foreground">
          Refine a busca para ver mais
        </p>
      )}
      {empty && (
        <div role="status" className="px-3 py-8 text-center">
          <p className="truncate text-sm text-foreground/85">
            Nada para “{trimmed}”
          </p>
          <p className="mt-1 text-[13px] text-muted-foreground">
            Busque por título, descrição, link ou calendário.
          </p>
        </div>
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
    </div>
  )

  if (phone) {
    return (
      <LazyMotion features={domAnimation} strict>
        <m.div
          role="dialog"
          aria-modal="true"
          data-search-palette=""
          aria-label="Pesquisar eventos"
          ref={dialog}
          onKeyDown={onDialogKeyDown}
          initial={reduced ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22, ease: EASE_DRAWER }}
          className="fixed inset-0 z-50 flex flex-col bg-background pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]"
        >
          <div className="border-b">{inputRow}</div>
          {results}
        </m.div>
      </LazyMotion>
    )
  }

  return (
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
        aria-label="Pesquisar eventos"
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
  )
}
