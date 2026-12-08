import type { ReactNode } from "react"

import { cn } from "@workspace/ui/lib/utils"

import {
  fieldNames,
  parseTemplate,
  render,
  type Rendered,
  type Template,
} from "../model"

/** How many distinct fields a template asks for. */
export function fieldsOf(template: Pick<Template, "title" | "description">) {
  return fieldNames(
    parseTemplate(template.title),
    parseTemplate(template.description)
  )
}

export function fieldCountLabel(count: number) {
  if (count === 0) return "Sem campos"
  return count === 1 ? "1 campo" : `${count} campos`
}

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

/** A template text with each `{field}` shown as a small neutral chip. */
export function ChipText({ text }: { text: string }) {
  const parsed = parseTemplate(text)
  const parts: ReactNode[] = []
  parsed.statics.forEach((chunk, index) => {
    if (chunk) parts.push(chunk)
    const name = parsed.fields[index]
    if (name !== undefined) {
      // Positional parts: their order is their identity.
      // oxlint-disable-next-line react/no-array-index-key
      parts.push(<FieldChip key={index}>{name}</FieldChip>)
    }
  })
  return <>{parts}</>
}

/** The rendered template with unfilled spots painted like in the event sheet. */
export function Marked({ rendered }: { rendered: Rendered }) {
  const parts: ReactNode[] = []
  let at = 0
  rendered.ranges.forEach((range, index) => {
    if (range.start > at) parts.push(rendered.text.slice(at, range.start))
    parts.push(
      // oxlint-disable-next-line react/no-array-index-key
      <mark key={index} className="proto-mark">
        {rendered.text.slice(range.start, range.end)}
      </mark>
    )
    at = range.end
  })
  parts.push(rendered.text.slice(at))
  return <>{parts}</>
}

/** How the new event's title and description will look, nothing filled in. */
export function TemplatePreview({
  title,
  description,
}: {
  title: string
  description: string
}) {
  const titleText = render(parseTemplate(title), {})
  const descriptionText = render(parseTemplate(description), {})
  return (
    <div className="flex flex-col gap-1.5 rounded-xl border bg-muted/30 px-4 py-3.5">
      <p
        className={cn(
          "font-display text-lg leading-snug font-medium tracking-tight [overflow-wrap:anywhere]",
          titleText.text === "" && "text-muted-foreground/60"
        )}
      >
        {titleText.text === "" ? "Sem título" : <Marked rendered={titleText} />}
      </p>
      {descriptionText.text !== "" ? (
        <p className="line-clamp-6 text-sm leading-6 [overflow-wrap:anywhere] whitespace-pre-wrap text-muted-foreground">
          <Marked rendered={descriptionText} />
        </p>
      ) : null}
    </div>
  )
}
