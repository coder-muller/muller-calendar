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
  type ReactNode,
} from "react"
import {
  IconAlignLeft,
  IconCalendar,
  IconLink,
  IconLock,
  IconRepeat,
  IconSearch,
  IconX,
} from "@tabler/icons-react"
import { motion, useReducedMotion } from "motion/react"

import { Button } from "@workspace/ui/components/button"
import { cn } from "@workspace/ui/lib/utils"

import { calendarColorStyle } from "@/lib/calendar/colors"
import { primaryMeetingLink } from "@/lib/calendar/links"

import { Backdrop, useIsPhone } from "../backdrop"
import type { ProtoData, ProtoEvent } from "../data"
import {
  describeLink,
  fold,
  formatCount,
  formatDay,
  formatTimeRange,
  search,
  type Range,
  type SearchHit,
} from "../engine"
import { Highlight } from "../highlight"

/**
 * "Paleta": a modal, keyboard-first command palette. No open/close motion on
 * desktop (it is opened many times a day); the phone sheet rises once.
 */

const PAGE = 50
const RECENTS = 3
const UPCOMING_ON_EMPTY = 5

const IS_MAC =
  typeof navigator !== "undefined" &&
  /mac|iphone|ipad/i.test(
    (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform ??
      navigator.platform
  )
const MOD = IS_MAC ? "⌘" : "Ctrl"

type Item = { kind: "hit"; hit: SearchHit } | { kind: "more"; total: number }
type Section = { key: string; label?: string; start: number; items: Item[] }

function Kbd({
  children,
  className,
  ...rest
}: { children: ReactNode; className?: string } & React.HTMLAttributes<HTMLElement>) {
  return (
    <kbd
      {...rest}
      className={cn(
        "inline-flex h-5 min-w-5 items-center justify-center rounded-[5px] border bg-muted px-1 font-sans text-[11px] leading-none font-medium text-muted-foreground",
        className
      )}
    >
      {children}
    </kbd>
  )
}

function rangesFor(text: string, query: string): Range[] {
  const words = fold(query).split(/\s+/).filter(Boolean)
  const folded = fold(text)
  const found: Range[] = []
  for (const w of words) {
    let from = 0
    while (from <= folded.length) {
      const at = folded.indexOf(w, from)
      if (at === -1) break
      found.push([at, at + w.length])
      from = at + w.length
    }
  }
  found.sort((a, b) => a[0] - b[0])
  const merged: Range[] = []
  for (const r of found) {
    const last = merged.at(-1)
    if (last && r[0] <= last[1]) merged[merged.length - 1] = [last[0], Math.max(last[1], r[1])]
    else merged.push(r)
  }
  return merged
}

function join(hit: SearchHit | null) {
  const link = hit && primaryMeetingLink(hit.event.links)
  if (link) window.open(link, "_blank", "noreferrer")
}

function isTyping(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false
  const el = target
  return /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable
}

/* ------------------------------------------------------------------ rows */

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
  hit: SearchHit
  active: boolean
  today: Date
  phone: boolean
  onPointerMove: (e: React.PointerEvent) => void
  onSelect: () => void
}) {
  const dot = calendarColorStyle(hit.calendar.color).dot
  const Icon =
    hit.field === "description" ? IconAlignLeft : hit.field === "link" ? IconLink : IconCalendar
  return (
    <div
      id={id}
      role="option"
      aria-selected={active}
      onPointerMove={onPointerMove}
      onClick={onSelect}
      className={cn(
        "flex cursor-default items-start gap-3 rounded-lg px-3 py-2",
        phone ? "min-h-[52px] items-center" : "min-h-9",
        active && "bg-muted"
      )}
    >
      <span aria-hidden className={cn("size-2 shrink-0 rounded-full", dot, phone ? "" : "mt-[7px]")} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm leading-5 font-medium">
          <Highlight text={hit.event.title} ranges={hit.titleRanges} />
        </span>
        {hit.field !== "title" && (
          <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs leading-4 text-muted-foreground">
            <Icon aria-hidden className="size-3 shrink-0" />
            <span className="min-w-0 truncate">
              {hit.snippet ? (
                <Highlight text={hit.snippet.text} ranges={hit.snippet.ranges} />
              ) : (
                hit.calendar.name
              )}
            </span>
          </span>
        )}
      </span>
      <span className="mt-0.5 shrink-0 font-mono text-xs leading-4 whitespace-nowrap text-muted-foreground tabular-nums">
        {formatDay(hit.event.start, today)}
      </span>
    </div>
  )
}

/* --------------------------------------------------------------- preview */

function Preview({
  hit,
  query,
  today,
  onOpen,
  onJoin,
}: {
  hit: SearchHit | null
  query: string
  today: Date
  onOpen: () => void
  onJoin: () => void
}) {
  const [copied, setCopied] = useState(false)
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])

  if (!hit) {
    return (
      <div className="grid flex-1 place-items-center p-6 text-center text-xs text-muted-foreground">
        Selecione um evento para ver os detalhes
      </div>
    )
  }
  const { event, calendar } = hit
  const meeting = primaryMeetingLink(event.links)
  const description = event.description?.trim()

  const copy = async () => {
    const link = meeting ?? event.links[0]
    if (!link) return
    try {
      await navigator.clipboard.writeText(link)
    } catch {
      // Clipboard can be blocked in iframes; the label still confirms intent.
    }
    setCopied(true)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setCopied(false), 1500)
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4">
        <h3 className="line-clamp-3 font-display text-base leading-snug font-semibold tracking-tight [overflow-wrap:anywhere]">
          <Highlight text={event.title} ranges={hit.titleRanges} />
        </h3>
        <div className="mt-2 space-y-0.5 font-mono text-xs text-muted-foreground tabular-nums">
          <div>{formatDay(event.start, today)}</div>
          <div>{formatTimeRange(event)}</div>
        </div>
        <div className="mt-3 flex min-w-0 items-center gap-2 text-xs">
          <span
            aria-hidden
            className={cn("size-2 shrink-0 rounded-full", calendarColorStyle(calendar.color).dot)}
          />
          <span className="min-w-0 truncate">{calendar.name}</span>
          {calendar.visibility === "private" && (
            <IconLock aria-label="Só eu" className="size-3.5 shrink-0 text-muted-foreground" />
          )}
        </div>
        {event.repeats && (
          <div className="mt-1.5 flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
            <IconRepeat aria-hidden className="size-3.5 shrink-0" />
            <span className="min-w-0 truncate">{event.repeats}</span>
          </div>
        )}
        {description && (
          <p className="mt-4 line-clamp-6 text-[13px] leading-5 whitespace-pre-line text-muted-foreground [overflow-wrap:anywhere]">
            <Highlight text={description} ranges={rangesFor(description, query)} />
          </p>
        )}
        {event.links.length > 0 && (
          <ul className="mt-4 space-y-1">
            {event.links.map((url) => {
              const d = describeLink(url)
              return (
                <li key={url} className="min-w-0">
                  <a
                    href={url}
                    target="_blank"
                    rel="noreferrer"
                    className="flex min-w-0 items-center gap-2 rounded-md py-1 text-xs outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <IconLink aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
                    <span className="shrink-0 font-medium">{d.kind === "link" ? "Link" : d.label}</span>
                    <span className="min-w-0 truncate text-muted-foreground">{d.host || url}</span>
                  </a>
                </li>
              )
            })}
          </ul>
        )}
      </div>
      <div className="flex shrink-0 flex-col gap-1.5 border-t p-3">
        <Button className="h-8 w-full justify-between rounded-lg px-3 text-[13px]" onClick={onOpen}>
          Abrir no calendário
          <Kbd className="border-transparent bg-primary-foreground/15 text-primary-foreground/80">↵</Kbd>
        </Button>
        {meeting && (
          <Button
            variant="outline"
            className="h-8 w-full justify-between rounded-lg px-3 text-[13px]"
            onClick={onJoin}
          >
            Entrar na reunião
            <span className="flex gap-0.5">
              <Kbd>{MOD}</Kbd>
              <Kbd>↵</Kbd>
            </span>
          </Button>
        )}
        {event.links.length > 0 && (
          <Button
            variant="ghost"
            className="h-8 w-full justify-start rounded-lg px-3 text-[13px] text-muted-foreground"
            onClick={copy}
          >
            <span aria-live="polite">{copied ? "Link copiado" : "Copiar link"}</span>
          </Button>
        )}
      </div>
    </div>
  )
}

/* --------------------------------------------------------------- palette */

function Palette({
  data,
  phone,
  recents,
  onClose,
  onOpenEvent,
}: {
  data: ProtoData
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

  const sections = useMemo<Section[]>(() => {
    const out: Section[] = []
    let n = 0
    const push = (key: string, items: Item[], label?: string) => {
      if (items.length === 0) return
      out.push({ key, ...(label ? { label } : {}), start: n, items })
      n += items.length
    }
    const calendars = new Map(data.calendars.map((c) => [c.id, c]))
    const plain = (event: ProtoEvent): Item[] => {
      const calendar = calendars.get(event.calendarId)
      if (!calendar) return []
      return [
        {
          kind: "hit",
          hit: {
            event,
            calendar,
            field: "title",
            titleRanges: [],
            upcoming: event.end.getTime() > data.today.getTime(),
            score: 0,
          },
        },
      ]
    }
    if (!trimmed) {
      const byId = new Map(data.events.map((e) => [e.id, e]))
      push(
        "recents",
        recents.flatMap((id) => {
          const e = byId.get(id)
          return e ? plain(e) : []
        }),
        "Recentes"
      )
      const now = data.today.getTime()
      push(
        "next",
        data.events
          .filter((e) => e.end.getTime() > now)
          .toSorted((a, b) => a.start.getTime() - b.start.getTime())
          .slice(0, UPCOMING_ON_EMPTY)
          .flatMap(plain),
        "Próximos eventos"
      )
      return out
    }
    const shown = expanded ? hits : hits.slice(0, PAGE)
    push(
      "upcoming",
      shown.filter((h) => h.upcoming).map((hit) => ({ kind: "hit", hit })),
      "Próximos"
    )
    push(
      "past",
      shown.filter((h) => !h.upcoming).map((hit) => ({ kind: "hit", hit })),
      "Anteriores"
    )
    if (!expanded && hits.length > PAGE) push("more", [{ kind: "more", total: hits.length }])
    return out
  }, [data, trimmed, hits, recents, expanded])

  const flat = useMemo(() => sections.flatMap((s) => s.items), [sections])
  const current = Math.min(active, Math.max(0, flat.length - 1))
  const currentItem = flat[current]
  const activeHit = currentItem?.kind === "hit" ? currentItem.hit : null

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
    if (flat.length === 0) return
    keyboardMove.current = true
    setActive((next + flat.length) % flat.length)
  }

  const activate = (item: Item | undefined) => {
    if (!item) return
    if (item.kind === "more") setExpanded(true)
    else onOpenEvent(item.hit.event)
  }

  const onInputKeyDown = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault()
        move(current + 1)
        break
      case "ArrowUp":
        e.preventDefault()
        move(current - 1)
        break
      case "Home":
        e.preventDefault()
        keyboardMove.current = true
        setActive(0)
        break
      case "End":
        e.preventDefault()
        keyboardMove.current = true
        setActive(Math.max(0, flat.length - 1))
        break
      case "Enter":
        e.preventDefault()
        if (e.metaKey || e.ctrlKey) join(activeHit)
        else activate(currentItem)
        break
    }
  }

  const onDialogKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") {
      e.preventDefault()
      e.stopPropagation()
      onClose()
      return
    }
    if (e.key !== "Tab" || !dialog.current) return
    const focusables = Array.from(
      dialog.current.querySelectorAll<HTMLElement>("input, button, a[href]")
    ).filter((el) => !el.hasAttribute("disabled"))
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

  const isEmptyData = data.events.length === 0
  const noResults = trimmed !== "" && hits.length === 0
  const showPreview = !phone

  const inputRow = (
    <div className={cn("flex shrink-0 items-center gap-3 border-b px-4", phone ? "h-14" : "h-14")}>
      <IconSearch aria-hidden className="size-[18px] shrink-0 text-muted-foreground" />
      <input
        ref={input}
        type="text"
        role="combobox"
        aria-expanded
        aria-controls={listId}
        aria-activedescendant={flat.length > 0 ? `${listId}-opt-${current}` : undefined}
        aria-autocomplete="list"
        aria-label="Pesquisar eventos"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="search"
        value={query}
        placeholder="Pesquisar por título, descrição, link ou calendário"
        onChange={(e) => {
          setQuery(e.target.value)
          setActive(0)
          setExpanded(false)
          keyboardMove.current = true
        }}
        onKeyDown={onInputKeyDown}
        className="h-full min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground md:text-[15px]"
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
          className="grid size-6 shrink-0 place-items-center rounded-md text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        >
          <IconX aria-hidden className="size-3.5" />
        </button>
      )}
      {phone ? (
        <button
          type="button"
          onClick={onClose}
          className="h-9 shrink-0 rounded-md px-1 text-[15px] text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Cancelar
        </button>
      ) : (
        <Kbd aria-hidden>Esc</Kbd>
      )}
    </div>
  )

  const results = (
    <div
      ref={list}
      className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2"
      onMouseDown={(e) => e.preventDefault()}
    >
      <div id={listId} role="listbox" aria-label="Resultados" className={cn(flat.length === 0 && "hidden")}>
        {sections.map((section) => (
          <div
            key={section.key}
            role={section.label ? "group" : "presentation"}
            aria-labelledby={section.label ? `${listId}-${section.key}` : undefined}
            className="[&+&]:mt-1"
          >
            {section.label && (
              <div
                id={`${listId}-${section.key}`}
                className="px-3 pt-2 pb-1 text-xs font-medium text-muted-foreground"
              >
                {section.label}
              </div>
            )}
            {section.items.map((item, i) => {
              const index = section.start + i
              const id = `${listId}-opt-${index}`
              if (item.kind === "more") {
                return (
                  <div
                    key="more"
                    id={id}
                    role="option"
                    aria-selected={index === current}
                    onPointerMove={hover(index)}
                    onClick={() => setExpanded(true)}
                    className={cn(
                      "flex min-h-9 cursor-default items-center rounded-lg px-3 text-sm text-muted-foreground",
                      phone && "min-h-[52px]",
                      index === current && "bg-muted text-foreground"
                    )}
                  >
                    Mostrar todos os {item.total.toLocaleString("pt-BR")} resultados
                  </div>
                )
              }
              return (
                <ResultRow
                  key={`${section.key}-${item.hit.event.id}`}
                  id={id}
                  hit={item.hit}
                  active={index === current}
                  today={data.today}
                  phone={phone}
                  onPointerMove={hover(index)}
                  onSelect={() => onOpenEvent(item.hit.event)}
                />
              )
            })}
          </div>
        ))}
      </div>
      {flat.length === 0 && (
        <div className="grid h-full min-h-40 place-items-center px-6 py-10 text-center">
          {isEmptyData ? (
            <div className="max-w-xs">
              <p className="text-sm font-medium">Ainda não há eventos</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Quando houver, a pesquisa cobre título, descrição, links e calendário.
              </p>
            </div>
          ) : noResults ? (
            <div className="max-w-full">
              <p className="line-clamp-3 text-sm font-medium [overflow-wrap:anywhere]">
                Nada encontrado para “{deferred.trim()}”
              </p>
              <p className="mt-1 text-sm text-muted-foreground">
                Tente outra palavra, parte do link ou o nome do calendário.
              </p>
            </div>
          ) : null}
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
        {inputRow}
        {results}
      </motion.div>
    )
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/20 dark:bg-black/50"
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
        className="@container fixed top-[12vh] left-1/2 flex h-[min(560px,76vh)] w-[min(680px,calc(100vw-32px))] -translate-x-1/2 flex-col overflow-hidden rounded-lg border bg-popover text-popover-foreground shadow-[0_1px_2px_oklch(0_0_0/0.06),0_8px_24px_-4px_oklch(0_0_0/0.12),0_24px_64px_-12px_oklch(0_0_0/0.2)]"
      >
        {inputRow}
        <div className="flex min-h-0 flex-1">
          <div className="flex min-w-0 flex-1 flex-col">{results}</div>
          {showPreview && (
            <div className="hidden w-[280px] shrink-0 flex-col border-l @[560px]:flex">
              <Preview
                key={activeHit?.event.id}
                hit={activeHit}
                query={deferred}
                today={data.today}
                onOpen={() => activeHit && onOpenEvent(activeHit.event)}
                onJoin={() => join(activeHit)}
              />
            </div>
          )}
        </div>
        <div className="flex h-9 shrink-0 items-center gap-4 border-t px-3 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <Kbd>↑</Kbd>
            <Kbd className="-ml-1">↓</Kbd>
            navegar
          </span>
          <span className="flex items-center gap-1.5">
            <Kbd>↵</Kbd>abrir
          </span>
          {activeHit && primaryMeetingLink(activeHit.event.links) && (
            <span className="hidden items-center gap-1.5 @[560px]:flex">
              <span className="flex gap-0.5">
                <Kbd>{MOD}</Kbd>
                <Kbd>↵</Kbd>
              </span>
              entrar na reunião
            </span>
          )}
          <span className="flex items-center gap-1.5">
            <Kbd>esc</Kbd>fechar
          </span>
          {trimmed && !isEmptyData && (
            <span className="ml-auto font-mono tabular-nums">{formatCount(hits.length)}</span>
          )}
        </div>
      </div>
    </div>
  )
}

/* --------------------------------------------------------------- variant */

export function PaletteVariant({ data }: { data: ProtoData }) {
  const phone = useIsPhone()
  const [weekOf, setWeekOf] = useState(data.today)
  const [focusId, setFocusId] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const [recents, setRecents] = useState<string[]>([])
  const trigger = useRef<HTMLButtonElement>(null)
  const wasOpen = useRef(false)

  const close = useCallback(() => setOpen(false), [])

  // Global shortcuts: toggle on Mod+K, "/" opens when not typing.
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

  // Focus goes back to the trigger when the palette closes.
  useEffect(() => {
    if (wasOpen.current && !open) trigger.current?.focus()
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
    // Next frame, so the same event can be spotlit twice in a row.
    requestAnimationFrame(() => setFocusId(event.id))
  }, [])

  const triggerButton = phone ? (
    <button
      ref={trigger}
      type="button"
      aria-label="Pesquisar eventos"
      aria-haspopup="dialog"
      onClick={() => setOpen(true)}
      className="grid size-10 shrink-0 place-items-center rounded-lg text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
    >
      <IconSearch aria-hidden className="size-5" />
    </button>
  ) : (
    <button
      ref={trigger}
      type="button"
      aria-haspopup="dialog"
      aria-keyshortcuts={IS_MAC ? "Meta+K" : "Control+K"}
      onClick={() => setOpen(true)}
      className="flex h-9 w-full max-w-[320px] items-center gap-2 rounded-lg border bg-muted/60 px-3 text-sm text-muted-foreground outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
    >
      <IconSearch aria-hidden className="size-4 shrink-0" />
      <span className="min-w-0 flex-1 truncate text-left">Pesquisar eventos</span>
      <span aria-hidden className="flex shrink-0 gap-0.5">
        <Kbd className="bg-background/60">{MOD}</Kbd>
        <Kbd className="bg-background/60">K</Kbd>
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
          phone={phone}
          recents={recents}
          onClose={close}
          onOpenEvent={openEvent}
        />
      )}
    </Backdrop>
  )
}
