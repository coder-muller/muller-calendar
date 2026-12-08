import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  type ChangeEvent,
  type CompositionEvent,
  type KeyboardEvent,
  type MouseEvent,
  type Ref,
  type RefObject,
  type UIEvent,
} from "react"

import {
  adjacentRange,
  enterRange,
  type FieldRange,
} from "@/lib/templates/fields"

export type TemplateFieldElement = HTMLInputElement | HTMLTextAreaElement

/** A selection to restore: `[start, end]` offsets into the field's text. */
export type FieldSelection = readonly [number, number]

/**
 * What the title input and the description textarea share. The field keeps
 * its real text, caret, selection, IME and undo; the owner holds the text and
 * the spots (see `edit` in `@/lib/templates/fields`).
 *
 * Template mode starts when `value` is a string: the field then shows exactly
 * that text and reports every keystroke through `onEdit`. Without `value` the
 * field is an ordinary uncontrolled input (react-hook-form's `register`
 * keeps working) and every other prop here is ignored.
 */
export type TemplateFieldControl = {
  /** The text to show in template mode; leave `undefined` for a plain field. */
  value?: string
  /** The spots to paint. Empty (or omitted) paints nothing: no mirror at all. */
  ranges?: readonly FieldRange[]
  /**
   * A keystroke: the typed text and caret. Returns the selection to restore
   * once the new text is on screen, or nothing to leave the caret alone.
   */
  onEdit?: (text: string, caret: number) => FieldSelection | undefined
  /** Tab went past the last (or before the first) spot: true if handled. */
  onEdge?: (direction: 1 | -1) => boolean
  /**
   * Enter or Backspace about to act on a selection (read from `beforeinput`,
   * so phone keyboards count too). Returns the new selection after it handled
   * the key itself, or `null` to let the key do its normal thing.
   */
  onListKey?: (
    key: "Enter" | "Backspace",
    from: number,
    to: number
  ) => FieldSelection | null
  /** A second ref to the native element, next to the regular `ref`. */
  fieldRef?: RefObject<TemplateFieldElement | null>
}

/** Selects a spot as a whole (or steps into a list): the next key replaces it. */
export function selectRange(
  element: TemplateFieldElement | null,
  range: FieldRange
) {
  if (!element) return
  element.focus()
  const [start, end] = enterRange(range)
  element.setSelectionRange(start, end)
}

function assign<T>(ref: Ref<T> | undefined, node: T | null) {
  if (typeof ref === "function") ref(node)
  else if (ref) ref.current = node
}

const NO_RANGES: readonly FieldRange[] = []

type NativeHandlers<E extends TemplateFieldElement> = {
  onChange?: (event: ChangeEvent<E>) => void
  onKeyDown?: (event: KeyboardEvent<E>) => void
  onClick?: (event: MouseEvent<E>) => void
  onScroll?: (event: UIEvent<E>) => void
  onCompositionStart?: (event: CompositionEvent<E>) => void
  onCompositionEnd?: (event: CompositionEvent<E>) => void
}

/**
 * The behaviour behind both fields: writes the owner's text into the element,
 * restores the caret after a keystroke, jumps between spots with Tab, steps
 * through lists, keeps the mirror's scroll in step, and (on a phone) selects
 * an unfilled spot on tap. Native handlers passed in still run.
 */
export function useTemplateFieldControl<E extends TemplateFieldElement>(
  {
    value,
    ranges = NO_RANGES,
    onEdit,
    onEdge,
    onListKey,
    fieldRef,
    ref,
  }: TemplateFieldControl & { ref?: Ref<E> },
  axis: "x" | "y",
  native: NativeHandlers<E>
) {
  const elementRef = useRef<E | null>(null)
  const mirrorRef = useRef<HTMLDivElement>(null)
  const pending = useRef<FieldSelection | null>(null)
  const composing = useRef(false)
  const active = ranges.length > 0
  const template = value !== undefined

  const setRef = useCallback(
    (node: E | null) => {
      elementRef.current = node
      assign(ref, node)
      if (fieldRef) fieldRef.current = node
    },
    [ref, fieldRef]
  )

  // The mirror follows the field's own scroll (a long title scrolls sideways).
  const syncScroll = useCallback(() => {
    const element = elementRef.current
    const mirror = mirrorRef.current
    if (!element || !mirror) return
    mirror.style.transform =
      axis === "x"
        ? `translateX(${-element.scrollLeft}px)`
        : `translateY(${-element.scrollTop}px)`
  }, [axis])

  // After every render: the owner's text into the element (only when it
  // differs, so typing is never rewritten), then the caret where the edit
  // said, then the mirror's scroll.
  useLayoutEffect(() => {
    const element = elementRef.current
    if (!element || composing.current) return
    if (value !== undefined && element.value !== value) element.value = value
    const selection = pending.current
    if (selection) {
      pending.current = null
      if (document.activeElement === element) {
        element.setSelectionRange(selection[0], selection[1])
      }
    }
    if (active) syncScroll()
  })

  // Enter and Backspace inside a list spot, before the field acts on them.
  const latestListKey = useRef(onListKey)
  useLayoutEffect(() => {
    latestListKey.current = template ? onListKey : undefined
  })
  const listening = Boolean(onListKey)
  useEffect(() => {
    const element = elementRef.current
    if (!element || !listening) return undefined
    const onBeforeInput = (event: Event) => {
      if (!(event instanceof InputEvent) || event.isComposing) return
      const handler = latestListKey.current
      if (!handler) return
      const key =
        event.inputType === "insertLineBreak" ||
        event.inputType === "insertParagraph"
          ? "Enter"
          : event.inputType === "deleteContentBackward" ||
              event.inputType === "deleteWordBackward" ||
              event.inputType === "deleteSoftLineBackward"
            ? "Backspace"
            : null
      if (!key) return
      const selection = handler(
        key,
        element.selectionStart ?? 0,
        element.selectionEnd ?? 0
      )
      if (!selection) return
      event.preventDefault()
      pending.current = selection
    }
    element.addEventListener("beforeinput", onBeforeInput)
    return () => element.removeEventListener("beforeinput", onBeforeInput)
  }, [listening])

  // A caret move scrolls the field without always firing `scroll`.
  useEffect(() => {
    if (!active) return undefined
    const onSelection = () => {
      if (document.activeElement === elementRef.current) syncScroll()
    }
    document.addEventListener("selectionchange", onSelection)
    return () => document.removeEventListener("selectionchange", onSelection)
  }, [active, syncScroll])

  const edited = (element: E) => {
    if (!template || !onEdit) return
    const selection = onEdit(
      element.value,
      element.selectionStart ?? element.value.length
    )
    if (selection) pending.current = selection
  }

  // While an accent or IME composition is open (´ + a, ~ + a, ç) the field
  // owns its text: rewriting the value or the caret would cancel it. Only the
  // native handler hears it; the engine reads the result once, at the end.
  const onChange = (event: ChangeEvent<E>) => {
    const inputEvent = event.nativeEvent as Partial<InputEvent>
    if (!composing.current && !inputEvent.isComposing) {
      edited(event.currentTarget)
    }
    native.onChange?.(event)
  }

  const onCompositionStart = (event: CompositionEvent<E>) => {
    composing.current = true
    native.onCompositionStart?.(event)
  }

  const onCompositionEnd = (event: CompositionEvent<E>) => {
    composing.current = false
    edited(event.currentTarget)
    native.onCompositionEnd?.(event)
  }

  const onKeyDown = (event: KeyboardEvent<E>) => {
    native.onKeyDown?.(event)
    if (event.defaultPrevented || !template || !active) return
    if (event.key !== "Tab" || event.altKey || event.ctrlKey || event.metaKey) {
      return
    }
    if (event.nativeEvent.isComposing) return
    const element = event.currentTarget
    const direction = event.shiftKey ? -1 : 1
    const range = adjacentRange(
      ranges,
      element.selectionStart ?? 0,
      element.selectionEnd ?? 0,
      direction
    )
    if (range) {
      event.preventDefault()
      const [start, end] = enterRange(range)
      element.setSelectionRange(start, end)
    } else if (onEdge?.(direction)) {
      event.preventDefault()
    }
  }

  // No Tab on a phone: tapping a spot that still waits for its value selects
  // it whole, so the first keystroke replaces the placeholder name.
  const onClick = (event: MouseEvent<E>) => {
    native.onClick?.(event)
    if (!template || !active) return
    if (!window.matchMedia("(pointer: coarse)").matches) return
    const element = event.currentTarget
    requestAnimationFrame(() => {
      if (element.selectionStart !== element.selectionEnd) return
      const caret = element.selectionStart ?? 0
      const hit = ranges.find(
        (range) => !range.filled && range.start <= caret && caret <= range.end
      )
      if (hit) element.setSelectionRange(hit.start, hit.end)
    })
  }

  const onScroll = (event: UIEvent<E>) => {
    native.onScroll?.(event)
    if (active) syncScroll()
  }

  return {
    setRef,
    mirrorRef,
    active,
    handlers: {
      onChange,
      onKeyDown,
      onClick,
      onScroll,
      onCompositionStart,
      onCompositionEnd,
    },
  }
}
