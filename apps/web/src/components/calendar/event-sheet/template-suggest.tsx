import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react"
import { createPortal } from "react-dom"
import { AnimatePresence, m } from "motion/react"

import { useIsMobile } from "@workspace/ui/hooks/use-mobile"

import {
  SuggestList,
  optionId,
  type SuggestItem,
} from "@/components/calendar/event-sheet/template-suggest-list"
import { MobileTemplates } from "@/components/calendar/event-sheet/template-suggest-mobile"
import { useCoarsePointer } from "@/components/calendar/event-sheet/use-coarse-pointer"
import { useCalendars } from "@/lib/calendar/queries"
import { useCan } from "@/lib/spaces/queries"
import { useTemplates } from "@/lib/templates/queries"
import {
  PLAIN_SUGGESTIONS,
  matchTemplates,
  parseTitleQuery,
} from "@/lib/templates/suggest"
import type { Template } from "@/lib/templates/types"

type Input = RefObject<HTMLInputElement | HTMLTextAreaElement | null>

/** Sets the title through the input, so the form's own onChange runs. */
function writeTitle(input: HTMLInputElement, value: string) {
  // oxlint-disable-next-line typescript/unbound-method -- invoked with the input as `this`
  const setter = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    "value"
  )?.set
  setter?.call(input, value)
  input.dispatchEvent(new Event("input", { bubbles: true }))
}

/** The title row's own element, where the hint or the phone button sits. */
function useHost(inputRef: Input) {
  const [host, setHost] = useState<Element | null>(null)
  useLayoutEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- reads a DOM ref that only exists after mount
    setHost(inputRef.current?.parentElement ?? null)
  }, [inputRef])
  return host
}

/**
 * What the title input says right now, read from its own events: typing
 * re-renders only this component, never the form.
 */
function useTitleState(inputRef: Input) {
  const [state, setState] = useState({ title: "", focused: false })
  const sync = () =>
    setState({
      title: inputRef.current?.value ?? "",
      focused: document.activeElement === inputRef.current,
    })
  const latest = useRef(sync)
  useLayoutEffect(() => {
    latest.current = sync
  })

  useEffect(() => {
    const input = inputRef.current
    if (!input) return undefined
    const on = () => latest.current()
    input.addEventListener("input", on)
    input.addEventListener("focus", on)
    input.addEventListener("blur", on)
    on()
    return () => {
      input.removeEventListener("input", on)
      input.removeEventListener("focus", on)
      input.removeEventListener("blur", on)
    }
  }, [inputRef])
  return state
}

/**
 * Templates in the title of a new event (the "No título" variant). Typing "/"
 * opens the whole list under the title and what follows filters it; a few
 * plain letters that match a name suggest up to three, and never take Enter
 * unless ↓ moved into them. A phone gets a "Modelos" button and a drawer.
 * Renders nothing while the space has no template.
 */
export function TemplateSuggest({
  inputRef,
  applied,
  preselect,
  onApply,
  onCreate,
}: {
  inputRef: Input
  /** A template is in use: the list stays shut. */
  applied: Template | null
  /** A template to apply once the list is known (⌘K's "Novo evento de modelo"). */
  preselect?: string
  onApply: (template: Template) => void
  /** "Criar modelo": the sheet closes by its own rules, then Modelos opens. */
  onCreate: () => void
}) {
  const listId = useId()
  const small = useIsMobile()
  const coarse = useCoarsePointer()
  const phone = small || coarse
  const templates = useTemplates().data
  const calendars = useCalendars().data
  const canCreate = useCan("template", "create")
  const host = useHost(inputRef)
  const { title, focused } = useTitleState(inputRef)

  const [cursor, setCursor] = useState({ active: 0, navigated: false })
  // The title the list was closed with Esc for; typing reopens it.
  const [dismissedFor, setDismissedFor] = useState<string | null>(null)

  // ⌘K picked a template: apply it once, as soon as the list is here.
  const preselected = useRef(false)
  useEffect(() => {
    if (!preselect || preselected.current || !templates) return
    preselected.current = true
    const found = templates.find((item) => item.id === preselect)
    if (found) onApply(found)
  }, [preselect, templates, onApply])

  const hasTemplates = (templates?.length ?? 0) > 0
  const query = applied || !hasTemplates ? null : parseTitleQuery(title)
  const shut = query === null || dismissedFor === title
  const mode = shut ? null : query.mode
  const text = query?.query ?? ""

  const items = useMemo<SuggestItem[]>(() => {
    if (mode === null || !templates) return []
    const found = matchTemplates(templates, calendars ?? [], text)
    const shown = mode === "plain" ? found.slice(0, PLAIN_SUGGESTIONS) : found
    const rows = shown.map((match): SuggestItem => ({
      kind: "template",
      template: match.template,
      calendar: match.calendar,
      ranges: match.ranges,
    }))
    if (mode === "slash" && rows.length === 0 && canCreate && text) {
      rows.push({ kind: "create", query: text })
    }
    return rows
  }, [mode, templates, calendars, text, canCreate])

  // A plain title with no match says nothing; "/" always answers.
  const open = mode === "slash" || (mode === "plain" && items.length > 0)
  const engaged = mode === "slash" || cursor.navigated
  const active = Math.min(cursor.active, Math.max(items.length - 1, 0))

  const choose = (item: SuggestItem | undefined) => {
    if (!item) return
    if (item.kind === "create") {
      onCreate()
      return
    }
    onApply(item.template)
  }

  // The newest of everything the key handler reads.
  const keys = useRef((_event: KeyboardEvent) => {})
  useLayoutEffect(() => {
    keys.current = (event) => {
      if (!open || event.isComposing) return
      const count = items.length
      switch (event.key) {
        case "ArrowDown":
          if (count === 0) return
          event.preventDefault()
          if (engaged) {
            setCursor({ active: (active + 1) % count, navigated: true })
          } else setCursor({ active: 0, navigated: true })
          return
        case "ArrowUp":
          if (!engaged || count === 0) return
          event.preventDefault()
          setCursor({ active: (active - 1 + count) % count, navigated: true })
          return
        case "Enter":
          if (event.metaKey || event.ctrlKey || event.shiftKey) return
          // "/xyz" is never a title worth saving; plain Enter stays the form's.
          if (mode === "slash" || engaged) {
            event.preventDefault()
            choose(items[active])
          } else setDismissedFor(title)
          return
        case "Tab":
          if (event.shiftKey || !engaged) return
          if (items[active]?.kind !== "template") return
          event.preventDefault()
          choose(items[active])
          return
        case "Escape":
          // Closes the list, not the sheet.
          event.preventDefault()
          event.stopPropagation()
          if (
            mode === "slash" &&
            inputRef.current instanceof HTMLInputElement
          ) {
            writeTitle(inputRef.current, "")
          } else setDismissedFor(title)
          return
        default:
      }
    }
  })
  useEffect(() => {
    const input = inputRef.current
    if (!input) return undefined
    const on = (event: Event) => {
      if (event instanceof KeyboardEvent) keys.current(event)
    }
    input.addEventListener("keydown", on)
    return () => input.removeEventListener("keydown", on)
  }, [inputRef])

  // Typing starts the list over: first row, not yet "entered".
  useEffect(() => {
    const input = inputRef.current
    if (!input) return undefined
    const reset = () => setCursor({ active: 0, navigated: false })
    input.addEventListener("input", reset)
    return () => input.removeEventListener("input", reset)
  }, [inputRef])

  // Combobox semantics on the form's own title input (React never sets them).
  const canOpen = hasTemplates && !applied
  useEffect(() => {
    const input = inputRef.current
    if (!input) return
    if (canOpen) {
      input.setAttribute("role", "combobox")
      input.setAttribute("aria-autocomplete", "list")
      input.setAttribute("aria-haspopup", "listbox")
      input.setAttribute("aria-expanded", String(open))
    } else {
      input.removeAttribute("role")
      input.removeAttribute("aria-autocomplete")
      input.removeAttribute("aria-haspopup")
      input.removeAttribute("aria-expanded")
    }
    if (canOpen && open) input.setAttribute("aria-controls", listId)
    else input.removeAttribute("aria-controls")
    if (canOpen && open && engaged && items.length > 0) {
      input.setAttribute("aria-activedescendant", optionId(listId, active))
    } else input.removeAttribute("aria-activedescendant")
  })
  useEffect(() => {
    const input = inputRef.current
    return () => {
      for (const name of [
        "role",
        "aria-autocomplete",
        "aria-haspopup",
        "aria-expanded",
        "aria-controls",
        "aria-activedescendant",
      ]) {
        input?.removeAttribute(name)
      }
    }
  }, [inputRef])

  if (!hasTemplates || !templates) return null

  const empty = title === "" && !applied
  return (
    <>
      {host && empty && !phone && focused
        ? createPortal(
            <span
              aria-hidden
              className="pointer-events-none absolute top-1/2 right-0 flex -translate-y-1/2 animate-quiet-fade items-center gap-1.5 text-xs text-muted-foreground/70 select-none"
            >
              <kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded-[5px] bg-foreground/[0.06] px-1 font-sans text-[11px] leading-none font-medium shadow-[inset_0_-1px_0_oklch(0_0_0/0.12)]">
                /
              </kbd>
              modelos
            </span>,
            host
          )
        : null}
      {host && empty && phone
        ? createPortal(
            <MobileTemplates
              templates={templates}
              calendars={calendars ?? []}
              onApply={onApply}
            />,
            host
          )
        : null}

      <div className="relative h-0">
        <AnimatePresence initial={false}>
          {open ? (
            <SuggestList
              key="list"
              listId={listId}
              items={items}
              active={active}
              engaged={engaged}
              slash={mode === "slash"}
              query={text}
              onChoose={choose}
              onHover={(index) =>
                setCursor((current) =>
                  current.active === index
                    ? current
                    : { ...current, active: index }
                )
              }
            />
          ) : null}
        </AnimatePresence>
      </div>
    </>
  )
}

/** "Modelo <name> · Desfazer", under the title once a template is in use. */
export function AppliedTemplate({
  template,
  onUndo,
}: {
  template: Template
  onUndo: () => void
}) {
  return (
    <m.p
      key={template.id}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.12, ease: "easeOut" }}
      className="mt-1 flex min-w-0 items-baseline gap-1 text-xs text-muted-foreground"
    >
      <span className="min-w-0 truncate">
        Modelo{" "}
        <span className="font-medium text-foreground">{template.name}</span>
      </span>
      <span aria-hidden>·</span>
      <button
        type="button"
        className="relative shrink-0 cursor-pointer rounded-sm underline-offset-2 outline-none focus-visible:ring-2 focus-visible:ring-ring/50 pointer-coarse:before:absolute pointer-coarse:before:-inset-x-3 pointer-coarse:before:-inset-y-4 pointer-coarse:before:content-[''] [@media(hover:hover)]:hover:text-foreground [@media(hover:hover)]:hover:underline"
        onClick={onUndo}
      >
        Desfazer
      </button>
    </m.p>
  )
}
