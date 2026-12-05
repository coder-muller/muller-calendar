import { Fragment } from "react"

import { cn } from "@workspace/ui/lib/utils"

import type { Range } from "./engine"

/**
 * Text with its matched ranges marked. Ink only: the hit gets full ink and a
 * faint ink wash, never a colour, so it reads in both themes without adding
 * an accent to the interface.
 */
export function Highlight({
  text,
  ranges,
  className,
}: {
  text: string
  ranges: readonly Range[]
  className?: string
}) {
  if (ranges.length === 0) return <span className={className}>{text}</span>
  const parts: React.ReactNode[] = []
  let cursor = 0
  ranges.forEach(([start, end], i) => {
    if (start > cursor) parts.push(<Fragment key={`t${i}`}>{text.slice(cursor, start)}</Fragment>)
    parts.push(
      <mark
        key={`m${i}`}
        className="rounded-[3px] bg-foreground/[0.09] text-foreground [box-decoration-break:clone] dark:bg-foreground/[0.14]"
      >
        {text.slice(start, end)}
      </mark>
    )
    cursor = end
  })
  if (cursor < text.length) parts.push(<Fragment key="tail">{text.slice(cursor)}</Fragment>)
  return <span className={cn(className)}>{parts}</span>
}
