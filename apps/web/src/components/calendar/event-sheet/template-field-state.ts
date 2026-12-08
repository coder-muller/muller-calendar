import { useLayoutEffect, useMemo, useRef, useState } from "react"

import {
  droppedLines,
  edit,
  finalize,
  listKey,
  rangesOf,
  templateState,
  type EditorState,
  type Side,
} from "@/lib/templates/fields"

import {
  selectRange,
  type TemplateFieldControl,
} from "./template-field-control"

const NO_LINES: ReadonlySet<number> = new Set()

/**
 * The state behind an applied template, for the event form. Nothing runs
 * until `apply`: before it (and after `reset`) the title and description are
 * plain uncontrolled fields, and the props below leave them alone.
 *
 * `onText` hears every change of a side's text (a template applied, a name
 * filled in the other side, a list key) so the form can mirror it into its
 * own values (`setValue`). Typing itself still reaches the form through the
 * fields' regular `onChange`.
 */
export function useTemplateFields({
  onText,
}: {
  onText?: (side: Side, text: string) => void
} = {}) {
  const [session, setSession] = useState<EditorState | null>(null)
  // Always the newest state: a key can arrive before the next render.
  const latest = useRef<EditorState | null>(null)
  const titleRef = useRef<HTMLInputElement | null>(null)
  const descriptionRef = useRef<HTMLTextAreaElement | null>(null)
  const selectNext = useRef(false)
  const onTextRef = useRef(onText)
  useLayoutEffect(() => {
    onTextRef.current = onText
  })

  function commit(next: EditorState | null) {
    const before = latest.current
    latest.current = next
    setSession(next)
    if (!next) return
    for (const side of ["title", "description"] as const) {
      if (next.text[side] !== before?.text[side]) {
        onTextRef.current?.(side, next.text[side])
      }
    }
  }

  // Runs after the render that carries the new text: select the first spot
  // still waiting for a value (title first), else leave the caret in the title.
  useLayoutEffect(() => {
    if (!selectNext.current) return
    selectNext.current = false
    const state = latest.current
    if (!state) return
    const title = rangesOf(state, "title").find((range) => !range.filled)
    const description = rangesOf(state, "description").find(
      (range) => !range.filled
    )
    if (title) selectRange(titleRef.current, title)
    else if (description) selectRange(descriptionRef.current, description)
    else {
      const element = titleRef.current
      element?.focus()
      element?.setSelectionRange(element.value.length, element.value.length)
    }
  })

  const titleRanges = useMemo(
    () => (session ? rangesOf(session, "title") : undefined),
    [session]
  )
  const descriptionRanges = useMemo(
    () => (session ? rangesOf(session, "description") : undefined),
    [session]
  )
  const dropped = useMemo(
    () => (session ? droppedLines(session) : NO_LINES),
    [session]
  )

  const onEdit = (side: Side) => (text: string, caret: number) => {
    const current = latest.current
    if (!current) return undefined
    const result = edit(current, side, text, caret)
    commit(result.state)
    return result.selection
  }

  const onListKey = (key: "Enter" | "Backspace", from: number, to: number) => {
    const current = latest.current
    const result = current ? listKey(current, key, from, to) : null
    if (!result) return null
    commit(result.state)
    return result.selection
  }

  // Tab out of the last spot of the title into the description's spots (and
  // Shift+Tab back); past the very last spot it is the normal Tab.
  const fromTitle = (direction: 1 | -1) => {
    const first = descriptionRanges?.[0]
    if (direction !== 1 || !first) return false
    selectRange(descriptionRef.current, first)
    return true
  }
  const fromDescription = (direction: 1 | -1) => {
    const last = titleRanges?.at(-1)
    if (direction !== -1 || !last) return false
    selectRange(titleRef.current, last)
    return true
  }

  return {
    /** A template is in use: the fields are controlled by `title`/`description`. */
    active: session !== null,
    /** Lines of the description that stay out of the saved event. */
    hasDroppedLines: dropped.size > 0,
    /** Spread on `TemplateFieldInput` (the title). */
    title: {
      value: session?.text.title,
      ranges: titleRanges,
      onEdit: onEdit("title"),
      onEdge: fromTitle,
      fieldRef: titleRef,
    } satisfies TemplateFieldControl,
    /** Spread on `TemplateFieldTextarea` (the description). */
    description: {
      value: session?.text.description,
      ranges: descriptionRanges,
      dimmedLines: dropped,
      onEdit: onEdit("description"),
      onEdge: fromDescription,
      onListKey,
      fieldRef: descriptionRef,
    },
    /**
     * Puts the template's text in both fields (`onText` is called) and
     * selects the first spot waiting for a value.
     */
    apply(template: { title: string; description: string }) {
      selectNext.current = true
      commit(templateState(template))
    },
    /**
     * Back to plain fields. The form restores its own values (the texts from
     * before `apply`) itself, with `setValue`.
     */
    reset() {
      commit(null)
    },
    /** Selects the first spot waiting for a value again (e.g. on re-focus). */
    focusFirstSpot() {
      selectNext.current = true
      setSession((current) => (current ? { ...current } : current))
    },
    /**
     * What the event saves: the title and description with empty spots
     * dropped, or `null` while no template is in use (use the form values).
     */
    finalize(templateName?: string) {
      return latest.current ? finalize(latest.current, templateName) : null
    },
  }
}
