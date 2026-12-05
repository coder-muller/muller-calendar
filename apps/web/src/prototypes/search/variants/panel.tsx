/* oxlint-disable jsx-a11y/prefer-tag-over-role, jsx-a11y/click-events-have-key-events, jsx-a11y/interactive-supports-focus, jsx-a11y/no-static-element-interactions -- ARIA combobox/listbox pattern: focus stays in the input */
import {
  useCallback,
  useDeferredValue,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react"
import {
  IconCalendarSearch,
  IconClockHour4,
  IconRepeat,
  IconSearch,
  IconX,
} from "@tabler/icons-react"
import { motion, useReducedMotion } from "motion/react"

import { Button } from "@workspace/ui/components/button"
import { cn } from "@workspace/ui/lib/utils"

import { calendarColorStyle } from "@/lib/calendar/colors"

import { Backdrop, startOfDay, useIsPhone } from "../backdrop"
import type { ProtoCalendar, ProtoData } from "../data"
import {
  describeLink,
  formatCount,
  formatDay,
  formatMonth,
  formatTimeRange,
  search,
  type SearchHit,
} from "../engine"
import { Highlight } from "../highlight"

/**
 * "Painel": a persistent side panel to browse and refine, beside the calendar.
 * Arrowing through the agenda scrubs the calendar to each result.
 */

type When = "all" | "upcoming" | "past"

const PAGE = 60
const PEEK_HEIGHT = 148
const SEED_RECENTS = ["padaria", "meet.google", "contabilidade"]
const WHEN_OPTIONS: { value: When; label: string }[] = [
  { value: "all", label: "Todos" },
  { value: "upcoming", label: "Próximos" },
  { value: "past", label: "Anteriores" },
]

const weekdayFmt = new Intl.DateTimeFormat("pt-BR", { weekday: "short" })

/* ---------------------------------------------------------------- browse */

/** Every event that passes the filters, as hits without a text match. */
function browse(
  data: ProtoData,
  { calendarIds, when }: { calendarIds: readonly string[]; when: When }
): SearchHit[] {
  const calendars = new Map(data.calendars.map((c) => [c.id, c]))
  const allowed = calendarIds.length > 0 ? new Set(calendarIds) : null
  const now = data.today.getTime()
  const hits: SearchHit[] = []
  for (const event of data.events) {
    const calendar = calendars.get(event.calendarId)
    if (!calendar) continue
    if (allowed && !allowed.has(calendar.id)) continue
    const upcoming = event.end.getTime() > now
    if (when === "upcoming" && !upcoming) continue
    if (when === "past" && upcoming) continue
    hits.push({ event, calendar, field: "title", titleRanges: [], upcoming, score: 0 })
  }
  return hits.toSorted((a, b) => {
    if (a.upcoming !== b.upcoming) return a.upcoming ? -1 : 1
    const d = a.event.start.getTime() - b.event.start.getTime()
    return a.upcoming ? d : -d
  })
}

/* ---------------------------------------------------------------- groups */

type DayGroup = { key: string; date: Date; hits: SearchHit[] }
type Section =
  | { kind: "divider"; key: string }
  | { kind: "month"; key: string; label: string; days: DayGroup[] }

function group(hits: SearchHit[]): Section[] {
  const sections: Section[] = []
  let sawPast = false
  let month: Extract<Section, { kind: "month" }> | null = null
  let day: DayGroup | null = null
  for (const hit of hits) {
    if (!hit.upcoming && !sawPast) {
      sawPast = true
      sections.push({ kind: "divider", key: "past" })
      month = null
      day = null
    }
    const date = hit.event.start
    const monthKey = `${hit.upcoming ? "u" : "p"}-${date.getFullYear()}-${date.getMonth()}`
    if (!month || month.key !== monthKey) {
      month = { kind: "month", key: monthKey, label: formatMonth(date), days: [] }
      sections.push(month)
      day = null
    }
    const dayKey = String(startOfDay(date).getTime())
    if (!day || day.key !== dayKey) {
      day = { key: dayKey, date, hits: [] }
      month.days.push(day)
    }
    day.hits.push(hit)
  }
  return sections
}

/* --------------------------------------------------------------- widgets */

function WhenSwitch({ value, onChange }: { value: When; onChange: (v: When) => void }) {
  return (
    <div
      role="radiogroup"
      aria-label="Quando"
      className="inline-flex h-8 items-center gap-0.5 rounded-lg bg-muted p-0.5 text-xs"
    >
      {WHEN_OPTIONS.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          onClick={() => onChange(o.value)}
          className={cn(
            "h-full rounded-md px-2.5 font-medium outline-none transition-colors duration-150 ease-(--ease-out-strong) focus-visible:ring-2 focus-visible:ring-ring",
            o.value === value
              ? "bg-primary text-primary-foreground shadow-xs"
              : "text-muted-foreground hover:text-foreground"
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

/** Horizontally scrolling row with a fade on whichever edge is clipped. */
function FadeRow({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const [edge, setEdge] = useState({ left: false, right: false })
  const measure = useCallback(() => {
    const el = ref.current
    if (!el) return
    const left = el.scrollLeft > 2
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 2
    setEdge((prev) => (prev.left === left && prev.right === right ? prev : { left, right }))
  }, [])
  useEffect(() => {
    const el = ref.current
    if (!el) return undefined
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [measure])
  const mask = `linear-gradient(to right, ${edge.left ? "transparent" : "#000"} 0, #000 28px, #000 calc(100% - 28px), ${edge.right ? "transparent" : "#000"} 100%)`
  return (
    <div
      ref={ref}
      onScroll={measure}
      onWheel={(e) => {
        const el = ref.current
        if (el && el.scrollWidth > el.clientWidth && Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
          el.scrollLeft += e.deltaY
        }
      }}
      className="-my-1 flex gap-1.5 overflow-x-auto overscroll-x-contain py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      style={{ maskImage: mask, WebkitMaskImage: mask }}
    >
      {children}
    </div>
  )
}

function CalendarChip({
  calendar,
  pressed,
  onToggle,
}: {
  calendar: ProtoCalendar
  pressed: boolean
  onToggle: () => void
}) {
  const style = calendarColorStyle(calendar.color)
  return (
    <button
      type="button"
      aria-pressed={pressed}
      title={calendar.name}
      onClick={onToggle}
      className={cn(
        "flex h-8 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium outline-none transition-colors duration-150 ease-(--ease-out-strong) focus-visible:ring-2 focus-visible:ring-ring",
        pressed
          ? "border-foreground/30 bg-muted text-foreground"
          : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
      )}
    >
      <span aria-hidden className={cn("size-2 shrink-0 rounded-full", style.dot)} />
      <span className="max-w-[14ch] truncate">{calendar.name}</span>
    </button>
  )
}

function ResultCard({
  hit,
  active,
  onSelect,
}: {
  hit: SearchHit
  active: boolean
  onSelect: (hit: SearchHit) => void
}) {
  const { event, calendar } = hit
  const style = calendarColorStyle(calendar.color)
  // The matched link first, then one more.
  const uniqueLinks =
    hit.field === "link" && hit.snippet
      ? [...new Set([hit.snippet.text, ...event.links])].slice(0, 2)
      : []
  return (
    <div
      role="option"
      id={`panel-opt-${event.id}`}
      aria-selected={active}
      onClick={() => onSelect(hit)}
      className={cn(
        "relative min-w-0 scroll-mt-10 scroll-mb-2 cursor-pointer overflow-hidden rounded-lg border-l-[3px] bg-card px-3 py-2",
        style.accent,
        active && "ring-2 ring-foreground"
      )}
    >
      <span aria-hidden className={cn("pointer-events-none absolute inset-0", style.soft)} />
      <span
        aria-hidden
        className={cn("pointer-events-none absolute inset-0 bg-muted/70", !active && "hidden")}
      />
      <div className="relative min-w-0">
        <div className="line-clamp-2 text-sm leading-snug font-semibold [overflow-wrap:anywhere]">
          <Highlight text={event.title} ranges={hit.titleRanges} />
        </div>
        <div className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
          <span className="shrink-0 font-mono tabular-nums">{formatTimeRange(event)}</span>
          <span aria-hidden>·</span>
          <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", style.dot)} />
          <span className="min-w-0 shrink-[2] truncate">{calendar.name}</span>
          {event.repeats && (
            <>
              <IconRepeat aria-label="Repete" className="size-3 shrink-0" />
              <span className="min-w-0 shrink truncate">{event.repeats}</span>
            </>
          )}
        </div>
        {hit.field === "description" && hit.snippet && (
          <p className="mt-1 line-clamp-1 text-xs text-muted-foreground [overflow-wrap:anywhere]">
            <Highlight text={hit.snippet.text} ranges={hit.snippet.ranges} />
          </p>
        )}
        {uniqueLinks.length > 0 && (
          <div className="mt-1.5 flex min-w-0 flex-wrap gap-1">
            {uniqueLinks.map((url) => (
              <a
                key={url}
                href={url}
                target="_blank"
                rel="noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="max-w-full truncate rounded-md border bg-card/80 px-1.5 py-0.5 text-[11px] text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
              >
                {describeLink(url).label}
              </a>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

function DayColumn({ date, today }: { date: Date; today: Date }) {
  const isToday = formatDay(date, today) === "Hoje"
  return (
    <div className="flex flex-col items-center pt-1.5 leading-none">
      <span
        className={cn(
          "text-[11px] capitalize",
          isToday ? "font-semibold text-foreground" : "text-muted-foreground"
        )}
      >
        {isToday ? "Hoje" : weekdayFmt.format(date).replace(".", "")}
      </span>
      <span
        className={cn(
          "mt-1 grid h-7 min-w-7 place-items-center rounded-md font-mono text-xl tabular-nums",
          isToday ? "bg-primary px-1 font-semibold text-primary-foreground" : "text-foreground"
        )}
      >
        {date.getDate()}
      </span>
    </div>
  )
}

/* ------------------------------------------------------------------ body */

type BodyProps = {
  data: ProtoData
  phone: boolean
  inputRef: RefObject<HTMLInputElement | null>
  query: string
  onQuery: (q: string) => void
  when: When
  onWhen: (w: When) => void
  calendarIds: string[]
  onToggleCalendar: (id: string) => void
  onClearFilters: () => void
  hits: SearchHit[]
  shown: number
  onMore: () => void
  activeId: string | null
  onSelect: (hit: SearchHit) => void
  onKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => void
  onClose: () => void
  recents: string[]
  onRecent: (q: string) => void
  searching: boolean
  filtersActive: boolean
}

function PanelBody(p: BodyProps) {
  const listId = useId()
  const noEvents = p.data.events.length === 0
  const visible = useMemo(() => p.hits.slice(0, p.shown), [p.hits, p.shown])
  const sections = useMemo(() => group(visible), [visible])
  const calendarMap = useMemo(() => new Map(p.data.calendars.map((c) => [c.id, c])), [p.data.calendars])
  const hasResults = p.hits.length > 0

  // Keep the active card in view without any animation.
  useEffect(() => {
    if (!p.activeId) return
    document.getElementById(`panel-opt-${p.activeId}`)?.scrollIntoView({ block: "nearest" })
  }, [p.activeId])

  const parts: string[] = []
  if (p.when !== "all") parts.push(p.when === "upcoming" ? "Próximos" : "Anteriores")
  if (p.calendarIds.length > 0) {
    parts.push(
      p.calendarIds.length <= 2
        ? p.calendarIds.map((id) => calendarMap.get(id)?.name ?? "").join(", ")
        : `${p.calendarIds.length} calendários`
    )
  }

  const trimmed = p.query.trim()
  const listing = trimmed.length > 0 || p.filtersActive

  return (
    <>
      <div className="flex shrink-0 items-center gap-1 px-3 pt-3 pb-2">
        <div className="relative min-w-0 flex-1 rounded-lg border bg-background transition-shadow duration-150 focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/30">
          <IconSearch
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <input
            ref={p.inputRef}
            value={p.query}
            onChange={(e) => p.onQuery(e.target.value)}
            onKeyDown={p.onKeyDown}
            role="combobox"
            aria-label="Pesquisar eventos"
            aria-expanded={hasResults}
            aria-controls={hasResults ? listId : undefined}
            aria-activedescendant={p.activeId ? `panel-opt-${p.activeId}` : undefined}
            aria-autocomplete="list"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="search"
            placeholder="Título, descrição, link ou calendário"
            className={cn(
              "h-11 w-full min-w-0 bg-transparent pr-10 pl-9 outline-none placeholder:text-muted-foreground",
              p.phone ? "text-base" : "text-sm"
            )}
          />
          {p.query && (
            <button
              type="button"
              aria-label="Limpar pesquisa"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                p.onQuery("")
                p.inputRef.current?.focus()
              }}
              className="absolute top-1/2 right-1.5 grid size-7 -translate-y-1/2 place-items-center rounded-md text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
            >
              <IconX className="size-3.5" aria-hidden />
            </button>
          )}
        </div>
        <Button
          variant="ghost"
          aria-label="Fechar pesquisa"
          title="Fechar (Esc)"
          onClick={p.onClose}
          className="h-11 w-9 shrink-0 px-0 text-muted-foreground"
        >
          <IconX aria-hidden />
        </Button>
      </div>

      {!noEvents && (
        <div className="flex shrink-0 flex-col gap-2 px-3 pb-2">
          <div className="flex min-w-0 items-center justify-between gap-2">
            <WhenSwitch value={p.when} onChange={p.onWhen} />
            {p.filtersActive && (
              <button
                type="button"
                onClick={p.onClearFilters}
                className="shrink-0 rounded-md px-1.5 py-1 text-xs font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
              >
                Limpar filtros
              </button>
            )}
          </div>
          <FadeRow>
            {p.data.calendars.map((c) => (
              <CalendarChip
                key={c.id}
                calendar={c}
                pressed={p.calendarIds.includes(c.id)}
                onToggle={() => p.onToggleCalendar(c.id)}
              />
            ))}
          </FadeRow>
        </div>
      )}

      <div className="min-h-0 flex-1 border-t">
        {noEvents ? (
          <Empty
            icon={<IconCalendarSearch className="size-5" aria-hidden />}
            title="Ainda não há eventos neste espaço"
            hint="Quando você criar eventos, eles aparecem aqui, prontos para pesquisar."
          />
        ) : !listing ? (
          <div className="h-full overflow-y-auto px-4 py-4">
            <div className="text-xs font-medium text-muted-foreground">Pesquisas recentes</div>
            <ul className="mt-1.5 flex flex-col">
              {p.recents.map((r) => (
                <li key={r}>
                  <button
                    type="button"
                    onClick={() => p.onRecent(r)}
                    className="flex h-9 w-full min-w-0 items-center gap-2.5 rounded-lg px-2 text-left text-sm outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <IconClockHour4 aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                    <span className="truncate">{r}</span>
                  </button>
                </li>
              ))}
            </ul>
            <p className="mt-5 px-2 text-xs leading-relaxed text-muted-foreground">
              {p.phone
                ? "Toque em um resultado para ver o evento no calendário."
                : "Use ↑ ↓ para percorrer os resultados: o calendário acompanha."}
            </p>
          </div>
        ) : !hasResults ? (
          p.searching ? (
            <div className="h-full" aria-hidden />
          ) : (
            <Empty
              icon={<IconSearch className="size-5" aria-hidden />}
              title={trimmed ? `Nada encontrado para “${trimmed}”` : "Nenhum evento com esses filtros"}
              hint={trimmed ? "Tente outra palavra ou limpe os filtros." : "Tente outros filtros."}
              {...(p.filtersActive
                ? {
                    action: (
                      <Button variant="outline" size="sm" onClick={p.onClearFilters}>
                        Limpar filtros
                      </Button>
                    ),
                  }
                : {})}
            />
          )
        ) : (
          <div className="flex h-full min-h-0 flex-col">
            <div
              aria-live="polite"
              className="flex min-w-0 shrink-0 items-center gap-1.5 px-4 pt-2 pb-1 text-xs text-muted-foreground"
            >
              <span className="truncate">
                {formatCount(p.hits.length)}
                {parts.length > 0 && ` · ${parts.join(" · ")}`}
              </span>
            </div>
            <div
              id={listId}
              role="listbox"
              aria-label="Resultados"
              onMouseDown={(e) => {
                if (e.target instanceof Element && e.target.closest('[role="option"]')) e.preventDefault()
              }}
              className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-[calc(1rem+env(safe-area-inset-bottom))]"
            >
              {sections.map((s) =>
                s.kind === "divider" ? (
                  <div
                    key={s.key}
                    role="presentation"
                    className="flex items-center gap-3 pt-5 pb-1 text-xs font-medium text-muted-foreground"
                  >
                    <span>Anteriores</span>
                    <span aria-hidden className="h-px flex-1 bg-border" />
                  </div>
                ) : (
                  <div key={s.key} role="presentation">
                    <div
                      role="presentation"
                      className="sticky top-0 z-10 -mx-4 bg-card px-4 pt-3 pb-1.5 text-[13px] font-semibold"
                    >
                      {s.label}
                    </div>
                    {s.days.map((d) => (
                      <div
                        key={d.key}
                        role="presentation"
                        className="grid grid-cols-[2.75rem_minmax(0,1fr)] gap-x-3 py-1.5"
                      >
                        <DayColumn date={d.date} today={p.data.today} />
                        <div role="presentation" className="flex min-w-0 flex-col gap-1.5">
                          {d.hits.map((hit) => (
                            <ResultCard
                              key={hit.event.id}
                              hit={hit}
                              active={hit.event.id === p.activeId}
                              onSelect={p.onSelect}
                            />
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )
              )}
              {p.hits.length > p.shown && (
                <div className="flex justify-center pt-3">
                  <Button variant="outline" size="sm" onClick={p.onMore}>
                    Mostrar mais ({Math.min(PAGE, p.hits.length - p.shown)})
                  </Button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </>
  )
}

function Empty({
  icon,
  title,
  hint,
  action,
}: {
  icon: ReactNode
  title: string
  hint: string
  action?: ReactNode
}) {
  return (
    <div className="grid h-full place-items-center overflow-y-auto px-8 py-10 text-center">
      <div className="flex min-w-0 max-w-full flex-col items-center gap-1.5">
        <span className="mb-1.5 grid size-10 place-items-center rounded-lg bg-muted text-muted-foreground">
          {icon}
        </span>
        <p className="max-w-full text-sm font-medium [overflow-wrap:anywhere]">{title}</p>
        <p className="text-xs text-muted-foreground">{hint}</p>
        {action && <div className="mt-2">{action}</div>}
      </div>
    </div>
  )
}

/* --------------------------------------------------------------- variant */

export function PanelVariant({ data }: { data: ProtoData }) {
  const phone = useIsPhone()
  const reduced = useReducedMotion()
  const [open, setOpen] = useState(false)
  const [peek, setPeek] = useState(false)
  const [query, setQuery] = useState("")
  const [when, setWhen] = useState<When>("all")
  const [calendarIds, setCalendarIds] = useState<string[]>([])
  const [recents, setRecents] = useState(SEED_RECENTS)
  const [weekOf, setWeekOf] = useState(data.today)
  const [focusId, setFocusId] = useState<string | null>(null)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [limit, setLimit] = useState({ sig: "", n: PAGE })
  const inputRef = useRef<HTMLInputElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)

  const deferred = useDeferredValue(query)
  const filtersActive = when !== "all" || calendarIds.length > 0
  const calSig = calendarIds.join(",")
  const sig = `${deferred}|${when}|${calSig}`
  const shown = limit.sig === sig ? limit.n : PAGE

  const hits = useMemo(() => {
    const opts = { calendarIds: calSig ? calSig.split(",") : [], when }
    if (deferred.trim()) return search(data, deferred, opts)
    if (filtersActive) return browse(data, opts)
    return []
  }, [data, deferred, calSig, when, filtersActive])

  const listing = query.trim().length > 0 || filtersActive
  const matchIds = useMemo(
    () => (open && listing ? new Set(hits.map((h) => h.event.id)) : null),
    [open, listing, hits]
  )
  const activeIndex = activeId ? hits.findIndex((h) => h.event.id === activeId) : -1

  /* drawer lifecycle (phone) */
  const [drawerMounted, setDrawerMounted] = useState(false)
  const [drawerIn, setDrawerIn] = useState(false)
  useEffect(() => {
    if (!phone) return undefined
    if (open) {
      // oxlint-disable-next-line react/set-state-in-effect
      setDrawerMounted(true)
      let id = requestAnimationFrame(() => {
        id = requestAnimationFrame(() => setDrawerIn(true))
      })
      return () => cancelAnimationFrame(id)
    }
    setDrawerIn(false)
    const t = setTimeout(() => setDrawerMounted(false), 340)
    return () => clearTimeout(t)
  }, [open, phone])

  const ready = open && (phone ? drawerMounted : true)
  useEffect(() => {
    if (ready) inputRef.current?.focus({ preventScroll: true })
  }, [ready])

  const openPanel = useCallback(() => {
    setPeek(false)
    setOpen(true)
    // Already open (e.g. "/" again): just refocus.
    inputRef.current?.focus({ preventScroll: true })
  }, [])
  const closePanel = useCallback(() => {
    setOpen(false)
    setPeek(false)
    setFocusId(null)
    setActiveId(null)
    triggerRef.current?.focus({ preventScroll: true })
  }, [])

  /* global keys */
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault()
        if (open) closePanel()
        else openPanel()
        return
      }
      const t = e.target instanceof HTMLElement ? e.target : null
      const typing = !!t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)
      if (e.key === "/" && !typing && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault()
        openPanel()
        return
      }
      if (e.key === "Escape" && open) {
        const focused = document.activeElement === inputRef.current
        if (focused || query === "") {
          e.preventDefault()
          closePanel()
        }
      }
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [open, query, openPanel, closePanel])

  /* actions */
  const remember = useCallback((q: string) => {
    const text = q.trim()
    if (!text) return
    setRecents((prev) =>
      [text, ...prev.filter((r) => r.toLowerCase() !== text.toLowerCase())].slice(0, 5)
    )
  }, [])

  const goTo = useCallback((hit: SearchHit) => {
    setWeekOf(hit.event.start)
    setFocusId(hit.event.id)
    setActiveId(hit.event.id)
  }, [])

  const choose = useCallback(
    (hit: SearchHit) => {
      goTo(hit)
      remember(query)
      if (phone) {
        setPeek(true)
        inputRef.current?.blur()
      }
    },
    [goTo, remember, query, phone]
  )

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (hits.length === 0) return
      e.preventDefault()
      const next =
        e.key === "ArrowDown"
          ? Math.min(hits.length - 1, activeIndex + 1)
          : Math.max(0, activeIndex === -1 ? 0 : activeIndex - 1)
      if (next >= shown) setLimit({ sig, n: shown + PAGE })
      const target = hits[next]
      if (target) goTo(target)
    } else if (e.key === "Enter") {
      e.preventDefault()
      const hit = hits[activeIndex] ?? hits[0]
      if (hit) choose(hit)
      else remember(query)
    }
  }

  const toggleCalendar = (id: string) =>
    setCalendarIds((prev) => (prev.includes(id) ? prev.filter((c) => c !== id) : [...prev, id]))
  const clearFilters = () => {
    setWhen("all")
    setCalendarIds([])
  }
  const onRecent = (q: string) => {
    setQuery(q)
    inputRef.current?.focus()
  }

  const body = (
    <PanelBody
      data={data}
      phone={phone}
      inputRef={inputRef}
      query={query}
      onQuery={setQuery}
      when={when}
      onWhen={setWhen}
      calendarIds={calendarIds}
      onToggleCalendar={toggleCalendar}
      onClearFilters={clearFilters}
      hits={hits}
      shown={shown}
      onMore={() => setLimit({ sig, n: shown + PAGE })}
      activeId={activeIndex === -1 ? null : activeId}
      onSelect={choose}
      onKeyDown={onKeyDown}
      onClose={closePanel}
      recents={recents}
      onRecent={onRecent}
      searching={query !== deferred}
      filtersActive={filtersActive}
    />
  )

  const trigger = (
    <Button
      ref={triggerRef}
      variant="ghost"
      aria-label="Pesquisar eventos"
      aria-expanded={open}
      title="Pesquisar (⌘K)"
      onClick={() => (open ? closePanel() : openPanel())}
      className="h-11 w-9 shrink-0 px-0 text-muted-foreground"
    >
      <IconSearch aria-hidden />
    </Button>
  )

  const aside =
    !phone && open ? (
      <motion.aside
        role="complementary"
        aria-label="Pesquisa"
        initial={{ opacity: 0, x: reduced ? 0 : 24 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ duration: 0.24, ease: [0.23, 1, 0.32, 1] }}
        className="flex w-[400px] shrink-0 flex-col border-l bg-card"
      >
        {body}
      </motion.aside>
    ) : undefined

  const activeHit = hits[activeIndex] ?? data.events
    .filter((e) => e.id === activeId)
    .map((event) => ({ event, calendar: data.calendars.find((c) => c.id === event.calendarId)! }))[0]

  const drawer =
    phone && drawerMounted ? (
      <>
        <div
          aria-hidden
          onClick={closePanel}
          className={cn(
            "fixed inset-0 z-50 bg-black/30 transition-opacity duration-300 ease-(--ease-drawer)",
            drawerIn && !peek ? "opacity-100" : "pointer-events-none opacity-0"
          )}
        />
        <div
          role="dialog"
          aria-label="Pesquisar eventos"
          data-in={drawerIn}
          className="fixed inset-x-0 bottom-0 z-50 flex flex-col overflow-hidden rounded-t-2xl bg-card shadow-[0_-8px_32px_rgb(0_0_0/0.18)] transition-[transform,opacity] duration-[320ms] ease-(--ease-drawer) motion-reduce:transition-opacity motion-reduce:duration-150 motion-reduce:data-[in=false]:opacity-0"
          style={{
            top: "calc(env(safe-area-inset-top) + 48px)",
            transform: !drawerIn
              ? "translateY(100%)"
              : peek
                ? `translateY(calc(100% - ${PEEK_HEIGHT}px))`
                : "translateY(0)",
          }}
        >
          <div
            className="grid h-6 shrink-0 place-items-center"
            onClick={peek ? () => setPeek(false) : undefined}
          >
            <span aria-hidden className="h-1 w-9 rounded-full bg-muted-foreground/30" />
          </div>
          {peek && (
            <div className="absolute inset-x-0 top-6 flex flex-col gap-2.5 px-4">
              <button
                type="button"
                onClick={() => setPeek(false)}
                className="flex min-w-0 flex-col rounded-lg text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="truncate text-sm font-semibold">
                  {activeHit?.event.title ?? "Evento"}
                </span>
                {activeHit && (
                  <span className="truncate font-mono text-xs text-muted-foreground tabular-nums">
                    {formatDay(activeHit.event.start, data.today)} · {formatTimeRange(activeHit.event)}
                  </span>
                )}
              </button>
              <Button variant="outline" className="h-10 w-full" onClick={() => setPeek(false)}>
                Ver todos os resultados
              </Button>
            </div>
          )}
          <div
            inert={peek}
            className={cn(
              "flex min-h-0 flex-1 flex-col transition-opacity duration-200 ease-(--ease-out-strong)",
              peek && "opacity-0"
            )}
          >
            {body}
          </div>
        </div>
      </>
    ) : null

  return (
    <Backdrop
      data={data}
      weekOf={weekOf}
      onWeekChange={setWeekOf}
      matchIds={matchIds}
      focusId={open ? focusId : null}
      onEventClick={(event) => {
        if (!open) return
        setFocusId(event.id)
        setActiveId(event.id)
      }}
      toolbarSlot={trigger}
      aside={aside}
    >
      {drawer}
    </Backdrop>
  )
}
