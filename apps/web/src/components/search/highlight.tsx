import { Fragment } from "react"

import type { Range } from "@/lib/calendar/event-search"

/**
 * Text with its matched ranges in semibold full ink. Weight only, no
 * background and no colour, so it reads in both themes.
 */
export function Highlight({
  text,
  ranges,
}: {
  text: string
  ranges: readonly Range[]
}) {
  if (ranges.length === 0) return <span>{text}</span>
  const parts: React.ReactNode[] = []
  let cursor = 0
  ranges.forEach(([start, end]) => {
    if (start > cursor) {
      parts.push(
        <Fragment key={`t${start}`}>{text.slice(cursor, start)}</Fragment>
      )
    }
    parts.push(
      <mark
        key={`m${start}`}
        className="bg-transparent font-semibold text-foreground"
      >
        {text.slice(start, end)}
      </mark>
    )
    cursor = end
  })
  if (cursor < text.length) {
    parts.push(<Fragment key="tail">{text.slice(cursor)}</Fragment>)
  }
  return <span>{parts}</span>
}
