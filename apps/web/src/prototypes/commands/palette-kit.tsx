/* oxlint-disable jsx-a11y/click-events-have-key-events, jsx-a11y/interactive-supports-focus, jsx-a11y/prefer-tag-over-role, jsx-a11y/no-static-element-interactions, jsx-a11y/no-noninteractive-element-interactions --
   ARIA combobox pattern: focus stays on the input, which owns every key (arrows, Enter, Esc);
   options are pointer targets only, and the dialog is a modal layer built by hand. */
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react"
import { IconBolt, IconCheck, IconChevronRight, IconSearch, IconX } from "@tabler/icons-react"
import { AnimatePresence, motion, useIsPresent, useReducedMotion } from "motion/react"

import { cn } from "@workspace/ui/lib/utils"

import { calendarColorStyle } from "@/lib/calendar/colors"

import { Backdrop, useIsPhone } from "./backdrop"
import {
  PAGE_META,
  pageSections,
  type BuildCtx,
  type PagePageId,
  type RowModel,
  type Section,
} from "./build"
import { crumb, type Command, type ThemeChoice } from "./commands"
import type { ProtoData, ProtoEvent, Role } from "./data"
import { shortDay } from "./engine"
import { Highlight } from "./highlight"

/**
 * The shared shell of the three "commands in the search" prototypes: the
 * palette (input, list, keyboard, sub-pages, phone sheet), the fake calendar
 * behind it, and the toast that stands in for "the command ran". A variant is
 * only a `VariantConfig`: how it turns a query into sections.
 */

export type VariantConfig = {
  placeholder: string
  /** Typing ">" first enters command mode (the "Prefixo" variant). */
  gtPrefix?: boolean
  build: (ctx: BuildCtx) => Section[]
  /** The list of command mode; required with gtPrefix or a hint row. */
  commandMode?: (ctx: BuildCtx) => Section[]
}

export type Action =
  | { type: "event"; event: ProtoEvent }
  | { type: "command"; command: Command }
  | { type: "theme"; value: ThemeChoice; label: string }
  | { type: "space"; id: string; label: string }

/** The drawer curve (`--ease-drawer`), for Motion. */
const EASE_DRAWER = [0.32, 0.72, 0, 1] as const
/** `--ease-out-strong`, for the page swap. */
const EASE_OUT = [0.23, 1, 0.32, 1] as const
const RECENTS = 4

const IS_MAC =
  typeof navigator !== "undefined" &&
  /mac|iphone|ipad/i.test(
    (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform ??
      navigator.platform
  )
const MOD = IS_MAC ? "⌘" : "Ctrl "

function isTyping(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false
  return /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.isContentEditable
}

/* ------------------------------------------------------------------ rows */

function Slot({ children }: { children: ReactNode }) {
  return <span className="grid size-5 shrink-0 place-items-center">{children}</span>
}

function Trail({ children }: { children: ReactNode }) {
  return (
    <span className="flex h-5 shrink-0 items-center gap-2 text-[13px] whitespace-nowrap text-muted-foreground tabular-nums">
      {children}
    </span>
  )
}

function RowView({
  row,
  id,
  active,
  phone,
  today,
  onPointerMove,
  onClick,
}: {
  row: RowModel
  id: string
  active: boolean
  phone: boolean
  today: Date
  onPointerMove: (event: ReactPointerEvent) => void
  onClick: () => void
}) {
  const snippet = row.kind === "event" ? row.hit.snippet : undefined
  const className = cn(
    "flex cursor-default items-center gap-3 rounded-[8px] px-3",
    phone ? "min-h-[52px] py-2" : snippet ? "min-h-10 py-1.5" : "h-10",
    active && "bg-foreground/[0.05] dark:bg-foreground/[0.08]"
  )
  const shared = {
    id,
    role: "option",
    "aria-selected": active,
    onPointerMove,
    onClick,
    className,
  } as const

  if (row.kind === "event") {
    return (
      <div {...shared}>
        <Slot>
          <span
            aria-hidden
            className={cn("size-1.5 rounded-full", calendarColorStyle(row.calendar.color).dot)}
          />
        </Slot>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm leading-5 text-foreground/85">
            <Highlight text={row.hit.event.title} ranges={row.hit.titleRanges} />
          </span>
          {snippet && (
            <span className="block truncate text-xs leading-4 text-muted-foreground">
              <Highlight text={snippet.text} ranges={snippet.ranges} />
            </span>
          )}
        </span>
        <Trail>{shortDay(row.hit.event.start, today)}</Trail>
      </div>
    )
  }

  if (row.kind === "command") {
    const { command } = row
    const Icon = command.icon
    const where = crumb(command)
    return (
      <div {...shared}>
        <Slot>
          <Icon aria-hidden className="size-4 text-muted-foreground" stroke={1.75} />
        </Slot>
        <span className="min-w-0 flex-1 truncate text-sm leading-5 text-foreground/85">
          <Highlight text={command.label} ranges={row.ranges} />
          {row.crumb === "inline" && where && (
            <span className="text-muted-foreground"> · {where}</span>
          )}
        </span>
        {row.crumb === "right" && where ? (
          <Trail>{where}</Trail>
        ) : command.shortcut && !phone ? (
          <Trail>{command.shortcut}</Trail>
        ) : command.kind === "page" ? (
          <IconChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground/70" stroke={1.75} />
        ) : null}
      </div>
    )
  }

  if (row.kind === "option") {
    const Icon = row.icon
    return (
      <div {...shared}>
        <Slot>
          {Icon ? (
            <Icon aria-hidden className="size-4 text-muted-foreground" stroke={1.75} />
          ) : (
            <span
              aria-hidden
              className="grid size-5 place-items-center rounded-md bg-foreground text-[10px] font-semibold text-background"
            >
              {row.initial}
            </span>
          )}
        </Slot>
        <span className="min-w-0 flex-1 truncate text-sm leading-5 text-foreground/85">
          <Highlight text={row.label} ranges={row.ranges} />
        </span>
        {row.checked && (
          <IconCheck aria-label="Atual" className="size-4 shrink-0 text-foreground/70" stroke={1.75} />
        )}
      </div>
    )
  }

  return (
    <div {...shared}>
      <Slot>
        <IconBolt aria-hidden className="size-4 text-muted-foreground" stroke={1.75} />
      </Slot>
      <span className="min-w-0 flex-1 truncate text-sm leading-5 text-foreground/70">
        {row.count} {row.count === 1 ? "comando" : "comandos"} para “
        <span className="text-foreground/85">{row.query.trim()}</span>”
      </span>
      <IconChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground/70" stroke={1.75} />
    </div>
  )
}

/** The exiting pane is inert, so it takes no pointer and no screen reader. */
function Present({ children }: { children: ReactNode }) {
  const present = useIsPresent()
  return (
    <div inert={!present} aria-hidden={!present || undefined}>
      {children}
    </div>
  )
}

/* --------------------------------------------------------------- palette */

type Saved = { query: string; active: number }

function defaultIndex(rows: RowModel[]) {
  const checked = rows.findIndex((r) => r.kind === "option" && r.checked)
  if (checked !== -1) return checked
  // A hint row sits at the top but is never the default: Enter opens the first event.
  const first = rows.findIndex((r) => r.kind !== "hint")
  return first === -1 ? 0 : first
}

function Palette({
  data,
  role,
  config,
  recents,
  theme,
  spaceId,
  onClose,
  onAct,
}: {
  data: ProtoData
  role: Role
  config: VariantConfig
  recents: string[]
  theme: ThemeChoice
  spaceId: string
  onClose: () => void
  onAct: (action: Action) => void
}) {
  const uid = useId()
  const phone = useIsPhone()
  const reduced = useReducedMotion()

  const [query, setQuery] = useState("")
  const [page, setPage] = useState<PagePageId | null>(null)
  const [saved, setSaved] = useState<Saved | null>(null)
  const [dir, setDir] = useState<1 | -1>(1)
  const [active, setActive] = useState<number | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const dialog = useRef<HTMLDivElement>(null)
  const keyboardMove = useRef(false)
  const lastPointer = useRef<{ x: number; y: number } | null>(null)

  useEffect(() => {
    input.current?.focus()
  }, [])

  const trimmed = query.trim()
  const pageKey = page ?? "root"
  const listId = `${uid}-${pageKey}`

  const sections = useMemo(() => {
    const ctx: BuildCtx = { data, role, query, recents, theme, spaceId }
    if (page === null) return config.build(ctx)
    if (page === "commands") return config.commandMode?.(ctx) ?? []
    return pageSections(page, ctx)
  }, [config, data, role, query, recents, theme, spaceId, page])
  const rows = useMemo(() => sections.flatMap((s) => s.rows), [sections])

  const current = Math.min(active ?? defaultIndex(rows), Math.max(0, rows.length - 1))
  const currentRow = rows[current]

  useEffect(() => {
    if (!keyboardMove.current) return
    keyboardMove.current = false
    if (current === 0 && list.current) {
      list.current.scrollTop = 0
      return
    }
    document.getElementById(`${listId}-opt-${current}`)?.scrollIntoView({ block: "nearest" })
  }, [current, listId])

  const enter = (next: PagePageId, nextQuery = "") => {
    setSaved({ query, active: current })
    setDir(1)
    setPage(next)
    setQuery(nextQuery)
    setActive(null)
    keyboardMove.current = true
  }

  const back = useCallback(() => {
    setDir(-1)
    setPage(null)
    setQuery(saved?.query ?? "")
    setActive(saved?.active ?? null)
    setSaved(null)
    keyboardMove.current = true
  }, [saved])

  const move = (next: number) => {
    if (rows.length === 0) return
    keyboardMove.current = true
    setActive((next + rows.length) % rows.length)
  }

  const activate = (row: RowModel | undefined) => {
    if (!row) return
    if (row.kind === "event") onAct({ type: "event", event: row.hit.event })
    else if (row.kind === "hint") enter("commands", query)
    else if (row.kind === "option") {
      if (page === "theme") onAct({ type: "theme", value: row.value as ThemeChoice, label: row.label })
      else onAct({ type: "space", id: row.value, label: row.label })
    } else if (row.command.kind === "page") enter(row.command.page!)
    else onAct({ type: "command", command: row.command })
  }

  const onChange = (value: string) => {
    if (config.gtPrefix && page === null && value.startsWith(">")) {
      enter("commands", value.slice(1))
      return
    }
    setQuery(value)
    setActive(null)
    keyboardMove.current = true
  }

  const onInputKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return
    if (event.key === "ArrowDown" || (event.ctrlKey && event.key === "n")) {
      event.preventDefault()
      move(current + 1)
    } else if (event.key === "ArrowUp" || (event.ctrlKey && event.key === "p")) {
      event.preventDefault()
      move(current - 1)
    } else if (event.key === "Enter") {
      event.preventDefault()
      activate(currentRow)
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
      // Inside a page Esc steps back; on the root the first Esc clears the text, the second closes.
      if (page !== null) back()
      else if (query) {
        setQuery("")
        setActive(null)
      } else onClose()
      return
    }
    if (event.key !== "Tab" || !dialog.current) return
    const focusables = Array.from(dialog.current.querySelectorAll<HTMLElement>("input, button, a[href]"))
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
    if (!previous || (previous.x === event.clientX && previous.y === event.clientY)) return
    setActive((value) => ((value ?? current) === index ? value : index))
  }

  const empty = trimmed !== "" && rows.length === 0
  const meta = page ? PAGE_META[page] : null
  const placeholder = meta?.placeholder ?? config.placeholder

  const inputRow = (
    <div className="flex h-14 shrink-0 items-center gap-3 px-4">
      <IconSearch aria-hidden className="size-[18px] shrink-0 text-muted-foreground/70" stroke={1.75} />
      {meta && (
        <motion.span
          key={page}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.12 }}
          className="-mx-1 shrink-0 rounded-[6px] bg-muted px-2 py-1 text-xs leading-4 text-muted-foreground"
        >
          {meta.chip}
        </motion.span>
      )}
      <input
        ref={input}
        type="text"
        role="combobox"
        aria-expanded={rows.length > 0}
        aria-controls={listId}
        aria-activedescendant={rows.length > 0 ? `${listId}-opt-${current}` : undefined}
        aria-autocomplete="list"
        aria-label={placeholder}
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="go"
        value={query}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={onInputKeyDown}
        className="h-full min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground/60"
      />
      {query && (
        <button
          type="button"
          aria-label="Limpar pesquisa"
          onClick={() => {
            setQuery("")
            setActive(null)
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

  // First row index of each section, so option ids count straight through.
  const starts = sections.map((_, s) => sections.slice(0, s).reduce((n, x) => n + x.rows.length, 0))
  const pane = (
    <motion.div
      key={pageKey}
      custom={dir}
      initial="enter"
      animate="center"
      exit="exit"
      variants={{
        enter: (d: number) => ({ opacity: 0, x: reduced ? 0 : d * 8 }),
        center: { opacity: 1, x: 0, transition: { duration: 0.16, ease: EASE_OUT } },
        exit: (d: number) => ({
          opacity: 0,
          x: reduced ? 0 : -d * 8,
          transition: { duration: 0.16, ease: EASE_OUT },
        }),
      }}
    >
      <Present>
        <div id={listId} role="listbox" aria-label="Resultados" className={cn(rows.length === 0 && "hidden")}>
          {sections.map((section, s) => (
            <div key={section.key} role="presentation">
              {section.label && (
                <div
                  role="presentation"
                  className={cn("px-3 pb-1 text-xs text-muted-foreground/70", s > 0 ? "pt-3" : "pt-1.5")}
                >
                  {section.label}
                </div>
              )}
              {section.rows.map((row, r) => {
                const i = starts[s]! + r
                return (
                  <RowView
                    key={row.key}
                    row={row}
                    id={`${listId}-opt-${i}`}
                    active={i === current}
                    phone={phone}
                    today={data.today}
                    onPointerMove={hover(i)}
                    onClick={() => activate(row)}
                  />
                )
              })}
            </div>
          ))}
        </div>
        {empty && (
          <div role="status" className="px-3 py-8 text-center">
            <p className="truncate text-sm text-foreground/85">Nada para “{trimmed}”</p>
            <p className="mt-1 text-[13px] text-muted-foreground">Busque por evento, ação ou configuração.</p>
          </div>
        )}
      </Present>
    </motion.div>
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
      <AnimatePresence mode="popLayout" initial={false} custom={dir}>
        {pane}
      </AnimatePresence>
    </div>
  )

  if (phone) {
    return (
      <motion.div
        role="dialog"
        aria-modal="true"
        data-search-palette=""
        aria-label="Pesquisar"
        ref={dialog}
        onKeyDown={onDialogKeyDown}
        initial={reduced ? false : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22, ease: EASE_DRAWER }}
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
        {(rows.length > 0 || empty) && (
          <div className="flex min-h-0 border-t border-border/70">
            <div className="flex min-w-0 flex-1 flex-col">{results}</div>
          </div>
        )}
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ host */

function Toast({ text }: { text: string | null }) {
  if (!text) return null
  return (
    <div
      role="status"
      className="pointer-events-none fixed bottom-20 left-1/2 z-[2147483000] -translate-x-1/2 rounded-lg bg-foreground px-3.5 py-2 text-[13px] whitespace-nowrap text-background shadow-lg"
    >
      {text}
    </div>
  )
}

/** The fake calendar, the search trigger, ⌘K, and what a chosen row does. */
export function PaletteHost({ data, role, config }: { data: ProtoData; role: Role; config: VariantConfig }) {
  const phone = useIsPhone()
  const [weekOf, setWeekOf] = useState(data.today)
  const [focusId, setFocusId] = useState<string | null>(null)
  // The prototype opens ready to type; Esc closes, ⌘K or the pill opens again.
  const [open, setOpen] = useState(true)
  const [toast, setToast] = useState<string | null>(null)
  const [theme, setTheme] = useState<ThemeChoice>("system")
  const [spaceId, setSpaceId] = useState(() => data.spaces.find((s) => s.current)?.id ?? "")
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

  useEffect(() => {
    if (!toast) return undefined
    const timer = window.setTimeout(() => setToast(null), 2000)
    return () => window.clearTimeout(timer)
  }, [toast])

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

  const act = useCallback(
    (action: Action) => {
      setOpen(false)
      if (action.type === "event") {
        const { event } = action
        setRecents((r) => [event.id, ...r.filter((id) => id !== event.id)].slice(0, RECENTS))
        setWeekOf(event.start)
        setFocusId(null)
        requestAnimationFrame(() => setFocusId(event.id))
        return
      }
      if (action.type === "theme") {
        setTheme(action.value)
        setToast(`Executado: Tema ${action.label}`)
      } else if (action.type === "space") {
        setSpaceId(action.id)
        setToast(`Executado: Espaço ${action.label}`)
      } else {
        if (action.command.id === "today") setWeekOf(data.today)
        setToast(`Executado: ${action.command.label}`)
      }
    },
    [data.today]
  )

  const triggerButton = phone ? (
    <button
      ref={trigger}
      type="button"
      aria-label="Pesquisar"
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
          role={role}
          config={config}
          recents={recents}
          theme={theme}
          spaceId={spaceId}
          onClose={close}
          onAct={act}
        />
      )}
      <Toast text={toast} />
    </Backdrop>
  )
}
