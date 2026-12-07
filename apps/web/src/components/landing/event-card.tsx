/*
 * The hero's command card: the landing's copy of the app's "Comandos" card.
 * Same rows, same keys (E, H, ⌫, Esc), same drill-in to "Mover para…".
 *
 * Motion: the card pops from the side of the event it belongs to (scale
 * 0.97 + fade, 160ms, origin on that side) and leaves in 110ms. Inside, only
 * the action pane swaps (8px slide, popLayout), like the real card.
 */
import {
  IconArrowLeft,
  IconCheck,
  IconChevronRight,
  IconFolderSymlink,
  IconHistory,
  IconPencil,
  IconTrash,
  IconVideo,
} from "@tabler/icons-react"
import { AnimatePresence, m, useIsPresent } from "motion/react"
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from "react"

import { cn } from "@workspace/ui/lib/utils"

import { Kbd } from "@/components/calendar/event-peek/key-cap"
import { formatMinutes } from "@/lib/calendar/dates"
import { calendarColorStyle } from "@/lib/calendar/colors"
import { EASE_OUT_STRONG } from "@/lib/motion"

import {
  CALENDARS,
  calendarById,
  describeDay,
  type CalendarId,
  type SampleEvent,
} from "./sample-week"

type CardView = "rows" | "move"

/** How long the armed delete waits for its second press. */
const ARMED_MS = 2800

const ROW =
  "flex h-9 w-full min-w-0 items-center gap-2.5 rounded-md px-2.5 text-left text-sm outline-none select-none transition-[background-color,color] duration-100 hover:bg-muted focus-visible:bg-muted active:bg-muted [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-muted-foreground pointer-coarse:h-11"

function Pane({
  direction,
  reduce,
  children,
}: {
  direction: number
  reduce: boolean
  children: ReactNode
}) {
  const present = useIsPresent()
  const shift = reduce ? 0 : 8
  return (
    <m.div
      custom={direction}
      variants={{
        enter: (dir: number) => ({ opacity: 0, x: dir * shift }),
        center: {
          opacity: 1,
          x: 0,
          transition: { duration: 0.15, ease: EASE_OUT_STRONG },
        },
        exit: (dir: number) => ({
          opacity: 0,
          x: -dir * shift,
          transition: { duration: 0.1, ease: EASE_OUT_STRONG },
        }),
      }}
      initial="enter"
      animate="center"
      exit="exit"
      inert={!present}
    >
      {children}
    </m.div>
  )
}

export function EventCard({
  event,
  editing,
  reduce,
  side,
  style,
  onEdit,
  onRename,
  onMove,
  onHistory,
  onDelete,
  onClose,
}: {
  event: SampleEvent
  /** The title is an input (a new event opens this way). */
  editing: boolean
  reduce: boolean
  /** Where the event sits relative to the card: the card grows from there. */
  side: "left" | "right" | "top" | "bottom"
  style: CSSProperties
  onEdit: (on: boolean) => void
  onRename: (title: string) => void
  onMove: (calendar: CalendarId) => void
  onHistory: () => void
  onDelete: () => void
  onClose: () => void
}) {
  const calendar = calendarById(event.calendar)
  const color = calendarColorStyle(calendar.color)
  const [nav, setNav] = useState<{ view: CardView; direction: number }>({
    view: "rows",
    direction: 1,
  })
  const [armed, setArmed] = useState(false)
  const [draft, setDraft] = useState(event.title)
  const root = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const present = useIsPresent()

  // The armed delete disarms on its own, so a stray ⌫ later is harmless.
  useEffect(() => {
    if (!armed) return undefined
    const timer = setTimeout(() => setArmed(false), ARMED_MS)
    return () => clearTimeout(timer)
  }, [armed])

  // Focus lands inside the card when it opens and follows the pane swap.
  useEffect(() => {
    if (editing) {
      input.current?.focus()
      input.current?.select()
      return
    }
    const target = root.current?.querySelector<HTMLElement>(
      nav.view === "move" ? "[data-current]" : "[data-first]"
    )
    target?.focus({ preventScroll: true })
  }, [editing, nav.view])

  const commit = () => {
    const title = draft.trim()
    onRename(title || "Sem título")
    onEdit(false)
  }

  const onKeyDown = (keyEvent: KeyboardEvent<HTMLDivElement>) => {
    if (!present) return
    const typing = keyEvent.target instanceof HTMLInputElement
    if (keyEvent.key === "Escape") {
      keyEvent.preventDefault()
      keyEvent.stopPropagation()
      if (typing) {
        setDraft(event.title)
        onEdit(false)
      } else if (nav.view === "move") setNav({ view: "rows", direction: -1 })
      else onClose()
      return
    }
    if (typing || keyEvent.metaKey || keyEvent.ctrlKey || keyEvent.altKey)
      return
    const key = keyEvent.key.toLowerCase()
    if (key === "e") {
      keyEvent.preventDefault()
      setDraft(event.title)
      onEdit(true)
    } else if (key === "h") {
      keyEvent.preventDefault()
      onHistory()
    } else if (key === "backspace" || key === "delete") {
      keyEvent.preventDefault()
      if (armed) onDelete()
      else setArmed(true)
    }
  }

  const origin = {
    left: "left center",
    right: "right center",
    top: "center top",
    bottom: "center bottom",
  }[side]

  return (
    <m.div
      ref={root}
      // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- a non-modal card anchored to its event; <dialog> would add top-layer rules it does not want
      role="dialog"
      aria-label={event.title}
      onKeyDown={onKeyDown}
      initial={{ opacity: 0, scale: reduce ? 1 : 0.97 }}
      animate={{
        opacity: 1,
        scale: 1,
        transition: { duration: reduce ? 0.12 : 0.16, ease: EASE_OUT_STRONG },
      }}
      exit={{
        opacity: 0,
        scale: reduce ? 1 : 0.98,
        transition: { duration: 0.11, ease: EASE_OUT_STRONG },
      }}
      style={{ ...style, transformOrigin: origin }}
      inert={!present}
      className="absolute z-30 w-[min(288px,calc(100%-16px))] overflow-hidden rounded-[12px] bg-popover text-left text-popover-foreground shadow-[0_0_0_1px_oklch(0_0_0/0.07),0_2px_4px_oklch(0_0_0/0.03),0_16px_40px_-12px_oklch(0_0_0/0.18)] dark:shadow-[0_0_0_1px_oklch(1_0_0/0.09),0_16px_40px_-12px_oklch(0_0_0/0.6)]"
    >
      <div className="flex flex-col gap-1.5 px-4 pt-3.5 pb-3">
        <p className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
          <span
            aria-hidden
            className={cn(
              "size-2 shrink-0 rounded-full transition-[background-color] duration-200",
              color.dot
            )}
          />
          <span className="truncate">{calendar.name}</span>
        </p>
        {editing ? (
          <input
            ref={input}
            value={draft}
            aria-label="Título do evento"
            placeholder="Adicione um título"
            maxLength={80}
            onChange={(change) => setDraft(change.target.value)}
            onBlur={commit}
            onKeyDown={(keyEvent) => {
              if (keyEvent.key === "Enter") {
                keyEvent.preventDefault()
                commit()
              }
            }}
            className="-mx-1 h-7 rounded-md bg-muted/70 px-1 text-base leading-snug font-medium outline-none placeholder:text-muted-foreground/70 focus-visible:ring-2 focus-visible:ring-ring sm:text-[15px]"
          />
        ) : (
          <h3 className="text-[15px] leading-snug font-medium text-pretty [overflow-wrap:anywhere]">
            <span className="line-clamp-2">{event.title}</span>
          </h3>
        )}
        <p className="text-[13px] text-muted-foreground">
          <span>{describeDay(event.day)}</span>
          <span className="font-mono tabular-nums">
            {" "}
            · {formatMinutes(event.start)} –{" "}
            {formatMinutes(event.start + event.minutes)}
          </span>
        </p>
        {event.meeting ? (
          <p className="flex items-center gap-1.5 text-[13px] text-muted-foreground">
            <IconVideo aria-hidden className="size-3.5" />
            Google Meet
          </p>
        ) : null}
      </div>

      <div className="h-px bg-border" />

      <div className="relative overflow-hidden">
        <AnimatePresence
          initial={false}
          mode="popLayout"
          custom={nav.direction}
        >
          {nav.view === "move" ? (
            <Pane key="move" direction={nav.direction} reduce={reduce}>
              <div className="flex flex-col gap-px p-1.5 pb-0">
                <button
                  type="button"
                  className={ROW}
                  onClick={() => setNav({ view: "rows", direction: -1 })}
                >
                  <IconArrowLeft />
                  <span className="min-w-0 flex-1 truncate">Voltar</span>
                </button>
              </div>
              <div className="mt-1.5 h-px bg-border" />
              <div
                // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- a list of rows, not a form's fieldset
                role="group"
                aria-label="Mover para"
                className="flex flex-col gap-px p-1.5"
              >
                {CALENDARS.map((option) => {
                  const current = option.id === event.calendar
                  return (
                    <button
                      key={option.id}
                      type="button"
                      aria-current={current ? "true" : undefined}
                      data-current={current ? "" : undefined}
                      onClick={() => {
                        onMove(option.id)
                        setNav({ view: "rows", direction: -1 })
                      }}
                      className={ROW}
                    >
                      <span
                        aria-hidden
                        className={cn(
                          "size-2 shrink-0 rounded-full",
                          calendarColorStyle(option.color).dot
                        )}
                      />
                      <span className="min-w-0 flex-1 truncate">
                        {option.name}
                      </span>
                      {current ? (
                        <IconCheck aria-hidden className="text-foreground!" />
                      ) : null}
                    </button>
                  )
                })}
              </div>
            </Pane>
          ) : (
            <Pane key="rows" direction={nav.direction} reduce={reduce}>
              <div className="flex flex-col gap-px p-1.5">
                <button
                  type="button"
                  data-first=""
                  aria-keyshortcuts="E"
                  onClick={() => {
                    setDraft(event.title)
                    onEdit(true)
                  }}
                  className={ROW}
                >
                  <IconPencil />
                  <span className="min-w-0 flex-1 truncate">Editar título</span>
                  <Kbd>E</Kbd>
                </button>
                <button
                  type="button"
                  onClick={() => setNav({ view: "move", direction: 1 })}
                  className={ROW}
                >
                  <IconFolderSymlink />
                  <span className="min-w-0 flex-1 truncate">Mover para…</span>
                  <IconChevronRight aria-hidden />
                </button>
                <button
                  type="button"
                  aria-keyshortcuts="H"
                  onClick={onHistory}
                  className={ROW}
                >
                  <IconHistory />
                  <span className="min-w-0 flex-1 truncate">Ver histórico</span>
                  <Kbd>H</Kbd>
                </button>
                <button
                  type="button"
                  aria-keyshortcuts="Delete Backspace"
                  onClick={() => (armed ? onDelete() : setArmed(true))}
                  className={cn(
                    ROW,
                    "text-destructive hover:bg-destructive/10 focus-visible:bg-destructive/10 active:bg-destructive/10 [&_svg]:text-destructive/80",
                    armed && "bg-destructive/10"
                  )}
                >
                  <IconTrash />
                  <span className="min-w-0 flex-1 truncate" aria-live="polite">
                    {armed
                      ? "Pressione de novo para excluir"
                      : "Excluir evento"}
                  </span>
                  {armed ? null : <Kbd>⌫</Kbd>}
                </button>
              </div>
            </Pane>
          )}
        </AnimatePresence>
      </div>
    </m.div>
  )
}
