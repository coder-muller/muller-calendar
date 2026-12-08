import {
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  type ReactNode,
  type Ref,
} from "react"

import { cn } from "@workspace/ui/lib/utils"

import { SWIPE_IGNORE } from "@/components/calendar/event-sheet/swipe-ignore"
import { templateState } from "@/lib/templates/fields"

/**
 * A title input / description textarea for writing a template: the text is
 * plain, and every well-formed `{Campo}` marker is painted with the same
 * highlight the event sheet uses for spots. The real element keeps caret,
 * selection, IME and history; its own text is transparent and a mirror behind
 * it (same font, padding, wrapping, scroll) paints the marks.
 */

type Span = { start: number; end: number }

/**
 * The well-formed markers, found through the field engine's own parse so the
 * highlight and the event form can never disagree about what is a field.
 */
function markerSpans(text: string): Span[] {
  if (!text.includes("{")) return []
  const { statics, fields } = templateState({
    title: text,
    description: "",
  }).parsed.title
  const spans: Span[] = []
  let at = 0
  fields.forEach((_, index) => {
    const start = at + (statics[index] ?? "").length
    const end = text.indexOf("}", start) + 1
    spans.push({ start, end })
    at = end
  })
  return spans
}

const CLOSED = /\{([^{}\n]*)\}/g

/** A `{` that never closes: the one mistake worth stopping a save for. */
export function unclosedBrace(text: string): boolean {
  return text.replace(CLOSED, "").includes("{")
}

export type AuthoringHandle = {
  /** Puts `{Campo}` at the caret (wrapping a selection) and selects "Campo". */
  insert: () => void
}

function Mirror({ text }: { text: string }) {
  const parts: ReactNode[] = []
  let at = 0
  markerSpans(text).forEach((span, index) => {
    if (span.start > at) parts.push(text.slice(at, span.start))
    parts.push(
      <mark
        // oxlint-disable-next-line react/no-array-index-key
        key={index}
        className="rounded-[4px] bg-foreground/[0.07] [box-decoration-break:clone] text-inherit"
      >
        {text.slice(span.start, span.end)}
      </mark>
    )
    at = span.end
  })
  parts.push(text.slice(at))
  // A zero-width space keeps a trailing newline tall.
  return (
    <>
      {parts}
      {"​"}
    </>
  )
}

const TYPE = "text-base leading-6 md:text-sm md:leading-5"
const BOX = "rounded-lg border px-3"

export function AuthoringField({
  ref,
  id,
  value,
  onChange,
  multiline,
  label,
  placeholder,
  maxLength,
  invalid,
  describedBy,
  onBlur,
}: {
  ref?: Ref<AuthoringHandle>
  id: string
  value: string
  onChange: (value: string) => void
  multiline?: boolean
  label: string
  placeholder: string
  maxLength?: number
  invalid?: boolean
  describedBy?: string
  onBlur?: () => void
}) {
  const fieldRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null)
  const innerRef = useRef<HTMLDivElement>(null)
  const pending = useRef<[number, number] | null>(null)
  const marks = markerSpans(value).length > 0

  const sync = () => {
    const field = fieldRef.current
    if (!field || !innerRef.current) return
    innerRef.current.style.transform = multiline
      ? `translateY(${-field.scrollTop}px)`
      : `translateX(${-field.scrollLeft}px)`
  }

  useLayoutEffect(() => {
    const field = fieldRef.current
    if (field && pending.current) {
      const [start, end] = pending.current
      pending.current = null
      field.focus()
      field.setSelectionRange(start, end)
    }
    sync()
  })

  // A caret move scrolls the field without always firing `scroll`.
  useEffect(() => {
    const onSelection = () => {
      if (document.activeElement === fieldRef.current) sync()
    }
    document.addEventListener("selectionchange", onSelection)
    return () => document.removeEventListener("selectionchange", onSelection)
  })

  useImperativeHandle(ref, () => ({
    insert() {
      const field = fieldRef.current
      if (!field) return
      const start = field.selectionStart ?? value.length
      const end = field.selectionEnd ?? start
      const picked = value.slice(start, end).replaceAll(/[{}]/g, "").trim()
      const name = picked === "" ? "Campo" : picked
      const next = `${value.slice(0, start)}{${name}}${value.slice(end)}`
      if (maxLength !== undefined && next.length > maxLength) return
      pending.current = [start + 1, start + 1 + name.length]
      onChange(next)
    },
  }))

  const shared = {
    ...SWIPE_IGNORE,
    id,
    value,
    placeholder,
    maxLength,
    "aria-label": label,
    "aria-invalid": invalid ? true : undefined,
    "aria-describedby": describedBy,
    autoComplete: "off",
    onScroll: sync,
    onBlur,
  } as const
  const surface = cn(
    "relative w-full min-w-0 border-input bg-transparent shadow-xs transition-[color,box-shadow] outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:bg-input/30",
    BOX,
    TYPE,
    marks &&
      "text-transparent caret-foreground selection:bg-foreground/20 selection:text-transparent"
  )

  return (
    <div className="relative">
      {multiline ? (
        <textarea
          {...shared}
          ref={(node) => {
            fieldRef.current = node
          }}
          onChange={(event) => onChange(event.target.value)}
          className={cn(
            surface,
            "block field-sizing-content max-h-56 min-h-28 resize-none [scrollbar-width:none] py-2.5 [&::-webkit-scrollbar]:hidden"
          )}
        />
      ) : (
        <input
          {...shared}
          ref={(node) => {
            fieldRef.current = node
          }}
          type="text"
          enterKeyHint="next"
          onChange={(event) => onChange(event.target.value)}
          className={cn(surface, "block h-11 md:h-10")}
        />
      )}
      {marks ? (
        <div
          aria-hidden
          className={cn(
            "pointer-events-none absolute inset-0 overflow-hidden border-transparent text-foreground",
            BOX,
            TYPE,
            multiline
              ? "py-2.5 break-words whitespace-pre-wrap"
              : "flex items-center whitespace-pre"
          )}
        >
          <div ref={innerRef} className={multiline ? undefined : "min-w-full"}>
            <Mirror text={value} />
          </div>
        </div>
      ) : null}
    </div>
  )
}
