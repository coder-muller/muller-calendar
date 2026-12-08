import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  type ChangeEvent,
  type KeyboardEvent,
  type Ref,
} from "react"

import { cn } from "@workspace/ui/lib/utils"

import { adjacentRange, type Range } from "./model"

/**
 * A title input and a description textarea that paint highlighted "spots"
 * inside their text. The real element keeps the caret, selection, IME and
 * history; while there are spots its own text is transparent and a mirror
 * behind it (same font, padding, wrapping, scroll) paints the text with the
 * spots' backgrounds. Controlled: the owner holds the text and the spots
 * (see `edit` in model.ts) and says where the selection goes after a change.
 */

type Control = {
  text: string
  /** The spots to paint; empty when the text is plain. */
  ranges: readonly Range[]
  /** A keystroke: the typed text and caret; returns the selection to restore. */
  onEdit: (text: string, caret: number) => [number, number]
  /** Tab went past the last (or before the first) spot: true if handled. */
  onEdge?: (direction: 1 | -1) => boolean
  /** Sees the key first; `preventDefault()` keeps the field from using it. */
  onKeyDown?: (event: KeyboardEvent<Field>) => void
}

export type Field = HTMLInputElement | HTMLTextAreaElement

/** Selects a spot as a whole: the next keystroke replaces it. */
export function selectRange(element: Field | null, range: Range) {
  if (!element) return
  element.focus({ preventScroll: false })
  element.setSelectionRange(range.start, range.end)
}

function isCoarse() {
  return window.matchMedia("(pointer: coarse)").matches
}

function useFieldControl(
  { text, ranges, onEdit, onEdge, onKeyDown: onKeyFirst }: Control,
  axis: "x" | "y"
) {
  const fieldRef = useRef<Field | null>(null)
  const innerRef = useRef<HTMLDivElement>(null)
  const pending = useRef<[number, number] | null>(null)

  const sync = useCallback(() => {
    const field = fieldRef.current
    if (!field || !innerRef.current) return
    innerRef.current.style.transform =
      axis === "x"
        ? `translateX(${-field.scrollLeft}px)`
        : `translateY(${-field.scrollTop}px)`
  }, [axis])

  // After every render: put the caret back where the edit said, then follow
  // the field's own scroll (a long title scrolls sideways).
  useLayoutEffect(() => {
    const field = fieldRef.current
    if (field && pending.current) {
      const [start, end] = pending.current
      pending.current = null
      if (document.activeElement === field) field.setSelectionRange(start, end)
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
  }, [sync])

  const onChange = (event: ChangeEvent<Field>) => {
    const field = event.currentTarget
    pending.current = onEdit(
      field.value,
      field.selectionStart ?? field.value.length
    )
  }

  const onKeyDown = (event: KeyboardEvent<Field>) => {
    onKeyFirst?.(event)
    if (event.defaultPrevented) return
    if (event.key !== "Tab" || event.altKey || event.ctrlKey || event.metaKey) {
      return
    }
    if (event.nativeEvent.isComposing) return
    const field = event.currentTarget
    const direction = event.shiftKey ? -1 : 1
    const range = adjacentRange(
      ranges,
      field.selectionStart ?? 0,
      field.selectionEnd ?? 0,
      direction
    )
    if (range) {
      event.preventDefault()
      field.setSelectionRange(range.start, range.end)
    } else if (ranges.length > 0 && onEdge?.(direction)) {
      event.preventDefault()
    }
  }

  // No Tab on a phone: tapping a spot that still waits for its value selects
  // it whole, so the first keystroke replaces the placeholder name.
  const onClick = (event: React.MouseEvent<Field>) => {
    if (!isCoarse()) return
    const field = event.currentTarget
    requestAnimationFrame(() => {
      if (field.selectionStart !== field.selectionEnd) return
      const caret = field.selectionStart ?? 0
      const hit = ranges.find(
        (range) => !range.filled && range.start <= caret && caret <= range.end
      )
      if (hit) field.setSelectionRange(hit.start, hit.end)
    })
  }

  return {
    fieldRef,
    innerRef,
    sync,
    handlers: { onChange, onKeyDown, onClick, onScroll: sync },
    active: ranges.length > 0,
    text,
  }
}

/** The text cut at the spots, each one a `<mark>`. */
function Mirror({ text, ranges }: { text: string; ranges: readonly Range[] }) {
  const parts: React.ReactNode[] = []
  let at = 0
  ranges.forEach((range, index) => {
    if (range.start > at) parts.push(text.slice(at, range.start))
    parts.push(
      // Spots are positional: their order is their identity, and a stable
      // element is what lets the background fade instead of restarting.
      <mark
        // oxlint-disable-next-line react/no-array-index-key
        key={index}
        data-filled={range.filled || undefined}
        className="proto-mark"
      >
        {text.slice(range.start, range.end)}
      </mark>
    )
    at = range.end
  })
  parts.push(text.slice(at))
  // A zero-width space keeps a trailing newline (or an empty last line) tall.
  return (
    <>
      {parts}
      {"​"}
    </>
  )
}

const TITLE_TYPE =
  "font-display text-[22px] leading-tight font-medium tracking-tight sm:text-2xl"

const TRANSPARENT =
  "text-transparent caret-foreground selection:bg-foreground/20 selection:text-transparent"

export function FieldInput({
  ref,
  id,
  placeholder,
  maxLength,
  invalid,
  describedBy,
  ...control
}: Control & {
  ref?: Ref<HTMLInputElement>
  id: string
  placeholder: string
  maxLength?: number
  invalid?: boolean
  describedBy?: string
}) {
  const { fieldRef, innerRef, handlers, active, text } = useFieldControl(
    control,
    "x"
  )
  return (
    <div className="relative">
      <input
        ref={(node) => {
          fieldRef.current = node
          if (typeof ref === "function") ref(node)
          else if (ref) ref.current = node
        }}
        id={id}
        type="text"
        value={text}
        placeholder={placeholder}
        autoComplete="off"
        enterKeyHint="done"
        maxLength={maxLength}
        aria-invalid={invalid ? true : undefined}
        aria-describedby={describedBy}
        className={cn(
          "relative w-full min-w-0 bg-transparent outline-none placeholder:text-muted-foreground/60",
          TITLE_TYPE,
          "text-[22px]! sm:text-2xl!",
          active && TRANSPARENT
        )}
        {...handlers}
      />
      {active ? (
        <div
          aria-hidden
          className={cn(
            "pointer-events-none absolute inset-0 overflow-hidden whitespace-pre text-foreground",
            TITLE_TYPE
          )}
        >
          <div ref={innerRef} className="min-w-full">
            <Mirror text={text} ranges={control.ranges} />
          </div>
        </div>
      ) : null}
    </div>
  )
}

export function FieldTextarea({
  ref,
  label,
  placeholder,
  maxLength,
  ...control
}: Control & {
  ref?: Ref<HTMLTextAreaElement>
  label: string
  placeholder: string
  maxLength?: number
}) {
  const { fieldRef, innerRef, handlers, active, text } = useFieldControl(
    control,
    "y"
  )
  const box = "rounded-lg border px-3 py-2.5 text-base md:text-sm"
  return (
    <div className="relative">
      <textarea
        ref={(node) => {
          fieldRef.current = node
          if (typeof ref === "function") ref(node)
          else if (ref) ref.current = node
        }}
        aria-label={label}
        value={text}
        placeholder={placeholder}
        maxLength={maxLength}
        className={cn(
          "relative flex field-sizing-content max-h-64 min-h-[4.5rem] w-full resize-none [scrollbar-width:none] border-input bg-transparent shadow-xs transition-[color,box-shadow] outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30 [&::-webkit-scrollbar]:hidden",
          box,
          active && TRANSPARENT
        )}
        data-base-ui-swipe-ignore=""
        {...handlers}
      />
      {active ? (
        <div
          aria-hidden
          className={cn(
            "pointer-events-none absolute inset-0 overflow-hidden border-transparent break-words whitespace-pre-wrap text-foreground",
            box
          )}
        >
          <div ref={innerRef}>
            <Mirror text={text} ranges={control.ranges} />
          </div>
        </div>
      ) : null}
    </div>
  )
}
