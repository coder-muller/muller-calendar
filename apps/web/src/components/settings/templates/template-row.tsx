import { memo, useMemo, type ComponentProps } from "react"
import { m } from "motion/react"
import { IconChevronRight } from "@tabler/icons-react"
import type { CalendarColor } from "api/calendar-shared"

import { CalendarDot } from "@/components/calendar/calendar-dot"
import { LAYOUT_TRANSITION } from "@/components/settings/members/row-motion"
import type { Template } from "@/lib/templates/types"

import {
  ChipText,
  NoCalendarDot,
  ROW_CHIP,
  fieldCountLabel,
  summarize,
} from "./parts"

const ROW_LAYOUT =
  "flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left sm:px-5 md:gap-3.5"

/**
 * One template: its calendar's dot (a neutral one when it has none), name,
 * title with the fields as chips, and how many fields it asks for. Memoized
 * with its parse, so typing in the search or a refetch that changes nothing
 * costs a row nothing.
 */
export const TemplateRow = memo(function TemplateRow({
  template,
  color,
  instant,
  reduce,
  variants,
  registerButton,
  onOpen,
}: {
  template: Template
  color: CalendarColor | null
  /** The list is being filtered: rows come and go without a transition. */
  instant: boolean
  reduce: boolean
  variants: ComponentProps<typeof m.li>["variants"]
  registerButton: (id: string, node: HTMLButtonElement | null) => void
  onOpen: (id: string) => void
}) {
  const summary = useMemo(
    () => summarize(template),
    // Only the text matters, not the usage counters that change on each use.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
    [template.title, template.description]
  )

  // A title that only repeats the name says nothing more.
  const plain =
    summary.fields.length === 0 &&
    (summary.statics[0] ?? "").trim() === template.name.trim()

  return (
    <m.li
      layout={reduce || instant ? false : "position"}
      transition={LAYOUT_TRANSITION}
      variants={variants}
      custom={instant}
      initial={instant ? false : "hidden"}
      animate="show"
      exit="exit"
      className="overflow-hidden bg-card"
    >
      <button
        ref={(node) => registerButton(template.id, node)}
        type="button"
        onClick={() => onOpen(template.id)}
        aria-haspopup="dialog"
        className={`${ROW_LAYOUT} cursor-pointer transition-colors duration-150 outline-none [-webkit-tap-highlight-color:transparent] hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-inset active:bg-muted/70`}
      >
        {color ? <CalendarDot color={color} /> : <NoCalendarDot />}
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-sm leading-5 font-medium">
            {template.name}
          </span>
          {plain ? null : (
            <span className="h-5 truncate text-[13px] leading-5 text-muted-foreground">
              <ChipText
                statics={summary.statics}
                fields={summary.fields}
                chipClassName={ROW_CHIP}
              />
            </span>
          )}
        </span>
        <span className="shrink-0 text-[13px] text-muted-foreground tabular-nums max-sm:hidden">
          {fieldCountLabel(summary.count)}
        </span>
        <IconChevronRight
          aria-hidden
          className="size-4 shrink-0 text-muted-foreground/60"
        />
      </button>
    </m.li>
  )
})
