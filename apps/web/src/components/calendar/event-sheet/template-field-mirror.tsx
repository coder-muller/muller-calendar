import { memo } from "react"

import { cn } from "@workspace/ui/lib/utils"

import { markSpans, type FieldRange } from "@/lib/templates/fields"

/** A highlight inside one line, offsets relative to the line's start. */
type LineMark = { start: number; end: number; filled: boolean }

const MARK =
  "rounded-[4px] [box-decoration-break:clone] text-inherit transition-colors duration-[120ms] ease-out motion-reduce:transition-none"
const MARK_FILLED = "bg-foreground/[0.07]"
const MARK_UNFILLED =
  "bg-foreground/[0.06] text-muted-foreground underline decoration-foreground/35 decoration-dotted underline-offset-[5px]"

function sameMarks(a: readonly LineMark[], b: readonly LineMark[]) {
  if (a === b) return true
  if (a.length !== b.length) return false
  return a.every((mark, index) => {
    const other = b[index]
    return (
      other !== undefined &&
      mark.start === other.start &&
      mark.end === other.end &&
      mark.filled === other.filled
    )
  })
}

/**
 * One line of the text with its highlights. Memoised on what it paints, so a
 * keystroke re-renders the line being typed in and no other.
 */
const MirrorLine = memo(
  function MirrorLine({
    text,
    marks,
    dimmed,
    newline,
  }: {
    text: string
    marks: readonly LineMark[]
    dimmed: boolean
    newline: boolean
  }) {
    const parts: React.ReactNode[] = []
    let at = 0
    marks.forEach((mark, index) => {
      if (mark.start > at) parts.push(text.slice(at, mark.start))
      parts.push(
        // Marks are positional: their order is their identity, and a stable
        // element is what lets the background fade between states.
        <mark
          // oxlint-disable-next-line react/no-array-index-key
          key={index}
          className={cn(MARK, mark.filled ? MARK_FILLED : MARK_UNFILLED)}
        >
          {text.slice(mark.start, mark.end)}
        </mark>
      )
      at = mark.end
    })
    parts.push(text.slice(at))
    if (newline) parts.push("\n")
    return (
      <span
        className={cn(
          "transition-opacity duration-[120ms] ease-out motion-reduce:transition-none",
          dimmed && "opacity-40"
        )}
      >
        {parts}
      </span>
    )
  },
  (before, after) =>
    before.text === after.text &&
    before.dimmed === after.dimmed &&
    before.newline === after.newline &&
    sameMarks(before.marks, after.marks)
)

type Line = { start: number; text: string; marks: LineMark[] }

/** The text cut into lines, each with the part of every highlight inside it. */
function cutLines(text: string, ranges: readonly FieldRange[]) {
  const spans = markSpans(ranges)
  const lines: Line[] = []
  let start = 0
  let first = 0
  for (const line of text.split("\n")) {
    const end = start + line.length
    // Spans are ordered and apart; one that ends before this line is done.
    while (spans[first] && spans[first].end <= start) first++
    const marks: LineMark[] = []
    for (let at = first; spans[at] && spans[at].start < end; at++) {
      const span = spans[at]
      const from = Math.max(span.start, start)
      const to = Math.min(span.end, end)
      if (to > from) {
        marks.push({
          start: from - start,
          end: to - start,
          filled: span.filled,
        })
      }
    }
    lines.push({ start, text: line, marks })
    start = end + 1
  }
  return lines
}

/**
 * The text cut into lines (each one can fade) and at the spots, each one a
 * `<mark>`; a list's items are one mark each, its markers left plain. Painted
 * behind the transparent text of the real field, so it is purely visual.
 */
export function TemplateFieldMirror({
  text,
  ranges,
  dimmedLines,
}: {
  text: string
  ranges: readonly FieldRange[]
  /** Start offsets of the lines to paint faint. */
  dimmedLines?: ReadonlySet<number>
}) {
  const lines = cutLines(text, ranges)
  return (
    <>
      {lines.map((line, index) => (
        <MirrorLine
          // oxlint-disable-next-line react/no-array-index-key
          key={index}
          text={line.text}
          marks={line.marks}
          dimmed={dimmedLines?.has(line.start) ?? false}
          newline={index < lines.length - 1}
        />
      ))}
      {/* A zero-width space keeps a trailing newline (or an empty last line) tall. */}
      {"\u200b"}
    </>
  )
}
