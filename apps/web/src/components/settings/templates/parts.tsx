import type { ReactNode } from "react"

import { cn } from "@workspace/ui/lib/utils"

import {
  rangesOf,
  templateFieldNames,
  templateState,
  type FieldRange,
} from "@/lib/templates/fields"

/** Id of the editor's name input, so the sheet can focus it on a new one. */
export const TEMPLATE_NAME_ID = "template-name"

/** What a row shows of a template: its title cut at the fields, and how many. */
export type TemplateSummary = {
  statics: string[]
  fields: string[]
  count: number
}

/** Parsed once per template; callers memoize (a list holds up to 200). */
export function summarize(template: {
  title: string
  description: string
}): TemplateSummary {
  const { statics, fields } = templateState({
    title: template.title,
    description: "",
  }).parsed.title
  return {
    statics,
    fields,
    count: templateFieldNames(template.title, template.description).length,
  }
}

export function fieldCountLabel(count: number) {
  if (count === 0) return "Sem campos"
  return count === 1 ? "1 campo" : `${count} campos`
}

/** A calendar's place when a template has none: a ring, visible in both themes. */
export function NoCalendarDot() {
  return (
    <span
      aria-hidden
      className="size-2.5 shrink-0 rounded-full border-[1.5px] border-muted-foreground/50"
    />
  )
}

/** The chip as a row subtitle shows it: never taller than the line. */
export const ROW_CHIP =
  "inline-flex h-[18px] max-w-full items-center rounded-[5px] bg-muted px-1.5 align-middle text-[11px] leading-none text-muted-foreground"

export function FieldChip({
  children,
  className,
}: {
  children: ReactNode
  className?: string
}) {
  return (
    <span
      className={cn(
        "inline-block max-w-full truncate rounded-[5px] bg-foreground/[0.07] px-1.5 align-baseline text-[0.92em] leading-[1.35] text-foreground/75",
        className
      )}
    >
      {children}
    </span>
  )
}

/** A template title with each `{field}` shown as a small neutral chip. */
export function ChipText({
  statics,
  fields,
  chipClassName,
}: Pick<TemplateSummary, "statics" | "fields"> & { chipClassName?: string }) {
  const parts: ReactNode[] = []
  statics.forEach((chunk, index) => {
    if (chunk) parts.push(chunk)
    const name = fields[index]
    if (name !== undefined) {
      // Positional parts: their order is their identity.
      parts.push(
        // oxlint-disable-next-line react/no-array-index-key
        <FieldChip key={index} className={chipClassName}>
          {name}
        </FieldChip>
      )
    }
  })
  return <>{parts}</>
}

/** The same highlight the event sheet paints on a spot nobody filled yet. */
const MARK =
  "rounded-[4px] bg-foreground/[0.06] text-muted-foreground underline decoration-foreground/35 decoration-dotted underline-offset-[5px] [box-decoration-break:clone]"

type Line = { text: string; ranges: FieldRange[] }

function Marked({ text, ranges }: Line) {
  const parts: ReactNode[] = []
  let at = 0
  ranges.forEach((range, index) => {
    if (range.start > at) parts.push(text.slice(at, range.start))
    parts.push(
      // oxlint-disable-next-line react/no-array-index-key
      <mark key={index} className={MARK}>
        {text.slice(range.start, range.end)}
      </mark>
    )
    at = range.end
  })
  parts.push(text.slice(at))
  return <>{parts}</>
}

/** The description split into lines, each with its own spots. */
function linesOf(text: string, ranges: readonly FieldRange[]) {
  const lines: Line[] = []
  let start = 0
  for (const line of text.split("\n")) {
    lines.push({
      text: line,
      ranges: ranges
        .filter(
          (range) => range.start >= start && range.start <= start + line.length
        )
        .map((range) => ({
          name: range.name,
          filled: range.filled,
          list: range.list,
          start: range.start - start,
          end: range.end - start,
        })),
    })
    start += line.length + 1
  }
  return lines
}

/**
 * How the new event opens, nothing filled in: each spot highlighted, and a
 * list spot as its first item with a hint that Enter makes the next one.
 */
export function TemplatePreview({
  title,
  description,
}: {
  title: string
  description: string
}) {
  const state = templateState({ title, description })
  const titleText = state.text.title
  const titleRanges = rangesOf(state, "title")
  const lines = linesOf(state.text.description, rangesOf(state, "description"))
  // One hint is enough: the first list item says how the rest are made.
  const hintAt = lines.findIndex((line) => line.ranges.some((r) => r.list))

  return (
    <div className="flex flex-col gap-1.5 rounded-xl border bg-muted/30 px-4 py-3.5">
      <p
        className={cn(
          "font-display text-lg leading-snug font-medium tracking-tight [overflow-wrap:anywhere]",
          titleText === "" && "text-muted-foreground/60"
        )}
      >
        {titleText === "" ? (
          "Sem título"
        ) : (
          <Marked text={titleText} ranges={titleRanges} />
        )}
      </p>
      {state.text.description !== "" ? (
        <div className="text-sm leading-6 [overflow-wrap:anywhere] whitespace-pre-wrap text-muted-foreground">
          {lines.map((line, index) => (
            // oxlint-disable-next-line react/no-array-index-key
            <div key={index} className="min-h-6">
              <Marked {...line} />
              {index === hintAt ? (
                <kbd className="ml-2 inline-flex h-5 items-center gap-1 rounded-[5px] border bg-background/60 px-1.5 align-middle font-mono text-[11px] leading-none whitespace-nowrap text-muted-foreground/80">
                  ↵<span className="font-sans">novo item</span>
                </kbd>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  )
}
