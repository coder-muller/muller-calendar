import {
  useLayoutEffect,
  useSyncExternalStore,
  type ComponentProps,
} from "react"

import {
  selectRange,
  type TemplateFieldElement,
} from "./template-field-control"
import {
  TemplateFieldInput,
  TemplateFieldTextarea,
} from "./template-field-input"
import type { TemplateStore } from "./template-field-state"

function useSnapshot(store: TemplateStore) {
  return useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getSnapshot
  )
}

type Plain<E extends TemplateFieldElement> = Omit<
  ComponentProps<E extends HTMLInputElement ? "input" : "textarea">,
  "ref" | "value" | "defaultValue"
>

/**
 * The title input wired to the session. Without a template it is the plain
 * field; with one the field is controlled and `maxLength` goes (it would
 * count the spots' names; the saved text is checked by the form's schema).
 */
export function TemplateTitleField({
  store,
  ref,
  maxLength,
  ...props
}: Plain<HTMLInputElement> & {
  store: TemplateStore
  ref?: React.Ref<HTMLInputElement>
}) {
  const { session, titleRanges } = useSnapshot(store)
  return (
    <TemplateFieldInput
      {...props}
      ref={ref}
      maxLength={session ? undefined : maxLength}
      value={session?.text.title}
      ranges={titleRanges}
      onEdit={(text, caret) => store.edit("title", text, caret)}
      onEdge={(direction) => {
        const first = store.getSnapshot().descriptionRanges?.[0]
        if (direction !== 1 || !first) return false
        selectRange(store.refs.description.current, first)
        return true
      }}
      onListKey={(key, from, to) => store.listKey("title", key, from, to)}
      fieldRef={store.refs.title}
    />
  )
}

/** The description textarea wired to the session (see `TemplateTitleField`). */
export function TemplateDescriptionField({
  store,
  ref,
  maxLength,
  ...props
}: Plain<HTMLTextAreaElement> & {
  store: TemplateStore
  ref?: React.Ref<HTMLTextAreaElement>
}) {
  const { session, descriptionRanges, dropped } = useSnapshot(store)
  // The last field in the tree: the first spot is selected once both fields
  // hold the new text.
  useLayoutEffect(() => {
    store.selectFirstSpot()
  })
  return (
    <TemplateFieldTextarea
      {...props}
      ref={ref}
      maxLength={session ? undefined : maxLength}
      value={session?.text.description}
      ranges={descriptionRanges}
      dimmedLines={dropped}
      onEdit={(text, caret) => store.edit("description", text, caret)}
      onEdge={(direction) => {
        const last = store.getSnapshot().titleRanges?.at(-1)
        if (direction !== -1 || !last) return false
        selectRange(store.refs.title.current, last)
        return true
      }}
      onListKey={(key, from, to) => store.listKey("description", key, from, to)}
      fieldRef={store.refs.description}
    />
  )
}

/** Says so when lines with empty spots will stay out of the saved event. */
export function DroppedLinesNote({ store }: { store: TemplateStore }) {
  if (useSnapshot(store).dropped.size === 0) return null
  return (
    <p className="-mt-2 animate-quiet-fade pl-8 text-xs text-muted-foreground">
      Linhas com campos vazios ficam fora do evento.
    </p>
  )
}
