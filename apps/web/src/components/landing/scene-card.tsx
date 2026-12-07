/*
 * The command card as the hero's scene shows it: the app's "Comandos" card,
 * drawn, not wired. The scene points a ghost cursor at its rows, so the two
 * rows it visits hand their nodes out through refs.
 *
 * The only motion inside is the pane swap, as in the real card: the calendar
 * list slides in from the side it opens toward (8px, 150ms, popLayout).
 */
import {
  IconArrowLeft,
  IconCheck,
  IconChevronRight,
  IconFolderSymlink,
  IconHistory,
  IconPencil,
  IconTrash,
} from "@tabler/icons-react"
import { AnimatePresence, m } from "motion/react"
import type { ReactNode, Ref } from "react"

import { cn } from "@workspace/ui/lib/utils"

import { Kbd } from "@/components/calendar/event-peek/key-cap"
import { calendarColorStyle } from "@/lib/calendar/colors"
import { EASE_OUT_STRONG } from "@/lib/motion"

import { CALENDARS, calendarById, type CalendarId } from "./sample-week"

const ROW =
  "flex h-9 w-full min-w-0 items-center gap-2.5 rounded-md px-2.5 text-sm transition-[background-color] duration-100 [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-muted-foreground"

function Pane({
  direction,
  reduce,
  children,
}: {
  direction: number
  reduce: boolean
  children: ReactNode
}) {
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
    >
      {children}
    </m.div>
  )
}

export function SceneCard({
  title,
  when,
  calendar,
  moving,
  hover,
  reduce,
  moveRow,
  targetRow,
  target,
}: {
  title: string
  when: string
  calendar: CalendarId
  /** The calendar list is showing instead of the actions. */
  moving: boolean
  /** The row under the ghost cursor. */
  hover: "move" | "target" | null
  reduce: boolean
  moveRow: Ref<HTMLDivElement>
  targetRow: Ref<HTMLDivElement>
  target: CalendarId
}) {
  const current = calendarById(calendar)
  return (
    <div className="flex flex-col">
      <div className="flex flex-col gap-1.5 px-4 pt-3.5 pb-3">
        <p className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
          <span
            className={cn(
              "size-2 shrink-0 rounded-full transition-[background-color] duration-200",
              calendarColorStyle(current.color).dot
            )}
          />
          <span className="truncate">{current.name}</span>
        </p>
        <p className="text-[15px] leading-snug font-medium">{title}</p>
        <p className="text-[13px] text-muted-foreground">{when}</p>
      </div>
      <div className="h-px bg-border" />
      <div className="relative overflow-hidden">
        <AnimatePresence
          initial={false}
          mode="popLayout"
          custom={moving ? 1 : -1}
        >
          {moving ? (
            <Pane key="move" direction={1} reduce={reduce}>
              <div className="flex flex-col gap-px p-1.5 pb-0">
                <div className={ROW}>
                  <IconArrowLeft />
                  Voltar
                </div>
              </div>
              <div className="mt-1.5 h-px bg-border" />
              <div className="flex flex-col gap-px p-1.5">
                {CALENDARS.map((option) => (
                  <div
                    key={option.id}
                    ref={option.id === target ? targetRow : undefined}
                    className={cn(
                      ROW,
                      option.id === target && hover === "target" && "bg-muted"
                    )}
                  >
                    <span
                      className={cn(
                        "size-2 shrink-0 rounded-full",
                        calendarColorStyle(option.color).dot
                      )}
                    />
                    <span className="min-w-0 flex-1 truncate">
                      {option.name}
                    </span>
                    {option.id === calendar ? (
                      <IconCheck className="text-foreground!" />
                    ) : null}
                  </div>
                ))}
              </div>
            </Pane>
          ) : (
            <Pane key="rows" direction={-1} reduce={reduce}>
              <div className="flex flex-col gap-px p-1.5">
                <div className={ROW}>
                  <IconPencil />
                  <span className="min-w-0 flex-1 truncate">Editar título</span>
                  <Kbd>E</Kbd>
                </div>
                <div
                  ref={moveRow}
                  className={cn(ROW, hover === "move" && "bg-muted")}
                >
                  <IconFolderSymlink />
                  <span className="min-w-0 flex-1 truncate">Mover para…</span>
                  <IconChevronRight />
                </div>
                <div className={ROW}>
                  <IconHistory />
                  <span className="min-w-0 flex-1 truncate">Ver histórico</span>
                  <Kbd>H</Kbd>
                </div>
                <div
                  className={cn(
                    ROW,
                    "text-destructive [&_svg]:text-destructive/80"
                  )}
                >
                  <IconTrash />
                  <span className="min-w-0 flex-1 truncate">
                    Excluir evento
                  </span>
                  <Kbd>⌫</Kbd>
                </div>
              </div>
            </Pane>
          )}
        </AnimatePresence>
      </div>
    </div>
  )
}
