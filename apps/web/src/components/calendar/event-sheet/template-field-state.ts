import { useLayoutEffect, useRef, useState } from "react"

import {
  droppedLines,
  edit,
  finalize,
  listKey,
  rangesOf,
  templateState,
  type EditorState,
  type FieldRange,
  type Side,
} from "@/lib/templates/fields"

import { selectRange } from "./template-field-control"

const NO_LINES: ReadonlySet<number> = new Set()

/** What the fields paint for one session; a new object on every change. */
type TemplateSnapshot = {
  session: EditorState | null
  titleRanges: FieldRange[] | undefined
  descriptionRanges: FieldRange[] | undefined
  dropped: ReadonlySet<number>
}

const EMPTY: TemplateSnapshot = {
  session: null,
  titleRanges: undefined,
  descriptionRanges: undefined,
  dropped: NO_LINES,
}

/**
 * The session lives outside React state: a keystroke notifies only the
 * components that subscribed (the two fields and the dropped-lines note), so
 * the form around them never re-renders while typing.
 */
export type TemplateStore = ReturnType<typeof createTemplateStore>

function createTemplateStore(onText: () => (side: Side, text: string) => void) {
  let snapshot = EMPTY
  let selectNext = false
  const listeners = new Set<() => void>()
  const refs = {
    title: { current: null as HTMLInputElement | null },
    description: { current: null as HTMLTextAreaElement | null },
  }

  function commit(next: EditorState | null) {
    const before = snapshot.session
    snapshot = next
      ? {
          session: next,
          titleRanges: rangesOf(next, "title"),
          descriptionRanges: rangesOf(next, "description"),
          dropped: droppedLines(next),
        }
      : EMPTY
    for (const listener of listeners) listener()
    if (!next) return
    for (const side of ["title", "description"] as const) {
      if (next.text[side] !== before?.text[side]) {
        onText()(side, next.text[side])
      }
    }
  }

  const store = {
    refs,
    getSnapshot: () => snapshot,
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    apply: (template: { title: string; description: string }) => {
      selectNext = true
      commit(templateState(template))
    },
    reset: () => {
      selectNext = false
      commit(null)
    },
    edit: (side: Side, text: string, caret: number) => {
      const current = snapshot.session
      if (!current) return undefined
      const result = edit(current, side, text, caret)
      commit(result.state)
      return result.selection
    },
    listKey(side: Side, key: "Enter" | "Backspace", from: number, to: number) {
      const current = snapshot.session
      const result = current ? listKey(current, key, from, to, side) : null
      if (!result) return null
      commit(result.state)
      return result.selection
    },
    /**
     * After the render that carries a freshly applied template: select the
     * first spot still waiting for a value (title first), else leave the
     * caret at the end of the title.
     */
    selectFirstSpot: () => {
      if (!selectNext) return
      selectNext = false
      const { session, titleRanges, descriptionRanges } = snapshot
      if (!session) return
      const title = titleRanges?.find((range) => !range.filled)
      const description = descriptionRanges?.find((range) => !range.filled)
      if (title) selectRange(refs.title.current, title)
      else if (description) selectRange(refs.description.current, description)
      else {
        const element = refs.title.current
        element?.focus()
        element?.setSelectionRange(element.value.length, element.value.length)
      }
    },
    finalize: (templateName?: string) => {
      return snapshot.session ? finalize(snapshot.session, templateName) : null
    },
  }
  return store
}

/**
 * The state behind an applied template, for the event form. Nothing runs
 * until `apply`: before it (and after `reset`) the title and description are
 * plain uncontrolled fields.
 *
 * `onText` hears every change of a side's text (a template applied, a name
 * filled in the other side, a list key) so the form can mirror it into its
 * own values (`setValue`). Typing itself still reaches the form through the
 * fields' regular `onChange`.
 *
 * The hook itself never re-renders its owner: render `TemplateTitleField`,
 * `TemplateDescriptionField` and `DroppedLinesNote` with `store`.
 */
export function useTemplateFields({
  onText,
}: {
  onText?: (side: Side, text: string) => void
} = {}) {
  const onTextRef = useRef(onText)
  useLayoutEffect(() => {
    onTextRef.current = onText
  })
  const [store] = useState(() =>
    createTemplateStore(() => (side, text) => onTextRef.current?.(side, text))
  )
  return {
    store,
    /** The title input, for focusing. */
    titleRef: store.refs.title,
    /** Puts the template's text in both fields and selects its first spot. */
    apply: store.apply,
    /** Back to plain fields; the form restores its own values. */
    reset: store.reset,
    /**
     * What the event saves: the title and description with empty spots
     * dropped, or `null` while no template is in use (use the form values).
     */
    finalize: store.finalize,
  }
}
