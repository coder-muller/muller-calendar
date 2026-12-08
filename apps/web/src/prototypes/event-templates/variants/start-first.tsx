/* oxlint-disable jsx-a11y/prefer-tag-over-role -- a custom combobox/listbox: native select cannot hold dots, highlights and truncation */
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react"
import { createPortal } from "react-dom"
import { IconArrowLeft, IconFile } from "@tabler/icons-react"
import { AnimatePresence, motion, useReducedMotion } from "motion/react"

import { cn } from "@workspace/ui/lib/utils"

import { CalendarDot } from "@/components/calendar/calendar-dot"
import { FrameClose } from "@/components/calendar/event-sheet/event-sheet-frame"

import type { SheetSlots, TemplateUiApi } from "../event-sheet"
import type { Template } from "../model"

/**
 * Variant 3, "Antes": choose first, then fill. When the space has templates
 * the sheet opens on a "Começar com" step; picking a row slides the form in.
 *
 * The contract only gives a slot inside the form's header, so the step is a
 * layer portaled over the whole card (the nearest positioned ancestor of the
 * form). The form underneath is `inert` while the step is up and is moved
 * with the Web Animations API, so step and form read as one directional
 * crossfade without touching the sheet.
 */

const EASE = [0.23, 1, 0.32, 1] as const
const CSS_EASE = "cubic-bezier(0.23, 1, 0.32, 1)"
const DURATION = 0.22
const TRAVEL = 24

type View = "step" | "form"
type Direction = 1 | -1

/** Lowercase without accents, with a map from each new index to the old. */
function fold(text: string) {
  let folded = ""
  const map: number[] = []
  let index = 0
  for (const char of text) {
    const piece = char
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .toLocaleLowerCase("pt-BR")
    for (let i = 0; i < piece.length; i++) map.push(index)
    folded += piece
    index += char.length
  }
  map.push(index)
  return { folded, map }
}

function Highlight({ text, query }: { text: string; query: string }) {
  const needle = fold(query.trim()).folded
  if (!needle) return <>{text}</>
  const { folded, map } = fold(text)
  const at = folded.indexOf(needle)
  if (at === -1) return <>{text}</>
  const start = map[at] ?? 0
  const end = map[at + needle.length] ?? text.length
  return (
    <>
      {text.slice(0, start)}
      <b className="font-semibold text-foreground">{text.slice(start, end)}</b>
      {text.slice(end)}
    </>
  )
}

function Key({ children }: { children: ReactNode }) {
  return (
    <kbd
      aria-hidden
      className="inline-flex h-5 min-w-5 items-center justify-center rounded-[5px] bg-foreground/[0.08] px-1 font-sans text-[11px] leading-none font-medium text-muted-foreground shadow-[inset_0_-1px_0_oklch(0_0_0/0.12)] pointer-coarse:hidden"
    >
      {children}
    </kbd>
  )
}

type Row =
  | { kind: "blank"; label: string; title: string }
  | { kind: "template"; template: Template; calendarName: string }

function rowsFor(api: TemplateUiApi, query: string): Row[] {
  const needle = fold(query.trim()).folded
  const ordered = api.templates.toSorted((a, b) => b.usageCount - a.usageCount)
  const matches: Row[] = []
  for (const template of ordered) {
    const calendar = api.allCalendars.find(
      (item) => item.id === template.calendarId
    )
    const calendarName = calendar?.name ?? ""
    if (
      !needle ||
      fold(template.name).folded.includes(needle) ||
      fold(calendarName).folded.includes(needle)
    ) {
      matches.push({ kind: "template", template, calendarName })
    }
  }
  const text = query.trim()
  if (text && matches.length === 0) {
    return [{ kind: "blank", label: `Evento em branco “${text}”`, title: text }]
  }
  return [{ kind: "blank", label: "Evento em branco", title: "" }, ...matches]
}

const ROW =
  "flex min-h-10 w-full cursor-pointer items-center gap-2.5 rounded-[10px] px-2.5 text-left text-sm outline-none select-none pointer-coarse:min-h-12"

function Step({
  api,
  query,
  onQuery,
  onPick,
}: {
  api: TemplateUiApi
  query: string
  onQuery: (value: string) => void
  onPick: (row: Row) => void
}) {
  const rows = useMemo(() => rowsFor(api, query), [api, query])
  const first = query.trim() && rows.length > 1 ? 1 : 0
  const [moved, setMoved] = useState<{ query: string; index: number } | null>(
    null
  )
  // The arrows only count for the query they were pressed in.
  const active = Math.min(
    moved && moved.query === query ? moved.index : first,
    rows.length - 1
  )
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (api.mobile) return undefined
    // After the sheet has taken its own initial focus.
    const frame = requestAnimationFrame(() => inputRef.current?.focus())
    const timer = setTimeout(() => {
      if (!document.activeElement?.closest("[data-start-step]")) {
        inputRef.current?.focus()
      }
    }, 120)
    return () => {
      cancelAnimationFrame(frame)
      clearTimeout(timer)
    }
  }, [api.mobile])

  useEffect(() => {
    listRef.current?.children[active]?.scrollIntoView({ block: "nearest" })
  }, [active])

  const move = (delta: number) => {
    setMoved({ query, index: (active + delta + rows.length) % rows.length })
  }

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return
    if (event.key === "ArrowDown") {
      event.preventDefault()
      move(1)
    } else if (event.key === "ArrowUp") {
      event.preventDefault()
      move(-1)
    } else if (event.key === "Enter") {
      event.preventDefault()
      const row = rows[active]
      if (row) onPick(row)
    }
  }

  return (
    <div data-start-step className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center justify-between gap-2 px-4 pt-3 sm:px-6 sm:pt-4">
        <h2 className="min-h-9 content-center font-sans text-sm font-medium text-muted-foreground">
          Começar com
        </h2>
        <FrameClose className="-mr-2 sm:-mr-3" />
      </div>
      <div className="shrink-0 px-4 pt-1 pb-2 sm:px-6">
        <input
          ref={inputRef}
          type="text"
          value={query}
          placeholder="Buscar modelo"
          aria-label="Buscar modelo"
          autoComplete="off"
          enterKeyHint="go"
          role="combobox"
          aria-expanded
          aria-controls="proto-start-list"
          aria-activedescendant={`proto-start-row-${active}`}
          onChange={(event) => onQuery(event.target.value)}
          onKeyDown={onKeyDown}
          className="h-11 w-full rounded-[10px] border bg-transparent px-3 text-base outline-none placeholder:text-muted-foreground/70 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm dark:bg-input/30"
        />
      </div>
      <div
        ref={listRef}
        id="proto-start-list"
        role="listbox"
        aria-label="Começar com"
        data-base-ui-swipe-ignore=""
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2.5 pb-2 sm:px-4 pointer-coarse:!max-h-[min(24rem,50dvh)]"
      >
        {rows.map((row, index) => {
          const isActive = index === active
          const common = {
            id: `proto-start-row-${index}`,
            role: "option" as const,
            "aria-selected": isActive,
            "data-active": isActive,
            onMouseMove: () => {
              if (!isActive) setMoved({ query, index })
            },
            onClick: () => onPick(row),
          }
          if (row.kind === "blank") {
            return (
              <div
                key="blank"
                {...common}
                className={cn(
                  ROW,
                  "text-foreground",
                  isActive && "bg-foreground/[0.06]"
                )}
              >
                <IconFile
                  aria-hidden
                  className="size-4 shrink-0 text-muted-foreground"
                />
                <span className="min-w-0 flex-1 truncate">{row.label}</span>
                {isActive ? <Key>↵</Key> : null}
              </div>
            )
          }
          const calendar = api.allCalendars.find(
            (item) => item.id === row.template.calendarId
          )
          return (
            <div
              key={row.template.id}
              {...common}
              className={cn(
                ROW,
                "text-foreground/90",
                isActive && "bg-foreground/[0.06]"
              )}
            >
              {calendar ? (
                <CalendarDot color={calendar.color} />
              ) : (
                <span className="size-2.5 shrink-0" />
              )}
              <span className="min-w-0 flex-1 truncate">
                <Highlight text={row.template.name} query={query} />
              </span>
              <span className="max-w-[40%] shrink-0 truncate text-xs text-muted-foreground">
                {row.calendarName}
              </span>
              {isActive ? <Key>↵</Key> : null}
            </div>
          )
        })}
      </div>
    </div>
  )
}

/** The nearest ancestor the layer can be absolutely placed in. */
function positionedAncestor(from: HTMLElement) {
  for (
    let node = from.parentElement;
    node && node !== document.body;
    node = node.parentElement
  ) {
    if (getComputedStyle(node).position !== "static") return node
  }
  return null
}

function StartFirst({ api }: { api: TemplateUiApi }) {
  const reduced = useReducedMotion() ?? false
  const marker = useRef<HTMLSpanElement>(null)
  const formRef = useRef<HTMLFormElement | null>(null)
  const animation = useRef<Animation | null>(null)
  const [host, setHost] = useState<HTMLElement | null>(null)
  const [view, setView] = useState<View>("step")
  const [direction, setDirection] = useState<Direction>(1)
  const [query, setQuery] = useState("")
  const [fill, setFill] = useState<{ title: string } | null>(null)
  const settled = useRef(false)

  useLayoutEffect(() => {
    const form = marker.current?.closest("form") ?? null
    formRef.current = form
    setHost(form ? positionedAncestor(form) : null)
  }, [])

  // The form is out of reach while the step is up.
  useLayoutEffect(() => {
    const form = formRef.current
    if (!form) return
    form.inert = view === "step"
  }, [view])

  // The form's half of the crossfade: in from the right, out to the right.
  useLayoutEffect(() => {
    const form = formRef.current
    if (!form) return
    if (!settled.current) {
      settled.current = true
      return
    }
    animation.current?.cancel()
    const away = {
      opacity: 0,
      transform: `translateX(${reduced ? 0 : TRAVEL}px)`,
    }
    const home = { opacity: 1, transform: "translateX(0)" }
    animation.current = form.animate(
      view === "form" ? [away, home] : [home, away],
      { duration: DURATION * 1000, easing: CSS_EASE }
    )
  }, [view, reduced])

  // A title typed in the filter: written through the input, like a keystroke.
  useEffect(() => {
    if (!fill) return
    const input = api.titleRef.current
    if (!input) return
    const descriptor = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value"
    )
    input.focus()
    if (fill.title) {
      descriptor?.set?.call(input, fill.title)
      input.dispatchEvent(new Event("input", { bubbles: true }))
    }
    const end = fill.title.length
    input.setSelectionRange(end, end)
  }, [fill, api.titleRef])

  const pick = (row: Row) => {
    setDirection(1)
    setView("form")
    if (row.kind === "template") {
      api.apply(row.template)
      return
    }
    if (api.applied) api.clear()
    setFill({ title: row.title })
  }

  const back = () => {
    setDirection(-1)
    setQuery("")
    setView("step")
  }

  return (
    <>
      <span ref={marker} hidden />
      {view === "form" ? (
        <div className="-mt-1 -mb-1">
          <button
            type="button"
            onClick={back}
            className="-ml-2 inline-flex h-7 cursor-pointer items-center gap-1 rounded-[10px] px-2 text-xs font-medium text-muted-foreground outline-none select-none focus-visible:ring-2 focus-visible:ring-ring/50 active:scale-[0.97] pointer-coarse:h-9 pointer-coarse:px-3 pointer-coarse:text-[13px] [@media(hover:hover)]:hover:bg-foreground/[0.06] [@media(hover:hover)]:hover:text-foreground"
          >
            <IconArrowLeft aria-hidden className="size-3.5" />
            Modelos
          </button>
        </div>
      ) : null}
      {host
        ? createPortal(
            <AnimatePresence
              mode="popLayout"
              initial={false}
              custom={direction}
            >
              {view === "step" ? (
                <motion.div
                  key="step"
                  custom={direction}
                  variants={{
                    enter: (dir: Direction) => ({
                      opacity: 0,
                      x: reduced ? 0 : dir * TRAVEL,
                    }),
                    center: { opacity: 1, x: 0 },
                    exit: (dir: Direction) => ({
                      opacity: 0,
                      x: reduced ? 0 : -dir * TRAVEL,
                      pointerEvents: "none" as const,
                    }),
                  }}
                  initial="enter"
                  animate="center"
                  exit="exit"
                  transition={{ duration: DURATION, ease: EASE }}
                  className="absolute inset-0 z-20 flex flex-col bg-card text-card-foreground"
                >
                  <Step
                    api={api}
                    query={query}
                    onQuery={setQuery}
                    onPick={pick}
                  />
                </motion.div>
              ) : null}
            </AnimatePresence>,
            host
          )
        : null}
    </>
  )
}

function StartFirstGate({ api }: { api: TemplateUiApi }) {
  if (api.templates.length === 0) return null
  return <StartFirst api={api} />
}

export const startFirst: SheetSlots = {
  templateUi: StartFirstGate,
}
