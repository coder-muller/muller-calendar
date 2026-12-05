/* oxlint-disable jsx-a11y/click-events-have-key-events, jsx-a11y/interactive-supports-focus, jsx-a11y/prefer-tag-over-role, jsx-a11y/no-static-element-interactions, jsx-a11y/no-noninteractive-element-interactions --
   ARIA combobox pattern: focus stays on the input, which owns every key (arrows, Enter, Esc);
   options are pointer targets only, and the dialog is a modal layer built by hand. */
import {
  useCallback,
  useDeferredValue,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react"
import { IconSearch, IconX } from "@tabler/icons-react"
import { motion, useReducedMotion } from "motion/react"

import { cn } from "@workspace/ui/lib/utils"

import { calendarColorStyle } from "@/lib/calendar/colors"
import { primaryMeetingLink } from "@/lib/calendar/links"

import { Backdrop, useIsPhone } from "../backdrop"
import type { ProtoData, ProtoEvent } from "../data"
import { describeLink, formatDay, formatTimeRange, search, type SearchHit } from "../engine"
import { Highlight } from "../highlight"

/**
 * Round 2 of "Paleta": the same keyboard-first palette with everything that
 * is not the answer taken out (no footer of keys, no buttons, no grey marker,
 * no group headings, no count). The rounds differ on one axis only: where the
 * selected event's detail shows.
 *   none   → the list is everything; detail lives in the calendar.
 *   side   → a quiet preview beside the list.
 *   inline → the selected row unfolds in place.
 * No open/close motion on desktop (opened many times a day); the phone sheet
 * rises once.
 */

type Detail = "none" | "side" | "inline"

const PAGE = 50
const RECENTS = 4

const IS_MAC =
  typeof navigator !== "undefined" &&
  /mac|iphone|ipad/i.test(
    (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform ??
      navigator.platform
  )
const MOD = IS_MAC ? "⌘" : "Ctrl "

type Row = { kind: "hit"; hit: SearchHit } | { kind: "more"; total: number }

function join(hit: SearchHit | null) {
  const link = hit?.upcoming ? primaryMeetingLink(hit.event.links) : undefined
  if (link) window.open(link, "_blank", "noreferrer")
}

function isTyping(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false
  return /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.isContentEditable
}

/** Short day for the right edge of a row: "Hoje", "ter., 8 dez.". */
function shortDay(date: Date, today: Date) {
  return formatDay(date, today).replace(/ de /g, " ")
}

function plainHit(event: ProtoEvent, data: ProtoData): SearchHit | null {
  const calendar = data.calendars.find((c) => c.id === event.calendarId)
  if (!calendar) return null
  return {
    event,
    calendar,
    field: "title",
    titleRanges: [],
    upcoming: event.end.getTime() > data.today.getTime(),
    score: 0,
  }
}

/* ------------------------------------------------------------------ rows */

function Dot({ hit }: { hit: SearchHit }) {
  return (
    <span
      aria-hidden
      className={cn("size-1.5 shrink-0 rounded-full", calendarColorStyle(hit.calendar.color).dot)}
    />
  )
}

/** Why it matched, when the title does not say it: one quiet line. */
function Why({ hit }: { hit: SearchHit }) {
  if (hit.field === "title") return null
  const text =
    hit.field === "calendar"
      ? hit.calendar.name
      : hit.field === "link" && hit.snippet
        ? hit.snippet.text.replace(/^https?:\/\/(www\.)?/, "")
        : (hit.snippet?.text ?? "")
  const shift = hit.field === "link" && hit.snippet ? hit.snippet.text.length - text.length : 0
  const ranges =
    hit.field === "calendar"
      ? []
      : (hit.snippet?.ranges ?? [])
          .map(([s, e]) => [s - shift, e - shift] as const)
          .filter(([s]) => s >= 0)
  return (
    <span className="block truncate text-xs leading-4 text-muted-foreground">
      <Highlight tone="weight" text={text} ranges={ranges} />
    </span>
  )
}

function ResultRow({
  id,
  hit,
  active,
  detail,
  today,
  phone,
  onPointerMove,
  onSelect,
}: {
  id: string
  hit: SearchHit
  active: boolean
  detail: Detail
  today: Date
  phone: boolean
  onPointerMove: (e: React.PointerEvent) => void
  onSelect: () => void
}) {
  // Joining only makes sense for a meeting still ahead.
  const meeting = hit.upcoming ? primaryMeetingLink(hit.event.links) : undefined
  const unfolded = detail === "inline" && active && !phone
  const showWhy = hit.field !== "title" && (detail !== "inline" || unfolded || phone)
  return (
    <div
      id={id}
      role="option"
      aria-selected={active}
      onPointerMove={onPointerMove}
      onClick={onSelect}
      className={cn(
        "flex cursor-default gap-3 rounded-[8px] px-3",
        phone ? "min-h-[52px] items-center py-2" : showWhy || unfolded ? "items-start py-2" : "h-10 items-center",
        active && "bg-foreground/[0.05] dark:bg-foreground/[0.08]"
      )}
    >
      <span className={cn("flex h-5 items-center", (showWhy || unfolded) && !phone && "h-5")}>
        <Dot hit={hit} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm leading-5 text-foreground/85">
          <Highlight tone="weight" text={hit.event.title} ranges={hit.titleRanges} />
        </span>
        {unfolded && (
          <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs leading-4 text-muted-foreground">
            <span className="shrink-0 font-mono tabular-nums">{formatTimeRange(hit.event)}</span>
            <span aria-hidden className="shrink-0 opacity-50">
              ·
            </span>
            <span className="min-w-0 truncate">{hit.calendar.name}</span>
          </span>
        )}
        {showWhy && <span className="mt-0.5 block"><Why hit={hit} /></span>}
      </span>
      <span className="flex h-5 shrink-0 items-center gap-2 text-[13px] whitespace-nowrap text-muted-foreground tabular-nums">
        {active && meeting && !phone && detail !== "side" ? (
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

/* --------------------------------------------------------------- preview */

function Preview({ hit, today }: { hit: SearchHit | null; today: Date }) {
  if (!hit) return null
  const { event, calendar } = hit
  const meeting = hit.upcoming ? primaryMeetingLink(event.links) : undefined
  const description = event.description?.trim()
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pt-5 pb-3">
        <h3 className="line-clamp-3 font-display text-[15px] leading-snug font-semibold tracking-tight [overflow-wrap:anywhere]">
          {event.title}
        </h3>
        <p className="mt-1.5 text-[13px] text-muted-foreground first-letter:uppercase">
          {formatDay(event.start, today)}
          <span className="mx-1.5 opacity-50">·</span>
          <span className="font-mono text-xs tabular-nums">{formatTimeRange(event)}</span>
        </p>
        <p className="mt-1 flex min-w-0 items-center gap-2 text-[13px] text-muted-foreground">
          <Dot hit={hit} />
          <span className="truncate">{calendar.name}</span>
          {event.repeats && (
            <>
              <span className="opacity-50">·</span>
              <span className="truncate">{event.repeats}</span>
            </>
          )}
        </p>
        {description && (
          <p className="mt-4 line-clamp-5 text-[13px] leading-5 text-foreground/75 [overflow-wrap:anywhere]">
            {description}
          </p>
        )}
        {event.links.length > 0 && (
          <p className="mt-4 flex flex-wrap gap-x-3 gap-y-1 text-[13px]">
            {event.links.map((url) => {
              const d = describeLink(url)
              return (
                <a
                  key={url}
                  href={url}
                  target="_blank"
                  rel="noreferrer"
                  className="max-w-full truncate text-foreground/75 underline decoration-foreground/20 underline-offset-[3px] outline-none hover:text-foreground hover:decoration-foreground/50 focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {d.kind === "link" ? d.host || url : d.label}
                </a>
              )
            })}
          </p>
        )}
      </div>
      <p className="shrink-0 px-5 pb-4 text-xs text-muted-foreground/80">
        ↵ Abrir{meeting && <span className="ml-3">{MOD}↵ Entrar na reunião</span>}
      </p>
    </div>
  )
}

/* --------------------------------------------------------------- palette */

function Palette({
  data,
  detail,
  phone,
  recents,
  onClose,
  onOpenEvent,
}: {
  data: ProtoData
  detail: Detail
  phone: boolean
  recents: string[]
  onClose: () => void
  onOpenEvent: (event: ProtoEvent) => void
}) {
  const uid = useId()
  const listId = `${uid}-list`
  const [query, setQuery] = useState("")
  const deferred = useDeferredValue(query)
  const [active, setActive] = useState(0)
  const [expanded, setExpanded] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const dialog = useRef<HTMLDivElement>(null)
  const keyboardMove = useRef(false)
  const lastPointer = useRef<{ x: number; y: number } | null>(null)
  const reduced = useReducedMotion()

  useEffect(() => {
    input.current?.focus()
  }, [])

  const trimmed = deferred.trim()
  const hits = useMemo(() => (trimmed ? search(data, trimmed) : []), [data, trimmed])

  /** Upcoming first, unlabelled; past ones after one quiet label. */
  const { rows, pastAt } = useMemo((): { rows: Row[]; pastAt: number } => {
    if (!trimmed) {
      const byId = new Map(data.events.map((e) => [e.id, e]))
      const recent = recents.flatMap((id) => {
        const event = byId.get(id)
        const hit = event && plainHit(event, data)
        return hit ? [{ kind: "hit" as const, hit }] : []
      })
      return { rows: recent, pastAt: -1 }
    }
    const shown = expanded ? hits : hits.slice(0, PAGE)
    const out: Row[] = shown.map((hit) => ({ kind: "hit", hit }))
    if (!expanded && hits.length > PAGE) out.push({ kind: "more", total: hits.length })
    return { rows: out, pastAt: shown.findIndex((h) => !h.upcoming) }
  }, [data, trimmed, hits, recents, expanded])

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
    document.getElementById(`${listId}-opt-${current}`)?.scrollIntoView({ block: "nearest" })
  }, [current, listId])

  const move = (next: number) => {
    if (rows.length === 0) return
    keyboardMove.current = true
    setActive((next + rows.length) % rows.length)
  }

  const activate = (row: Row | undefined) => {
    if (!row) return
    if (row.kind === "more") setExpanded(true)
    else onOpenEvent(row.hit.event)
  }

  const onInputKeyDown = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return
    if (e.key === "ArrowDown" || (e.ctrlKey && e.key === "n")) {
      e.preventDefault()
      move(current + 1)
    } else if (e.key === "ArrowUp" || (e.ctrlKey && e.key === "p")) {
      e.preventDefault()
      move(current - 1)
    } else if (e.key === "Enter") {
      e.preventDefault()
      if (e.metaKey || e.ctrlKey) join(activeHit)
      else activate(currentRow)
    }
  }

  const onDialogKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") {
      e.preventDefault()
      e.stopPropagation()
      // First Esc clears the text, the second closes (Raycast).
      if (query) {
        setQuery("")
        setActive(0)
      } else onClose()
      return
    }
    if (e.key !== "Tab" || !dialog.current) return
    const focusables = Array.from(dialog.current.querySelectorAll<HTMLElement>("input, button, a[href]"))
    const first = focusables[0]
    const last = focusables.at(-1)
    if (!first || !last) return
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault()
      last.focus()
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault()
      first.focus()
    }
  }

  const hover = (index: number) => (e: React.PointerEvent) => {
    // Only real pointer travel counts; rows sliding under a still cursor do not.
    const prev = lastPointer.current
    lastPointer.current = { x: e.clientX, y: e.clientY }
    if (!prev || (prev.x === e.clientX && prev.y === e.clientY)) return
    setActive((a) => (a === index ? a : index))
  }

  const noResults = trimmed !== "" && hits.length === 0
  const hasBody = rows.length > 0 || noResults
  const withPreview = detail === "side" && !phone && activeHit !== null

  const inputRow = (
    <div className="flex h-14 shrink-0 items-center gap-3 px-4">
      <IconSearch aria-hidden className="size-[18px] shrink-0 text-muted-foreground/70" stroke={1.75} />
      <input
        ref={input}
        type="text"
        role="combobox"
        aria-expanded={rows.length > 0}
        aria-controls={listId}
        aria-activedescendant={rows.length > 0 ? `${listId}-opt-${current}` : undefined}
        aria-autocomplete="list"
        aria-label="Pesquisar eventos"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="search"
        value={query}
        placeholder="Pesquisar eventos"
        onChange={(e) => {
          setQuery(e.target.value)
          setActive(0)
          setExpanded(false)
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
        phone || withPreview ? "flex-1" : "max-h-[min(440px,60vh)]"
      )}
      onMouseDown={(e) => e.preventDefault()}
    >
      <div id={listId} role="listbox" aria-label="Resultados" className={cn(rows.length === 0 && "hidden")}>
        {!trimmed && rows.length > 0 && (
          <div className="px-3 pt-1.5 pb-1 text-xs text-muted-foreground/70">Recentes</div>
        )}
        {rows.map((row, index) => {
          const id = `${listId}-opt-${index}`
          const label =
            index === pastAt ? (
              <div
                key="past-label"
                role="presentation"
                className={cn("px-3 pb-1 text-xs text-muted-foreground/70", index > 0 ? "pt-3" : "pt-1.5")}
              >
                Anteriores
              </div>
            ) : null
          if (row.kind === "more") {
            return (
              <div
                key="more"
                id={id}
                role="option"
                aria-selected={index === current}
                onPointerMove={hover(index)}
                onClick={() => setExpanded(true)}
                className={cn(
                  "flex h-10 cursor-default items-center rounded-[8px] px-3 text-[13px] text-muted-foreground",
                  index === current && "bg-foreground/[0.05] text-foreground dark:bg-foreground/[0.08]"
                )}
              >
                Mostrar todos ({row.total.toLocaleString("pt-BR")})
              </div>
            )
          }
          return [
            label,
            <ResultRow
              key={row.hit.event.id}
              id={id}
              hit={row.hit}
              active={index === current}
              detail={detail}
              today={data.today}
              phone={phone}
              onPointerMove={hover(index)}
              onSelect={() => onOpenEvent(row.hit.event)}
            />,
          ]
        })}
      </div>
      {noResults && (
        <div className="px-3 py-8 text-center">
          <p className="truncate text-sm text-foreground/85">
            {data.events.length === 0 ? "Ainda não há eventos neste espaço" : `Nada para “${trimmed}”`}
          </p>
          {data.events.length > 0 && (
            <p className="mt-1 text-[13px] text-muted-foreground">
              Busque por título, descrição, link ou calendário.
            </p>
          )}
        </div>
      )}
    </div>
  )

  if (phone) {
    return (
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-label="Pesquisar eventos"
        ref={dialog}
        onKeyDown={onDialogKeyDown}
        initial={reduced ? false : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22, ease: [0.32, 0.72, 0, 1] }}
        className="fixed inset-0 z-50 flex flex-col bg-background pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]"
      >
        <div className="border-b">{inputRow}</div>
        {results}
      </motion.div>
    )
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/[0.06] dark:bg-black/45"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-label="Pesquisar eventos"
        onKeyDown={onDialogKeyDown}
        className={cn(
          "fixed top-[14vh] left-1/2 flex -translate-x-1/2 flex-col overflow-hidden rounded-[14px] bg-popover text-popover-foreground",
          "shadow-[0_0_0_1px_oklch(0_0_0/0.07),0_2px_4px_oklch(0_0_0/0.03),0_16px_40px_-12px_oklch(0_0_0/0.18),0_40px_100px_-32px_oklch(0_0_0/0.22)]",
          "dark:shadow-[0_0_0_1px_oklch(1_0_0/0.09),0_16px_40px_-12px_oklch(0_0_0/0.6),0_40px_100px_-32px_oklch(0_0_0/0.7)]",
          detail === "side" ? "w-[min(720px,calc(100vw-32px))]" : "w-[min(600px,calc(100vw-32px))]"
        )}
      >
        {inputRow}
        {hasBody && (
          <div
            className={cn(
              "flex min-h-0 border-t border-border/70",
              withPreview && "h-[min(400px,60vh)]"
            )}
          >
            <div className="flex min-w-0 flex-1 flex-col">{results}</div>
            {withPreview && (
              <div className="flex w-[260px] shrink-0 flex-col bg-muted/40 dark:bg-muted/25">
                <Preview key={activeHit.event.id} hit={activeHit} today={data.today} />
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

/* --------------------------------------------------------------- variant */

function RefinedPalette({ data, detail }: { data: ProtoData; detail: Detail }) {
  const phone = useIsPhone()
  const [weekOf, setWeekOf] = useState(data.today)
  const [focusId, setFocusId] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  // Seeded so "Recentes" shows on first open, as it would after a day of use.
  const [recents, setRecents] = useState<string[]>(() =>
    ["Revisão de design: busca global", "Kickoff Padaria Bom Grão", "Fechamento do mês"]
      .map((title) => data.events.find((e) => e.title === title)?.id)
      .filter((id): id is string => id !== undefined)
  )
  const trigger = useRef<HTMLButtonElement>(null)
  const wasOpen = useRef(false)

  const close = useCallback(() => setOpen(false), [])

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault()
        setOpen((o) => !o)
        return
      }
      if (e.key === "/" && !e.metaKey && !e.ctrlKey && !e.altKey && !isTyping(e.target)) {
        e.preventDefault()
        setOpen(true)
      }
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [])

  useEffect(() => {
    if (wasOpen.current && !open) trigger.current?.focus({ preventScroll: true })
    wasOpen.current = open
  }, [open])

  // The spotlight lasts ~2.5s or until the next interaction.
  useEffect(() => {
    if (!focusId) return undefined
    const clear = () => setFocusId(null)
    const timer = window.setTimeout(clear, 2500)
    const arm = window.setTimeout(() => {
      document.addEventListener("pointerdown", clear, true)
      document.addEventListener("keydown", clear, true)
    }, 400)
    return () => {
      window.clearTimeout(timer)
      window.clearTimeout(arm)
      document.removeEventListener("pointerdown", clear, true)
      document.removeEventListener("keydown", clear, true)
    }
  }, [focusId])

  const openEvent = useCallback((event: ProtoEvent) => {
    setOpen(false)
    setRecents((r) => [event.id, ...r.filter((id) => id !== event.id)].slice(0, RECENTS))
    setWeekOf(event.start)
    setFocusId(null)
    requestAnimationFrame(() => setFocusId(event.id))
  }, [])

  const triggerButton = phone ? (
    <button
      ref={trigger}
      type="button"
      aria-label="Pesquisar eventos"
      aria-haspopup="dialog"
      onClick={() => setOpen(true)}
      className="grid size-10 shrink-0 place-items-center rounded-lg text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
    >
      <IconSearch aria-hidden className="size-5" stroke={1.75} />
    </button>
  ) : (
    <button
      ref={trigger}
      type="button"
      aria-haspopup="dialog"
      aria-keyshortcuts={IS_MAC ? "Meta+K" : "Control+K"}
      onClick={() => setOpen(true)}
      className="flex h-8 w-full max-w-[260px] items-center gap-2 rounded-lg bg-muted/70 px-2.5 text-[13px] text-muted-foreground outline-none transition-colors duration-150 hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
    >
      <IconSearch aria-hidden className="size-4 shrink-0" stroke={1.75} />
      <span className="min-w-0 flex-1 truncate text-left">Pesquisar</span>
      <span aria-hidden className="shrink-0 text-xs text-muted-foreground/70">
        {MOD}K
      </span>
    </button>
  )

  return (
    <Backdrop
      data={data}
      weekOf={weekOf}
      onWeekChange={setWeekOf}
      focusId={focusId}
      onEventClick={() => setFocusId(null)}
      headerSlot={triggerButton}
    >
      {open && (
        <Palette
          data={data}
          detail={detail}
          phone={phone}
          recents={recents}
          onClose={close}
          onOpenEvent={openEvent}
        />
      )}
    </Backdrop>
  )
}

export function ListVariant({ data }: { data: ProtoData }) {
  return <RefinedPalette data={data} detail="none" />
}

export function SideVariant({ data }: { data: ProtoData }) {
  return <RefinedPalette data={data} detail="side" />
}

export function InlineVariant({ data }: { data: ProtoData }) {
  return <RefinedPalette data={data} detail="inline" />
}
