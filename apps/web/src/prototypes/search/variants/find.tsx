import {
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type Ref,
} from "react"
import { IconChevronDown, IconChevronUp, IconSearch, IconX } from "@tabler/icons-react"
import { AnimatePresence, motion, useReducedMotion } from "motion/react"

import { Button } from "@workspace/ui/components/button"
import { cn } from "@workspace/ui/lib/utils"

import { calendarColorStyle } from "@/lib/calendar/colors"

import { addDays, Backdrop, useIsPhone, visibleDays } from "../backdrop"
import type { ProtoData, ProtoEvent } from "../data"
import { formatDay, formatTime, search, type SearchHit } from "../engine"
import { Highlight } from "../highlight"

/**
 * "Na grade": find-in-place. The calendar itself is the result list: matches
 * stay, everything else dims, and a ribbon under the toolbar explains the
 * current match and maps every match on a time track.
 */

const EASE = [0.23, 1, 0.32, 1] as const

type Picked = { q: string; id: string }

const monthShortFmt = new Intl.DateTimeFormat("pt-BR", { month: "short" })
function monthLabel(ms: number) {
  const d = new Date(ms)
  return `${monthShortFmt.format(d)} ${d.getFullYear()}`
}

/* ------------------------------------------------------------------ field */

function SearchField({
  inputRef,
  query,
  onQuery,
  counter,
  canStep,
  onStep,
  onClose,
  onInputKey,
  phone,
  reveal,
}: {
  inputRef: Ref<HTMLInputElement>
  query: string
  onQuery: (q: string) => void
  counter: string
  canStep: boolean
  onStep: (dir: -1 | 1) => void
  onClose: () => void
  onInputKey: (e: ReactKeyboardEvent<HTMLInputElement>) => void
  phone: boolean
  reveal: boolean
}) {
  const reduced = useReducedMotion()
  const animate = reveal && !reduced
  const stepButton =
    "grid size-8 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40"
  return (
    <motion.div
      initial={animate ? { clipPath: "inset(0 0 0 100% round 10px)" } : false}
      animate={{ clipPath: "inset(0 0 0 0% round 10px)" }}
      transition={{ duration: 0.2, ease: EASE }}
      className="min-w-0 flex-1"
    >
      <div className="flex h-11 min-w-0 items-center gap-2 rounded-lg border bg-card pr-1 pl-3 shadow-xs transition-colors focus-within:border-ring">
        <IconSearch className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        <input
          ref={inputRef}
          value={query}
          onChange={(e) => onQuery(e.target.value)}
          onKeyDown={onInputKey}
          aria-label="Pesquisar no calendário"
          placeholder="Pesquisar no calendário"
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="search"
          className="h-full min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground md:text-sm"
        />
        <span
          aria-hidden
          className="shrink-0 font-mono text-xs text-muted-foreground tabular-nums"
        >
          {counter}
        </span>
        {phone ? (
          <button
            type="button"
            onClick={onClose}
            className="h-8 shrink-0 rounded-md px-2 text-sm font-medium outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
          >
            Cancelar
          </button>
        ) : (
          <>
            <span aria-hidden className="mx-0.5 h-4 w-px shrink-0 bg-border" />
            <button
              type="button"
              aria-label="Resultado anterior"
              disabled={!canStep}
              onClick={() => onStep(-1)}
              className={stepButton}
            >
              <IconChevronUp className="size-4" aria-hidden />
            </button>
            <button
              type="button"
              aria-label="Próximo resultado"
              disabled={!canStep}
              onClick={() => onStep(1)}
              className={stepButton}
            >
              <IconChevronDown className="size-4" aria-hidden />
            </button>
            <button type="button" aria-label="Fechar pesquisa" onClick={onClose} className={stepButton}>
              <IconX className="size-4" aria-hidden />
            </button>
          </>
        )}
      </div>
    </motion.div>
  )
}

/* ----------------------------------------------------------------- ribbon */

function Why({ hit, today }: { hit: SearchHit; today: Date }) {
  const { event, calendar, snippet } = hit
  const style = calendarColorStyle(calendar.color)
  const label =
    hit.field === "description"
      ? "na descrição: "
      : hit.field === "link"
        ? "no link: "
        : hit.field === "calendar"
          ? `no calendário: ${calendar.name}`
          : ""
  return (
    <div className="flex min-w-0 items-center gap-2 text-sm">
      <span aria-hidden className={cn("size-2 shrink-0 rounded-full", style.dot)} />
      <span className="shrink-0 font-mono text-xs whitespace-nowrap text-muted-foreground tabular-nums">
        {formatDay(event.start, today)} · {event.allDay ? "Dia inteiro" : formatTime(event.start)}
      </span>
      <Highlight
        text={event.title}
        ranges={hit.titleRanges}
        className="min-w-0 shrink truncate font-medium"
      />
      {label && (
        <span className="min-w-0 shrink-[2] truncate text-muted-foreground">
          {label}
          {snippet && hit.field !== "calendar" && (
            <Highlight text={snippet.text} ranges={snippet.ranges} />
          )}
        </span>
      )}
    </div>
  )
}

function Track({
  times,
  hits,
  index,
  today,
  onJump,
  phone,
}: {
  times: number[]
  hits: SearchHit[]
  index: number
  today: Date
  onJump: (i: number) => void
  phone: boolean
}) {
  const box = useRef<HTMLDivElement>(null)
  const pressed = useRef(false)
  const [hover, setHover] = useState<{ i: number; x: number; w: number } | null>(null)

  const { d0, d1 } = useMemo(() => {
    const lo = times[0] ?? 0
    const hi = times.at(-1) ?? lo
    const day = 86_400_000
    const pad = Math.max((hi - lo) * 0.04, day * 3)
    return { d0: lo - pad, d1: hi + pad }
  }, [times])
  const pct = (t: number) => ((t - d0) / (d1 - d0)) * 100
  const todayMs = today.getTime()
  const showToday = todayMs >= d0 && todayMs <= d1

  const nearest = useCallback(
    (clientX: number) => {
      const el = box.current
      if (!el || times.length === 0) return null
      const r = el.getBoundingClientRect()
      const x = Math.min(Math.max(clientX - r.left, 0), r.width)
      const t = d0 + (x / Math.max(r.width, 1)) * (d1 - d0)
      let lo = 0
      let hi = times.length - 1
      while (lo < hi) {
        const mid = (lo + hi) >> 1
        if (times[mid]! < t) lo = mid + 1
        else hi = mid
      }
      const prev = lo > 0 && Math.abs(times[lo - 1]! - t) < Math.abs(times[lo]! - t) ? lo - 1 : lo
      return { i: prev, x: ((times[prev]! - d0) / (d1 - d0)) * r.width, w: r.width }
    },
    [times, d0, d1]
  )

  const onDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    const n = nearest(e.clientX)
    if (!n) return
    pressed.current = true
    e.currentTarget.setPointerCapture(e.pointerId)
    onJump(n.i)
  }
  const onMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const n = nearest(e.clientX)
    if (!n) return
    setHover((h) => (h && h.i === n.i && h.w === n.w ? h : n))
    if (pressed.current && n.i !== index) onJump(n.i)
  }
  const hovered = hover ? hits[hover.i] : undefined

  return (
    <div aria-hidden className="flex min-w-0 flex-1 items-center gap-2.5">
      <span className="shrink-0 font-mono text-[11px] text-muted-foreground tabular-nums">
        {monthLabel(times[0] ?? todayMs)}
      </span>
      <div
        ref={box}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={() => (pressed.current = false)}
        onPointerCancel={() => (pressed.current = false)}
        onPointerLeave={() => setHover(null)}
        className={cn("relative h-6 min-w-0 flex-1 cursor-pointer touch-none", phone && "h-9")}
      >
        {showToday && (
          <span
            className="pointer-events-none absolute inset-y-0.5 w-px bg-calendar-now"
            style={{ left: `${pct(todayMs)}%` }}
          />
        )}
        {times.map((t, i) => (
          <span
            key={hits[i]!.event.id}
            className="pointer-events-none absolute top-1/2 h-3 w-0.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-muted-foreground/40"
            style={{ left: `${pct(t)}%` }}
          />
        ))}
        {hits.length > 0 && (
          <span
            className="pointer-events-none absolute inset-0 transition-transform duration-200 ease-(--ease-out-strong) motion-reduce:transition-none"
            style={{ transform: `translateX(${pct(times[index] ?? d0)}%)` }}
          >
            <span className="absolute top-1/2 left-0 h-5 w-0.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-foreground" />
          </span>
        )}
        {hovered && hover && (
          <span
            className="pointer-events-none absolute top-full z-10 mt-1.5 flex max-w-[260px] -translate-x-1/2 items-center gap-2 rounded-md border bg-popover px-2 py-1 text-xs whitespace-nowrap text-popover-foreground shadow-md"
            style={{ left: Math.min(Math.max(hover.x, 90), Math.max(hover.w - 90, 90)) }}
          >
            <span className="shrink-0 font-mono text-muted-foreground tabular-nums">
              {formatDay(hovered.event.start, today)}
            </span>
            <span className="truncate">{hovered.event.title}</span>
          </span>
        )}
      </div>
      <span className="shrink-0 font-mono text-[11px] text-muted-foreground tabular-nums">
        {monthLabel(times.at(-1) ?? todayMs)}
      </span>
    </div>
  )
}

function Ribbon({
  phone,
  query,
  hits,
  times,
  index,
  data,
  onJump,
  onStep,
}: {
  phone: boolean
  query: string
  hits: SearchHit[]
  times: number[]
  index: number
  data: ProtoData
  onJump: (i: number) => void
  onStep: (dir: -1 | 1) => void
}) {
  const reduced = useReducedMotion()
  const current = hits[index]
  const stepBtn =
    "grid size-11 shrink-0 place-items-center rounded-lg text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.97]"
  return (
    <motion.div
      initial={reduced ? false : { opacity: 0, y: -4 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.16, ease: EASE }}
      className="relative z-10 shrink-0 border-b bg-background"
    >
      {!current ? (
        <div
          className={cn(
            "flex min-w-0 px-3 md:px-4",
            phone ? "flex-col gap-0.5 py-2" : "h-10 items-center gap-3"
          )}
        >
          <span className="flex min-w-0 text-sm font-medium">
            <span className="shrink-0">Nada encontrado para “</span>
            <span className="truncate">{query.trim()}</span>
            <span className="shrink-0">”</span>
          </span>
          <span className="min-w-0 truncate text-sm text-muted-foreground">
            {data.events.length === 0
              ? "Ainda não há eventos para pesquisar."
              : "A pesquisa olha título, descrição, links e calendário."}
          </span>
        </div>
      ) : phone ? (
        <div className="flex flex-col px-3">
          <div className="flex h-9 min-w-0 items-center">
            <Why hit={current} today={data.today} />
          </div>
          <div className="flex min-w-0 items-center">
            <Track times={times} hits={hits} index={index} today={data.today} onJump={onJump} phone />
            <button type="button" aria-label="Resultado anterior" onClick={() => onStep(-1)} className={stepBtn}>
              <IconChevronUp className="size-5" aria-hidden />
            </button>
            <button type="button" aria-label="Próximo resultado" onClick={() => onStep(1)} className={stepBtn}>
              <IconChevronDown className="size-5" aria-hidden />
            </button>
          </div>
        </div>
      ) : (
        <div className="flex h-10 min-w-0 items-center gap-6 px-4">
          <div className="min-w-0 flex-[1_1_50%]">
            <Why hit={current} today={data.today} />
          </div>
          <div className="flex min-w-40 flex-[1_1_50%] items-center">
            <Track times={times} hits={hits} index={index} today={data.today} onJump={onJump} phone={false} />
          </div>
        </div>
      )}
    </motion.div>
  )
}

/* ---------------------------------------------------------------- variant */

export function FindVariant({ data }: { data: ProtoData }) {
  const phone = useIsPhone()
  const [weekOf, setWeekOf] = useState(data.today)
  const [open, setOpen] = useState(false)
  const [reveal, setReveal] = useState(false)
  const [query, setQuery] = useState("")
  const deferred = useDeferredValue(query)
  const [picked, setPicked] = useState<Picked | null>(null)
  const root = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const weekRef = useRef(weekOf)
  const phoneRef = useRef(phone)
  useEffect(() => {
    weekRef.current = weekOf
    phoneRef.current = phone
  })

  const trimmed = deferred.trim()
  const hits = useMemo(() => {
    if (!open || !trimmed) return []
    return search(data, trimmed).toSorted((a, b) => a.event.start.getTime() - b.event.start.getTime())
  }, [data, open, trimmed])
  const times = useMemo(() => hits.map((h) => h.event.start.getTime()), [hits])
  const matchIds = useMemo(
    () => (hits.length > 0 || (open && trimmed) ? new Set(hits.map((h) => h.event.id)) : null),
    [hits, open, trimmed]
  )

  const index = useMemo(() => {
    if (hits.length === 0) return -1
    if (picked && picked.q === trimmed) {
      const at = hits.findIndex((h) => h.event.id === picked.id)
      if (at >= 0) return at
    }
    const firstUpcoming = hits.findIndex((h) => h.upcoming)
    return firstUpcoming >= 0 ? firstUpcoming : hits.length - 1
  }, [hits, picked, trimmed])
  const current = index >= 0 ? hits[index] : undefined
  const currentId = current?.event.id ?? null

  // The grid follows the current match, unless it is already on screen.
  useEffect(() => {
    if (!open || !current) return
    const days = visibleDays(weekRef.current, phoneRef.current)
    const t = current.event.start.getTime()
    if (t >= days[0]!.getTime() && t < addDays(days.at(-1)!, 1).getTime()) return
    setWeekOf(current.event.start)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the current match changes
  }, [currentId, open])

  const jump = useCallback(
    (i: number) => {
      const hit = hits[i]
      if (hit) setPicked({ q: trimmed, id: hit.event.id })
    },
    [hits, trimmed]
  )
  const step = useCallback(
    (dir: -1 | 1) => {
      if (hits.length === 0) return
      jump((Math.max(index, 0) + dir + hits.length) % hits.length)
    },
    [hits.length, index, jump]
  )

  const close = useCallback(() => {
    setOpen(false)
    setQuery("")
    setPicked(null)
  }, [])

  const openSearch = useCallback((byMouse: boolean) => {
    setReveal(byMouse)
    setOpen(true)
    input.current?.focus()
    input.current?.select()
  }, [])

  useEffect(() => {
    if (open) input.current?.focus()
  }, [open])

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault()
        openSearch(false)
      } else if (e.key === "/" && !typing && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault()
        openSearch(false)
      } else if (e.key === "Escape" && open) {
        e.preventDefault()
        close()
      }
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [open, openSearch, close])

  const onInputKey = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return
    if (e.key === "Enter") {
      e.preventDefault()
      step(e.shiftKey ? -1 : 1)
    } else if (e.key === "ArrowDown") {
      e.preventDefault()
      step(1)
    } else if (e.key === "ArrowUp") {
      e.preventDefault()
      step(-1)
    }
  }

  const onEventClick = (event: ProtoEvent) => {
    if (open && matchIds?.has(event.id)) setPicked({ q: trimmed, id: event.id })
  }

  const hasQuery = trimmed.length > 0
  const counter = !open || !hasQuery ? "" : hits.length === 0 ? "Nenhum" : `${index + 1} de ${hits.length}`

  return (
    <div ref={root} className="contents">
      <Backdrop
        data={data}
        weekOf={weekOf}
        onWeekChange={setWeekOf}
        matchIds={open && hasQuery ? matchIds : null}
        focusId={open ? currentId : null}
        onEventClick={onEventClick}
        belowToolbar={
        <AnimatePresence>
          {open && hasQuery && (
            <Ribbon
              key="ribbon"
              phone={phone}
              query={deferred}
              hits={hits}
              times={times}
              index={index}
              data={data}
              onJump={jump}
              onStep={step}
            />
          )}
        </AnimatePresence>
        }
        toolbarSlot={
          open ? null : (
            <Button
              variant="ghost"
              aria-label="Pesquisar eventos"
              title="Pesquisar  /"
              onClick={(e) => openSearch(e.detail > 0)}
              className="h-11 w-9 shrink-0 px-0 text-muted-foreground hover:text-foreground"
            >
              <IconSearch aria-hidden />
            </Button>
          )
        }
        {...(open
          ? {
              titleOverride: (
                <SearchField
                  inputRef={input}
                  query={query}
                  onQuery={setQuery}
                  counter={counter}
                  canStep={hits.length > 0}
                  onStep={step}
                  onClose={close}
                  onInputKey={onInputKey}
                  phone={phone}
                  reveal={reveal}
                />
              ),
            }
          : {})}
      >
        <output className="sr-only" aria-live="polite" aria-atomic>
          {counter}
        </output>
      </Backdrop>
    </div>
  )
}
