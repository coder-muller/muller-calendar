/* oxlint-disable jsx-a11y/click-events-have-key-events, jsx-a11y/interactive-supports-focus, jsx-a11y/prefer-tag-over-role --
   ARIA combobox pattern, like the app's palette: focus stays on the input, which owns every key
   (arrows, Enter, Esc); options are pointer targets only. */
/*
 * "Encontre qualquer evento": a working copy of the search palette over a
 * dimmed week. Type, walk the results with the arrows, Enter (or a click)
 * opens the event: the palette leaves, the week comes forward and the event
 * lights up where it lives. ⌘K anywhere on the page brings the palette back.
 *
 * Timeline of an open (one gesture, so the parts overlap):
 *
 *     0  palette ............. Lead: fade + scale .98, 150ms out
 *     0  scrim ............... fades out with it, 200ms
 *    80  event flash ......... the tint lights and fades, 900ms
 *    80  "Aberto em" line .... fade + 4px rise, 200ms
 *
 * Coming back (⌘K or the button) is the same, reversed and with no delays.
 *
 * Explanation, once per visit: when the demo is half in view and nobody has
 * touched it, the first letters of the followed event's title type themselves
 * (90ms a letter). The results stay put; nothing gets opened for you.
 */
import { IconSearch, IconX } from "@tabler/icons-react"
import { AnimatePresence, m } from "motion/react"
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react"

import { cn } from "@workspace/ui/lib/utils"

import { MOD } from "@/components/search/modifier"
import { formatMinutes } from "@/lib/calendar/dates"
import { calendarColorStyle } from "@/lib/calendar/colors"
import { EASE_OUT_STRONG } from "@/lib/motion"

import { MiniWeek } from "./mini-week"
import {
  WEEK,
  calendarById,
  describeDay,
  type SampleEvent,
} from "./sample-week"
import { DEMO_CARD, Section } from "./section"
import { useStory } from "./story"
import { useSeenOnce, useTouched } from "./use-demo"

const MAX_RESULTS = 5
const TYPE_MS = 90

/** Lower case, accents off. Precomposed text keeps its length, so indexes match. */
const fold = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()

type Hit = {
  event: SampleEvent
  ranges: [number, number][]
  inDescription: boolean
}

function search(events: readonly SampleEvent[], query: string): Hit[] {
  const words = fold(query).split(/\s+/).filter(Boolean)
  if (words.length === 0) return []
  const hits: Hit[] = []
  for (const event of events) {
    const title = fold(event.title)
    const description = fold(event.description ?? "")
    const calendar = fold(calendarById(event.calendar).name)
    const ranges: [number, number][] = []
    let inDescription = false
    let all = true
    for (const word of words) {
      const at = title.indexOf(word)
      if (at >= 0) ranges.push([at, at + word.length])
      else if (description.includes(word)) inDescription = true
      else if (!calendar.includes(word)) {
        all = false
        break
      }
    }
    if (all) hits.push({ event, ranges, inDescription })
  }
  // Title matches first, earliest match first; then the week's order.
  return hits
    .toSorted(
      (a, b) =>
        (a.ranges.length ? 0 : 1) - (b.ranges.length ? 0 : 1) ||
        (a.ranges[0]?.[0] ?? 99) - (b.ranges[0]?.[0] ?? 99) ||
        a.event.day - b.event.day ||
        a.event.start - b.event.start
    )
    .slice(0, MAX_RESULTS)
}

/** Bold only, like the app: the matched letters in ink, the rest quieter. */
function Highlight({
  text,
  ranges,
}: {
  text: string
  ranges: [number, number][]
}) {
  if (ranges.length === 0) return <>{text}</>
  const sorted = ranges.toSorted((a, b) => a[0] - b[0])
  const parts: ReactNode[] = []
  let cursor = 0
  sorted.forEach(([from, to]) => {
    if (from < cursor) return
    if (from > cursor) parts.push(text.slice(cursor, from))
    parts.push(
      <b key={from} className="font-semibold text-foreground">
        {text.slice(from, to)}
      </b>
    )
    cursor = to
  })
  parts.push(text.slice(cursor))
  return <>{parts}</>
}

function shortDay(event: SampleEvent) {
  const day = WEEK.days[event.day]
  if (event.day === WEEK.today) return `Hoje, ${formatMinutes(event.start)}`
  return `${day?.short ?? ""} ${day?.date ?? ""}, ${formatMinutes(event.start)}`
}

export function SearchDemo({ reduce }: { reduce: boolean }) {
  const { events, story, follow } = useStory()
  const [query, setQuery] = useState("")
  const [active, setActive] = useState(0)
  const [opened, setOpened] = useState<{ id: string; count: number } | null>(
    null
  )
  const stage = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const seen = useSeenOnce(stage)
  const touched = useTouched(stage)
  const listId = useId()

  const hits = useMemo(() => search(events, query), [events, query])
  const suggestions = useMemo(() => {
    const rest = events.filter((event) => event.id !== story?.id)
    return [...(story ? [story] : []), ...rest.slice(0, 3)]
  }, [events, story])
  const rows: Hit[] = query.trim()
    ? hits
    : suggestions.map((event) => ({ event, ranges: [], inDescription: false }))
  const activeRow = Math.min(active, Math.max(0, rows.length - 1))

  // The explanation: type the first word of the followed event, once.
  const word = story ? fold(story.title).split(/\s+/)[0]?.slice(0, 5) : ""
  useEffect(() => {
    if (!seen || touched || reduce || !word || opened) return undefined
    let typed = 0
    const timer = setInterval(() => {
      typed += 1
      setQuery(word.slice(0, typed))
      setActive(0)
      if (typed >= word.length) clearInterval(timer)
    }, TYPE_MS)
    return () => clearInterval(timer)
    // Runs once, when the demo is first seen: later changes of the followed
    // event or a first touch must not restart the typing.
    // oxlint-disable-next-line react/exhaustive-effect-dependencies, react-hooks/exhaustive-deps
  }, [seen])

  // ⌘K anywhere on the page: back to the palette, focused.
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key.toLowerCase() !== "k" || !(event.metaKey || event.ctrlKey))
        return
      event.preventDefault()
      setOpened(null)
      stage.current?.scrollIntoView({
        behavior: reduce ? "auto" : "smooth",
        block: "center",
      })
      requestAnimationFrame(() => input.current?.focus({ preventScroll: true }))
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [reduce])

  const open = (event: SampleEvent) => {
    follow(event.id)
    setOpened((current) => ({ id: event.id, count: (current?.count ?? 0) + 1 }))
  }

  const reopen = () => {
    setOpened(null)
    requestAnimationFrame(() => input.current?.focus({ preventScroll: true }))
  }

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault()
      if (rows.length === 0) return
      const delta = event.key === "ArrowDown" ? 1 : -1
      setActive((activeRow + delta + rows.length) % rows.length)
    } else if (event.key === "Enter") {
      const row = rows[activeRow]
      if (row) {
        event.preventDefault()
        open(row.event)
      }
    } else if (event.key === "Escape" && query) {
      event.preventDefault()
      setQuery("")
      setActive(0)
    }
  }

  const openedEvent = opened
    ? events.find((event) => event.id === opened.id)
    : undefined

  return (
    <Section
      id="busca"
      align="center"
      title="Encontre qualquer evento."
      body={
        <>
          Títulos, descrições e links de todos os calendários do espaço, em uma
          busca só. Experimente aqui
          <span className="pointer-coarse:hidden">
            {" "}
            ou aperte{" "}
            <kbd className="rounded-[5px] border border-border bg-card px-1 font-sans text-[0.85em] text-foreground">
              {MOD.trim()}K
            </kbd>
          </span>
          .
        </>
      }
    >
      <div
        ref={stage}
        className={cn(
          DEMO_CARD,
          "relative isolate mx-auto h-[440px] max-w-[880px] overflow-hidden p-4 sm:h-[460px] sm:p-6"
        )}
      >
        <MiniWeek
          events={events}
          highlight={openedEvent?.id}
          pulse={opened?.count}
          className={cn(
            "h-full transition-opacity duration-200 ease-[var(--ease-out-strong)]",
            opened ? "opacity-100" : "opacity-40"
          )}
        />

        <AnimatePresence initial={false}>
          {opened && openedEvent ? (
            <m.div
              key="opened"
              initial={{ opacity: 0, y: reduce ? 0 : 4 }}
              animate={{
                opacity: 1,
                y: 0,
                transition: {
                  duration: 0.2,
                  delay: reduce ? 0 : 0.08,
                  ease: EASE_OUT_STRONG,
                },
              }}
              exit={{ opacity: 0, transition: { duration: 0.12 } }}
              className="absolute inset-x-3 bottom-3 z-20 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-[12px] bg-popover py-2 pr-2 pl-3.5 text-sm shadow-[0_0_0_1px_oklch(0_0_0/0.07),0_8px_24px_-8px_oklch(0_0_0/0.16)] sm:inset-x-auto sm:left-1/2 sm:w-max sm:max-w-[calc(100%-24px)] sm:-translate-x-1/2 dark:shadow-[0_0_0_1px_oklch(1_0_0/0.09),0_8px_24px_-8px_oklch(0_0_0/0.6)]"
            >
              <span className="flex min-w-0 items-center gap-2">
                <span
                  aria-hidden
                  className={cn(
                    "size-2 shrink-0 rounded-full",
                    calendarColorStyle(calendarById(openedEvent.calendar).color)
                      .dot
                  )}
                />
                <span className="min-w-0 truncate">
                  <span className="font-medium">{openedEvent.title}</span>
                  <span className="text-muted-foreground">
                    {" "}
                    · {describeDay(openedEvent.day)}
                  </span>
                </span>
              </span>
              <button
                type="button"
                onClick={reopen}
                className="flex h-8 shrink-0 items-center gap-2 rounded-md px-2.5 text-[13px] font-medium transition-[background-color,scale] duration-150 ease-[var(--ease-out-strong)] outline-none focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.96] pointer-coarse:h-10 [@media(hover:hover)]:hover:bg-muted"
              >
                Pesquisar de novo
                <kbd className="text-xs text-muted-foreground pointer-coarse:hidden">
                  {MOD}K
                </kbd>
              </button>
            </m.div>
          ) : null}
        </AnimatePresence>

        <AnimatePresence initial={false}>
          {opened ? null : (
            <m.div
              key="palette"
              initial={{ opacity: 0, scale: reduce ? 1 : 0.98 }}
              animate={{
                opacity: 1,
                scale: 1,
                transition: { duration: 0.16, ease: EASE_OUT_STRONG },
              }}
              exit={{
                opacity: 0,
                scale: reduce ? 1 : 0.98,
                transition: { duration: 0.15, ease: EASE_OUT_STRONG },
              }}
              style={{ transformOrigin: "top center" }}
              className="absolute top-6 left-1/2 z-20 flex w-[min(560px,calc(100%-24px))] -translate-x-1/2 flex-col overflow-hidden rounded-[14px] bg-popover text-popover-foreground shadow-[0_0_0_1px_oklch(0_0_0/0.07),0_2px_4px_oklch(0_0_0/0.03),0_16px_40px_-12px_oklch(0_0_0/0.18),0_40px_100px_-32px_oklch(0_0_0/0.22)] sm:top-10 dark:shadow-[0_0_0_1px_oklch(1_0_0/0.09),0_16px_40px_-12px_oklch(0_0_0/0.6),0_40px_100px_-32px_oklch(0_0_0/0.7)]"
            >
              <div className="flex h-14 shrink-0 items-center gap-3 px-4">
                <IconSearch
                  aria-hidden
                  className="size-[18px] shrink-0 text-muted-foreground/70"
                  stroke={1.75}
                />
                <input
                  ref={input}
                  value={query}
                  onChange={(event) => {
                    setQuery(event.target.value)
                    setActive(0)
                  }}
                  onKeyDown={onKeyDown}
                  role="combobox"
                  aria-expanded="true"
                  aria-controls={listId}
                  aria-activedescendant={
                    rows[activeRow] ? `${listId}-${activeRow}` : undefined
                  }
                  aria-label="Pesquisar eventos"
                  placeholder="Pesquisar eventos"
                  autoComplete="off"
                  spellCheck={false}
                  enterKeyHint="go"
                  className="h-full min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground/60"
                />
                {query ? (
                  <button
                    type="button"
                    aria-label="Limpar a pesquisa"
                    onClick={() => {
                      setQuery("")
                      setActive(0)
                      input.current?.focus()
                    }}
                    className="grid size-8 place-items-center rounded-md text-muted-foreground transition-[background-color,scale] duration-150 ease-[var(--ease-out-strong)] outline-none focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.96] [@media(hover:hover)]:hover:bg-muted"
                  >
                    <IconX aria-hidden className="size-3.5" />
                  </button>
                ) : (
                  <kbd className="flex h-5 shrink-0 items-center rounded-[6px] bg-muted px-1.5 text-xs whitespace-nowrap text-muted-foreground pointer-coarse:hidden">
                    {MOD}K
                  </kbd>
                )}
              </div>
              <div className="border-t border-border/70 p-1.5">
                {query.trim() ? null : (
                  <p className="px-3 pt-1.5 pb-1 text-xs text-muted-foreground">
                    Recentes
                  </p>
                )}
                <div
                  id={listId}
                  role="listbox"
                  aria-label="Resultados"
                  onMouseDown={(event) => event.preventDefault()}
                >
                  {rows.map((row, index) => (
                    <div
                      key={row.event.id}
                      id={`${listId}-${index}`}
                      role="option"
                      aria-selected={index === activeRow}
                      onPointerMove={() => setActive(index)}
                      onClick={() => open(row.event)}
                      className={cn(
                        "flex h-10 cursor-default items-center gap-3 rounded-[8px] px-3 pointer-coarse:h-12",
                        index === activeRow && "bg-muted"
                      )}
                    >
                      <span
                        aria-hidden
                        className={cn(
                          "size-1.5 shrink-0 rounded-full",
                          calendarColorStyle(
                            calendarById(row.event.calendar).color
                          ).dot
                        )}
                      />
                      <span className="min-w-0 flex-1 truncate text-sm text-foreground/85">
                        <Highlight text={row.event.title} ranges={row.ranges} />
                        {row.inDescription && !row.ranges.length ? (
                          <span className="text-muted-foreground">
                            {" "}
                            · na descrição
                          </span>
                        ) : null}
                      </span>
                      <span className="shrink-0 text-[13px] whitespace-nowrap text-muted-foreground tabular-nums">
                        {shortDay(row.event)}
                      </span>
                    </div>
                  ))}
                  {rows.length === 0 ? (
                    <div role="status" className="px-3 py-6 text-center">
                      <p className="truncate text-sm text-foreground/85">
                        Nada encontrado para “{query.trim()}”
                      </p>
                      <p className="mt-1 text-[13px] text-muted-foreground">
                        Tente “conciliação”, “Lumen” ou “equipe”.
                      </p>
                    </div>
                  ) : null}
                </div>
              </div>
            </m.div>
          )}
        </AnimatePresence>
      </div>
    </Section>
  )
}
