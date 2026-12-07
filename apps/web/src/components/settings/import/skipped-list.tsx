import { useId, useRef, useState } from "react"
import { IconChevronDown } from "@tabler/icons-react"

import { cn } from "@workspace/ui/lib/utils"

import {
  groupSkipped,
  SKIP_REASON_LABEL,
  skippedDate,
  type SkippedItem,
} from "@/components/settings/import/format"
import { formatCount } from "@/lib/format"

/** A group shows this many lines; "Mostrar todos" opens the rest in a scroll area. */
const PREVIEW = 6

function SkippedLine({
  item,
  showCalendar,
}: {
  item: SkippedItem
  showCalendar: boolean
}) {
  const date = skippedDate(item.start)
  return (
    <li
      // Long lists skip painting what is off screen.
      className="flex min-h-9 flex-col gap-0.5 border-t py-2 text-[13px] [contain-intrinsic-size:auto_52px] [content-visibility:auto] first:border-t-0 first:pt-0 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4 sm:[contain-intrinsic-size:auto_36px]"
    >
      <span className="min-w-0 truncate" title={item.title}>
        <bdi>{item.title}</bdi>
      </span>
      <span className="flex min-w-0 items-baseline gap-1 text-muted-foreground tabular-nums sm:shrink-0">
        {showCalendar && item.calendar ? (
          <>
            <span className="truncate sm:max-w-48" title={item.calendar}>
              <bdi>{item.calendar}</bdi>
            </span>
            <span aria-hidden>·</span>
          </>
        ) : null}
        <span className="shrink-0 whitespace-nowrap">{date}</span>
      </span>
    </li>
  )
}

function SkippedGroupList({
  reason,
  items,
  showCalendar,
}: {
  reason: keyof typeof SKIP_REASON_LABEL
  items: readonly SkippedItem[]
  showCalendar: boolean
}) {
  const [all, setAll] = useState(false)
  const listRef = useRef<HTMLUListElement>(null)
  const shown = all ? items : items.slice(0, PREVIEW)
  const hidden = items.length - shown.length

  return (
    <section>
      <h4 className="text-sm font-medium">
        {SKIP_REASON_LABEL[reason]}{" "}
        <span className="font-normal text-muted-foreground tabular-nums">
          {formatCount(items.length)}
        </span>
      </h4>
      <ul
        ref={listRef}
        tabIndex={all ? -1 : undefined}
        className={cn(
          "mt-2 flex flex-col outline-none",
          all && "max-h-80 overflow-y-auto overscroll-contain"
        )}
      >
        {shown.map((item, index) => (
          <SkippedLine
            // oxlint-disable-next-line react/no-array-index-key -- the same event can be listed twice (two files); the list never reorders
            key={index}
            item={item}
            showCalendar={showCalendar}
          />
        ))}
      </ul>
      {hidden > 0 ? (
        <button
          type="button"
          onClick={() => {
            setAll(true)
            // The button leaves with this click: focus moves to the list.
            requestAnimationFrame(() =>
              listRef.current?.focus({ preventScroll: true })
            )
          }}
          className="-mx-2 mt-1 min-h-11 rounded-lg px-2 text-[13px] font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 active:text-foreground sm:min-h-10"
        >
          Mostrar todos ({formatCount(items.length)})
        </button>
      ) : null}
    </section>
  )
}

/** Skipped events grouped by why: label and count, then a few lines each. */
function SkippedList({
  items,
  extra,
  showCalendar,
}: {
  items: readonly SkippedItem[]
  /** Skipped but not listed (the server lists only so many). */
  extra: number
  showCalendar: boolean
}) {
  return (
    <div className="flex flex-col gap-5">
      {groupSkipped(items).map(({ reason, items: list }) => (
        <SkippedGroupList
          key={reason}
          reason={reason}
          items={list}
          showCalendar={showCalendar}
        />
      ))}
      {extra > 0 ? (
        <p className="text-[13px] text-muted-foreground tabular-nums">
          e mais {formatCount(extra)} sem detalhe
        </p>
      ) : null}
    </div>
  )
}

/** A one-line toggle that opens the skipped list under it. */
export function SkippedDisclosure({
  count,
  items,
  tense,
  showCalendar = false,
  className,
}: {
  /** Everything skipped, listed or not. */
  count: number
  items: readonly SkippedItem[]
  tense: "future" | "past"
  showCalendar?: boolean
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const panelId = useId()
  const text =
    tense === "future"
      ? `${formatCount(count)} ${count === 1 ? "não será importado" : "não serão importados"}`
      : `${formatCount(count)} ${count === 1 ? "evento não importado" : "eventos não importados"}`

  return (
    <div className={className}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
        className="-mx-2 flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-[13px] font-medium text-foreground tabular-nums outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 active:bg-muted sm:min-h-10"
      >
        {text}
        <IconChevronDown
          aria-hidden
          className={cn(
            "size-4 text-muted-foreground transition-transform duration-150 ease-(--ease-out-strong) motion-reduce:transition-none",
            open && "rotate-180"
          )}
        />
      </button>
      <div id={panelId} hidden={!open}>
        {open ? (
          <div className="mt-1 animate-quiet-fade rounded-lg bg-muted/50 p-3.5">
            <SkippedList
              items={items}
              extra={Math.max(0, count - items.length)}
              showCalendar={showCalendar}
            />
          </div>
        ) : null}
      </div>
    </div>
  )
}
