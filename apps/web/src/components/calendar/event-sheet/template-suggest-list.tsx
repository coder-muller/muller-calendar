/* oxlint-disable jsx-a11y/prefer-tag-over-role -- the combobox list is custom rows, not a native select */
import { useLayoutEffect, useRef } from "react"
import { IconPlus } from "@tabler/icons-react"
import { m, useReducedMotion } from "motion/react"

import { cn } from "@workspace/ui/lib/utils"

import { TemplateDot } from "@/components/calendar/event-sheet/template-dot"
import { Highlight } from "@/components/search/highlight"
import type { TemplateMatch } from "@/lib/templates/suggest"

/** A row of the list: a template, or the way to make one when none fits. */
export type SuggestItem =
  | ({ kind: "template" } & TemplateMatch)
  | { kind: "create"; query: string }

const EASE_OUT = [0.23, 1, 0.32, 1] as const

export const optionId = (listId: string, index: number) =>
  `${listId}-option-${index}`

function Row({
  id,
  item,
  active,
  onChoose,
  onHover,
}: {
  id: string
  item: SuggestItem
  active: boolean
  onChoose: () => void
  onHover: () => void
}) {
  return (
    // oxlint-disable-next-line jsx-a11y/click-events-have-key-events -- keys are handled on the title input (combobox pattern)
    <div
      id={id}
      role="option"
      aria-selected={active}
      tabIndex={-1}
      data-active={active || undefined}
      // Keep the caret in the title.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onChoose}
      onMouseMove={onHover}
      className="flex min-h-9 cursor-pointer items-center gap-2 rounded-lg px-2.5 text-sm select-none pointer-coarse:min-h-11 data-active:bg-foreground/[0.06]"
    >
      {item.kind === "create" ? (
        <>
          <IconPlus
            aria-hidden
            className="size-3.5 shrink-0 text-muted-foreground"
          />
          <span className="min-w-0 flex-1 truncate">
            Criar modelo “{item.query}”
          </span>
        </>
      ) : (
        <>
          <TemplateDot calendar={item.calendar} />
          <span className="min-w-0 flex-1 truncate text-foreground/80">
            <Highlight text={item.template.name} ranges={item.ranges} />
          </span>
          {item.calendar ? (
            <span className="max-w-[38%] shrink-0 truncate text-xs text-muted-foreground">
              {item.calendar.name}
            </span>
          ) : null}
        </>
      )}
    </div>
  )
}

/**
 * The list under the title, in the look of the ⌘K "Lista": the calendar's dot,
 * the name with the matched part bold, the calendar muted at the right. It
 * fades and settles in; filtering never animates.
 */
export function SuggestList({
  listId,
  items,
  active,
  engaged,
  slash,
  query,
  onChoose,
  onHover,
}: {
  listId: string
  items: readonly SuggestItem[]
  active: number
  /** Whether the active row is "selected" (slash mode, or ↓ moved into it). */
  engaged: boolean
  slash: boolean
  query: string
  onChoose: (item: SuggestItem) => void
  onHover: (index: number) => void
}) {
  const reduced = useReducedMotion()
  const scroller = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    scroller.current
      ?.querySelector<HTMLElement>(`[id="${optionId(listId, active)}"]`)
      ?.scrollIntoView({ block: "nearest" })
  }, [active, listId])

  const none = items.every((item) => item.kind === "create")
  return (
    <m.div
      initial={reduced ? { opacity: 0 } : { opacity: 0, y: 4, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.09 } }}
      transition={{ duration: 0.12, ease: EASE_OUT }}
      style={{ transformOrigin: "top" }}
      className={cn("absolute inset-x-0 top-1 z-30")}
    >
      <div className="rounded-xl bg-popover p-1 text-popover-foreground shadow-sm ring-1 ring-foreground/10">
        {slash ? null : (
          <p className="flex items-baseline justify-between px-2.5 pt-1.5 pb-1 text-xs text-muted-foreground">
            Modelos
            <span
              aria-hidden
              className="hidden text-muted-foreground/60 pointer-fine:inline"
            >
              ↓ para escolher
            </span>
          </p>
        )}
        {slash && none ? (
          <p className="flex min-h-9 items-center px-2.5 text-sm text-muted-foreground">
            <span className="truncate">Nenhum modelo com “{query || "…"}”</span>
          </p>
        ) : null}
        <div
          ref={scroller}
          id={listId}
          role="listbox"
          aria-label="Modelos"
          data-base-ui-swipe-ignore=""
          className="flex max-h-[14.5rem] [scrollbar-width:thin] flex-col overflow-y-auto overscroll-contain"
        >
          {items.map((item, index) => (
            <Row
              key={item.kind === "create" ? "create" : item.template.id}
              id={optionId(listId, index)}
              item={item}
              active={engaged && index === active}
              onChoose={() => onChoose(item)}
              onHover={() => onHover(index)}
            />
          ))}
        </div>
      </div>
    </m.div>
  )
}
