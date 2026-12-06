import { useId, useState } from "react"
import { IconChevronDown } from "@tabler/icons-react"

import { cn } from "@workspace/ui/lib/utils"

import {
  formatCount,
  groupSkipped,
  SKIP_REASON_LABEL,
  skippedDate,
  type SkippedItem,
} from "@/components/settings/import/format"

/** Skipped events grouped by why: label and count, then one line each. */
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
        <section key={reason}>
          <h4 className="text-sm font-medium">
            {SKIP_REASON_LABEL[reason]}{" "}
            <span className="font-normal text-muted-foreground tabular-nums">
              {formatCount(list.length)}
            </span>
          </h4>
          <ul className="mt-2 flex flex-col">
            {list.map((item, index) => (
              <li
                // oxlint-disable-next-line react/no-array-index-key -- the same event can be listed twice (two files); the list never reorders
                key={index}
                className="flex min-h-9 items-baseline justify-between gap-4 border-t py-2 text-[13px] first:border-t-0 first:pt-0"
              >
                <span className="min-w-0 truncate">{item.title}</span>
                <span className="shrink-0 text-muted-foreground tabular-nums">
                  {showCalendar && item.calendar ? `${item.calendar}, ` : ""}
                  {skippedDate(item.start)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {extra > 0 ? (
        <p className="text-[13px] text-muted-foreground">
          e mais {formatCount(extra)}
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
        className="-mx-2 flex min-h-10 items-center gap-1.5 rounded-lg px-2 text-[13px] font-medium text-foreground outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 active:bg-muted"
      >
        {text}
        <IconChevronDown
          aria-hidden
          className={cn(
            "size-4 text-muted-foreground transition-transform duration-150",
            open && "rotate-180"
          )}
        />
      </button>
      <div id={panelId} hidden={!open}>
        {open ? (
          <div className="mt-1 rounded-lg bg-muted/50 p-3.5">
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
