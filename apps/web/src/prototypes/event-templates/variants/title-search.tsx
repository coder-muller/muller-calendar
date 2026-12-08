/* oxlint-disable jsx-a11y/prefer-tag-over-role -- the combobox list is custom rows, not a native select */
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type ReactNode,
} from "react"
import { createPortal } from "react-dom"
import { IconPlus, IconTemplate } from "@tabler/icons-react"
import { AnimatePresence, MotionConfig, motion } from "motion/react"

import { Button } from "@workspace/ui/components/button"
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from "@workspace/ui/components/command"
import {
  Drawer,
  DrawerContent,
  DrawerTitle,
} from "@workspace/ui/components/drawer"
import { cn } from "@workspace/ui/lib/utils"

import { CalendarDot } from "@/components/calendar/calendar-dot"
import { toast } from "@/lib/toast"
import type { Calendar } from "@/lib/calendar/types"

import {
  EVENT_TITLE_ID,
  type SheetSlots,
  type TemplateUiApi,
} from "../event-sheet"
import type { Field } from "../field-input"
import type { Template } from "../model"

/**
 * Variant 2, "No título": no extra chrome. Typing "/" in the empty title (or
 * a few letters that match a template's name) opens a suggestion list under
 * the title. Plain typing is never hijacked: Enter only applies a row after
 * ↓ moved into the list (in "/" mode the first row is already active).
 *
 * The title input belongs to the sheet, so the keys come through
 * `onTitleKeyDown` and the list through `titleAddon`; both read the same
 * tiny module store (one sheet exists at a time).
 */

const LIST_ID = `${EVENT_TITLE_ID}-templates`
const optionId = (index: number) => `${EVENT_TITLE_ID}-template-${index}`
const MAX_PLAIN = 3
const EASE = [0.23, 1, 0.32, 1] as const

// --- shared state ----------------------------------------------------------

type Ui = {
  active: number
  /** ↓ was pressed into the list (plain mode only needs it for Enter). */
  navigated: boolean
  /** The title the list was closed with Esc for; typing reopens it. */
  dismissedFor: string | null
}

let ui: Ui = { active: 0, navigated: false, dismissedFor: null }
const listeners = new Set<() => void>()

function setUi(patch: Partial<Ui>) {
  ui = { ...ui, ...patch }
  for (const listener of listeners) listener()
}
function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
const getUi = () => ui

// --- matching --------------------------------------------------------------

/** Lower-cased and accent-free, with a map back to the original indexes. */
function fold(text: string) {
  let folded = ""
  const map: number[] = []
  for (let i = 0; i < text.length; i++) {
    const piece = (text[i] ?? "")
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .toLowerCase()
    for (const char of piece) {
      folded += char
      map.push(i)
    }
  }
  return { folded, map }
}

/** [start, end) of the first match of `query` in `text`, or null. */
function matchRange(text: string, query: string): [number, number] | null {
  const needle = fold(query.trim()).folded
  if (!needle) return null
  const { folded, map } = fold(text)
  const at = folded.indexOf(needle)
  if (at < 0) return null
  const last = map[at + needle.length - 1] ?? text.length - 1
  return [map[at] ?? 0, last + 1]
}

type Item =
  | { kind: "template"; template: Template; calendar: Calendar | undefined }
  | { kind: "create"; query: string }

type Derived = {
  mode: "slash" | "plain"
  query: string
  items: Item[]
}

function derive(
  api: TemplateUiApi,
  dismissedFor: string | null
): Derived | null {
  const { title, templates, applied } = api
  if (applied || templates.length === 0 || dismissedFor === title) return null

  const slash = title.startsWith("/")
  const query = slash ? title.slice(1).trim() : title.trim()
  if (!slash && query.length < 2) return null

  const matches = templates
    .filter((template) => !query || matchRange(template.name, query))
    .toSorted((a, b) => b.usageCount - a.usageCount)
  const items: Item[] = (slash ? matches : matches.slice(0, MAX_PLAIN)).map(
    (template) => ({
      kind: "template",
      template,
      calendar: api.allCalendars.find((c) => c.id === template.calendarId),
    })
  )
  if (!slash) return items.length > 0 ? { mode: "plain", query, items } : null
  if (items.length === 0 && api.canManage && query) {
    items.push({ kind: "create", query })
  }
  return { mode: "slash", query, items }
}

function choose(item: Item | undefined, api: TemplateUiApi) {
  if (!item) return
  if (item.kind === "create") {
    toast(`Abriria a criação do modelo “${item.query}”`)
    return
  }
  // `apply` also selects the first spot.
  api.apply(item.template)
}

/** Sets the title through the input, so the sheet's own onChange runs. */
function writeTitle(api: TemplateUiApi, value: string) {
  const input = api.titleRef.current
  if (!input) return
  // oxlint-disable-next-line typescript/unbound-method -- invoked with the input as `this`
  const setter = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    "value"
  )?.set
  setter?.call(input, value)
  input.dispatchEvent(new Event("input", { bubbles: true }))
}

function onTitleKeyDown(event: KeyboardEvent<Field>, api: TemplateUiApi) {
  if (event.nativeEvent.isComposing) return
  const state = getUi()
  const list = derive(api, state.dismissedFor)
  if (!list) return
  const { items, mode } = list
  const count = items.length
  const engaged = mode === "slash" || state.navigated
  const active = Math.min(state.active, Math.max(count - 1, 0))

  switch (event.key) {
    case "ArrowDown":
      if (count === 0) return
      event.preventDefault()
      if (engaged) setUi({ active: (active + 1) % count })
      else setUi({ navigated: true, active: 0 })
      return
    case "ArrowUp":
      if (!engaged || count === 0) return
      event.preventDefault()
      setUi({ active: (active - 1 + count) % count })
      return
    case "Enter":
      if (event.metaKey || event.ctrlKey || event.shiftKey) return
      if (mode === "slash") {
        // "/xyz" is never a title worth submitting.
        event.preventDefault()
        choose(items[active], api)
      } else if (engaged) {
        event.preventDefault()
        choose(items[active], api)
      }
      return
    case "Tab":
      if (event.shiftKey || !engaged || !items[active]) return
      event.preventDefault()
      choose(items[active], api)
      return
    case "Escape":
      // Closes the list, not the sheet.
      event.preventDefault()
      event.stopPropagation()
      if (mode === "slash") writeTitle(api, "")
      else setUi({ dismissedFor: api.title })
      return
    default:
  }
}

// --- UI --------------------------------------------------------------------

function Highlight({ text, query }: { text: string; query: string }) {
  const range = matchRange(text, query)
  if (!range) return <>{text}</>
  const [start, end] = range
  return (
    <>
      {text.slice(0, start)}
      <b className="font-semibold text-foreground">{text.slice(start, end)}</b>
      {text.slice(end)}
    </>
  )
}

function Row({
  index,
  item,
  active,
  query,
  onChoose,
  onHover,
}: {
  index: number
  item: Item
  active: boolean
  query: string
  onChoose: () => void
  onHover: () => void
}) {
  const content =
    item.kind === "create" ? (
      <>
        <IconPlus
          aria-hidden
          className="size-3.5 shrink-0 text-muted-foreground"
        />
        <span className="min-w-0 flex-1 truncate">
          Criar modelo “{item.query}”
        </span>
      </>
    ) : (
      <>
        {item.calendar ? <CalendarDot color={item.calendar.color} /> : null}
        <span className="min-w-0 flex-1 truncate text-foreground/80">
          <Highlight text={item.template.name} query={query} />
        </span>
        {item.calendar ? (
          <span className="max-w-[38%] shrink-0 truncate text-xs text-muted-foreground">
            {item.calendar.name}
          </span>
        ) : null}
      </>
    )
  return (
    // oxlint-disable-next-line jsx-a11y/click-events-have-key-events -- keys are handled on the title input (combobox pattern)
    <div
      id={optionId(index)}
      role="option"
      aria-selected={active}
      tabIndex={-1}
      data-active={active || undefined}
      // Keep the caret in the title.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onChoose}
      onMouseMove={onHover}
      className="flex min-h-9 cursor-pointer items-center gap-2 rounded-lg px-2.5 text-sm select-none pointer-coarse:min-h-11 data-active:bg-foreground/[0.06]"
    >
      {content}
    </div>
  )
}

function Suggestions({ api, list }: { api: TemplateUiApi; list: Derived }) {
  const state = useSyncExternalStore(subscribe, getUi)
  const scroller = useRef<HTMLDivElement>(null)
  const active = Math.min(state.active, Math.max(list.items.length - 1, 0))

  useLayoutEffect(() => {
    scroller.current
      ?.querySelector<HTMLElement>(`[id="${optionId(active)}"]`)
      ?.scrollIntoView({ block: "nearest" })
  }, [active])

  const hasItems = list.items.length > 0
  return (
    <div className="rounded-xl bg-popover p-1 text-popover-foreground shadow-md ring-1 ring-foreground/10">
      {list.mode === "plain" ? (
        <p className="px-2.5 pt-1.5 pb-1 text-xs text-muted-foreground">
          Modelos
        </p>
      ) : null}
      {list.mode === "slash" &&
      (!hasItems || list.items[0]?.kind === "create") ? (
        <p className="flex min-h-9 items-center px-2.5 text-sm text-muted-foreground">
          <span className="truncate">
            Nenhum modelo com “{list.query || "…"}”
          </span>
        </p>
      ) : null}
      <div
        ref={scroller}
        id={LIST_ID}
        role="listbox"
        aria-label="Modelos"
        data-base-ui-swipe-ignore=""
        className="flex max-h-[14.5rem] [scrollbar-width:thin] flex-col overflow-y-auto overscroll-contain"
      >
        {list.items.map((item, index) => (
          <Row
            key={item.kind === "create" ? "create" : item.template.id}
            index={index}
            item={item}
            active={
              index === active && (list.mode === "slash" || state.navigated)
            }
            query={list.query}
            onChoose={() => choose(item, api)}
            onHover={() => {
              if (getUi().active !== index) setUi({ active: index })
            }}
          />
        ))}
      </div>
    </div>
  )
}

/** Quiet right-aligned hint (desktop) or "Modelos" button (phone), in the title row. */
function TitleSide({
  api,
  children,
}: {
  api: TemplateUiApi
  children: ReactNode
}) {
  const [host, setHost] = useState<Element | null>(null)
  useLayoutEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- reads a DOM ref that only exists after mount
    setHost(api.titleRef.current?.parentElement ?? null)
  }, [api.titleRef])
  return host ? createPortal(children, host) : null
}

function MobileTemplates({ api }: { api: TemplateUiApi }) {
  const [open, setOpen] = useState(false)
  const ordered = api.templates.toSorted((a, b) => b.usageCount - a.usageCount)
  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="absolute top-1/2 right-0 -translate-y-1/2 text-muted-foreground"
        onClick={() => setOpen(true)}
      >
        <IconTemplate aria-hidden data-icon="inline-start" />
        Modelos
      </Button>
      <Drawer open={open} onOpenChange={setOpen} showSwipeHandle>
        <DrawerContent
          finalFocus={false}
          className="[--drawer-content-height:min(26rem,70dvh)] data-[swipe-axis=y]:[--drawer-content-max-height:70dvh]"
        >
          <DrawerTitle className="sr-only">Modelos</DrawerTitle>
          <Command
            loop
            className="rounded-xl p-1"
            filter={(value, search) =>
              value.toLowerCase().includes(search.toLowerCase().trim()) ? 1 : 0
            }
          >
            <CommandInput
              placeholder="Buscar modelo"
              aria-label="Buscar modelo"
              className="text-base md:text-sm"
            />
            <CommandList className="mt-1 max-h-72" data-base-ui-swipe-ignore="">
              <CommandEmpty>Nenhum modelo encontrado</CommandEmpty>
              {ordered.map((template) => {
                const calendar = api.allCalendars.find(
                  (c) => c.id === template.calendarId
                )
                return (
                  <CommandItem
                    key={template.id}
                    value={`${template.name} ${calendar?.name ?? ""} ${template.id}`}
                    onSelect={() => {
                      setOpen(false)
                      api.apply(template)
                    }}
                    className="min-h-11 gap-2"
                  >
                    {calendar ? <CalendarDot color={calendar.color} /> : null}
                    <span className="min-w-0 flex-1 truncate">
                      {template.name}
                    </span>
                    {calendar ? (
                      <span className="max-w-[40%] truncate text-xs text-muted-foreground">
                        {calendar.name}
                      </span>
                    ) : null}
                  </CommandItem>
                )
              })}
            </CommandList>
          </Command>
        </DrawerContent>
      </Drawer>
    </>
  )
}

function useTitleFocused(api: TemplateUiApi) {
  const [focused, setFocused] = useState(
    () => document.activeElement === api.titleRef.current
  )
  useEffect(() => {
    const input = api.titleRef.current
    if (!input) return undefined
    const on = () => setFocused(true)
    const off = () => setFocused(false)
    // oxlint-disable-next-line react/set-state-in-effect -- syncs with the input that only exists after mount
    setFocused(document.activeElement === input)
    input.addEventListener("focus", on)
    input.addEventListener("blur", off)
    return () => {
      input.removeEventListener("focus", on)
      input.removeEventListener("blur", off)
    }
  }, [api.titleRef])
  return focused
}

function TitleSearch({ api }: { api: TemplateUiApi }) {
  const state = useSyncExternalStore(subscribe, getUi)
  const focused = useTitleFocused(api)
  const list = derive(api, state.dismissedFor)
  const open = list !== null
  const engaged = list?.mode === "slash" || state.navigated
  const active = Math.min(
    state.active,
    Math.max((list?.items.length ?? 1) - 1, 0)
  )

  // Typing starts the list over: first row, not yet "entered".
  useEffect(() => {
    setUi({ active: 0, navigated: false })
    // oxlint-disable-next-line react/exhaustive-effect-dependencies -- the title is the trigger, not a value read
  }, [api.title])

  // Combobox semantics on the sheet's own title input.
  useEffect(() => {
    const input = api.titleRef.current
    if (!input) return undefined
    input.setAttribute("role", "combobox")
    input.setAttribute("aria-autocomplete", "list")
    input.setAttribute("aria-haspopup", "listbox")
    input.setAttribute("aria-expanded", String(open))
    if (open) input.setAttribute("aria-controls", LIST_ID)
    else input.removeAttribute("aria-controls")
    if (open && engaged && list.items.length > 0) {
      input.setAttribute("aria-activedescendant", optionId(active))
    } else input.removeAttribute("aria-activedescendant")
    return undefined
  })
  useEffect(() => {
    const input = api.titleRef.current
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
  }, [api.titleRef])

  const hasTemplates = api.templates.length > 0
  const empty = api.title === "" && !api.applied && hasTemplates

  return (
    <MotionConfig reducedMotion="user">
      {empty && !api.mobile && focused ? (
        <TitleSide api={api}>
          <span
            aria-hidden
            className="pointer-events-none absolute top-1/2 right-0 flex -translate-y-1/2 items-center gap-1.5 text-xs text-muted-foreground/70 select-none"
          >
            <kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded-[5px] bg-foreground/[0.06] px-1 font-sans text-[11px] leading-none font-medium shadow-[inset_0_-1px_0_oklch(0_0_0/0.12)]">
              /
            </kbd>
            modelos
          </span>
        </TitleSide>
      ) : null}
      {empty && api.mobile ? (
        <TitleSide api={api}>
          <MobileTemplates api={api} />
        </TitleSide>
      ) : null}

      <div className="relative h-0">
        <AnimatePresence initial={false}>
          {list ? (
            <motion.div
              key="list"
              initial={{ opacity: 0, y: 4, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, transition: { duration: 0.09 } }}
              transition={{ duration: 0.12, ease: EASE }}
              style={{ transformOrigin: "top" }}
              className={cn("absolute inset-x-0 top-1 z-30")}
            >
              <Suggestions api={api} list={list} />
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>

      {api.applied ? (
        <motion.p
          key={api.applied.id}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.12, ease: "easeOut" }}
          className="mt-1 flex min-w-0 items-baseline gap-1 text-xs text-muted-foreground"
        >
          <span className="min-w-0 truncate">
            Modelo{" "}
            <span className="font-medium text-foreground">
              {api.applied.name}
            </span>
          </span>
          <span aria-hidden>·</span>
          <button
            type="button"
            className="shrink-0 cursor-pointer rounded-sm underline-offset-2 outline-none focus-visible:ring-2 focus-visible:ring-ring/50 [@media(hover:hover)]:hover:text-foreground [@media(hover:hover)]:hover:underline"
            onClick={api.clear}
          >
            Desfazer
          </button>
        </motion.p>
      ) : null}
    </MotionConfig>
  )
}

export const titleSearch: SheetSlots = {
  titleAddon: TitleSearch,
  onTitleKeyDown,
}
