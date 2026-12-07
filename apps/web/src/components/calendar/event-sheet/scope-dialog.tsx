import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react"

import { Button } from "@workspace/ui/components/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@workspace/ui/components/dialog"
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerTitle,
} from "@workspace/ui/components/drawer"
import { useIsMobile } from "@workspace/ui/hooks/use-mobile"

import { SWIPE_IGNORE } from "@/components/calendar/event-sheet/swipe-ignore"
import { useCoarsePointer } from "@/components/calendar/event-sheet/use-coarse-pointer"
import type { SeriesScope } from "@/lib/calendar/types"

type ScopeAction = "edit" | "delete" | "move" | "calendar"

type ScopeRequest = {
  action: ScopeAction
  /** The scopes on offer, in order; the first is chosen and focused. */
  allowed?: SeriesScope[]
}

type Ask = (request: ScopeRequest) => Promise<SeriesScope | null>

const ALL_SCOPES: SeriesScope[] = ["this", "following", "all"]

const COPY: Record<
  ScopeAction,
  {
    title: string
    question: string
    confirm: string
    hints: Record<SeriesScope, string>
  }
> = {
  edit: {
    title: "Editar evento recorrente",
    question: "Quais eventos da série recebem as alterações?",
    confirm: "Salvar",
    hints: {
      this: "Muda só esta data",
      following: "Muda esta data e as próximas",
      all: "Muda a série inteira",
    },
  },
  delete: {
    title: "Excluir evento recorrente",
    question: "Quais eventos da série serão excluídos?",
    confirm: "Excluir",
    hints: {
      this: "Remove só esta data",
      following: "Remove esta data e as próximas",
      all: "Remove a série inteira",
    },
  },
  move: {
    title: "Mover evento recorrente",
    question: "Quais eventos da série serão movidos?",
    confirm: "Mover",
    hints: {
      this: "Move só esta data",
      following: "Move esta data e as próximas",
      all: "Move a série inteira",
    },
  },
  // Changing the calendar: the API refuses it for a single date, so callers
  // offer only "following" and "all" (the `this` hint is never shown).
  calendar: {
    title: "Mover para outro calendário",
    question: "Quais eventos da série mudam de calendário?",
    confirm: "Mover",
    hints: {
      this: "Move só esta data",
      following: "Move esta data e as próximas",
      all: "Move a série inteira",
    },
  },
}

const LABELS: Record<SeriesScope, string> = {
  this: "Somente este evento",
  following: "Este e os seguintes",
  all: "Todos os eventos",
}

const AskContext = createContext<Ask | null>(null)

type Open = {
  key: number
  action: ScopeAction
  allowed: SeriesScope[]
  /** Decided when it opened: a rotation must not swap the container. */
  drawer: boolean
}

/**
 * The options of the question, as native radios: arrows move (and choose),
 * Enter submits the form, a tap chooses. Choosing is separate from
 * confirming so a mis-tap on a phone never deletes a series.
 */
function ScopeChoices({
  action,
  allowed,
  firstRef,
  onResolve,
}: {
  action: ScopeAction
  allowed: SeriesScope[]
  firstRef: RefObject<HTMLInputElement | null>
  onResolve: (scope: SeriesScope | null) => void
}) {
  const copy = COPY[action]
  const name = useId()
  const [chosen, setChosen] = useState<SeriesScope | undefined>(allowed[0])
  const form = useRef<HTMLFormElement>(null)

  // Deleting: Delete again confirms the scope in view (the keys asked for
  // it). Native listener, so every control of the dialog is covered.
  useEffect(() => {
    const element = form.current
    if (action !== "delete" || !chosen || !element) return undefined
    const scope = chosen
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Delete" && event.key !== "Backspace") return
      if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) return
      if (event.shiftKey) return
      if (
        event.target instanceof Element &&
        event.target.closest("input:not([type=radio]), textarea")
      ) {
        return
      }
      event.preventDefault()
      onResolve(scope)
    }
    element.addEventListener("keydown", onKeyDown)
    return () => element.removeEventListener("keydown", onKeyDown)
  }, [action, chosen, onResolve])

  return (
    <form
      ref={form}
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        onResolve(chosen ?? null)
      }}
      className="flex flex-col gap-4"
    >
      <div
        role="radiogroup"
        aria-label={copy.title}
        className="flex flex-col gap-2"
      >
        {allowed.map((scope, index) => (
          <label
            key={scope}
            className="group flex min-h-14 w-full cursor-pointer items-center gap-3 rounded-lg border bg-card px-3.5 py-2.5 text-left transition-[background-color,border-color,scale] duration-150 ease-out-strong select-none [-webkit-tap-highlight-color:transparent] hover:bg-muted active:scale-[0.99] has-checked:border-foreground/40 has-checked:bg-muted/60 has-focus-visible:ring-3 has-focus-visible:ring-ring/50"
            {...SWIPE_IGNORE}
          >
            <input
              ref={index === 0 ? firstRef : undefined}
              type="radio"
              name={name}
              value={scope}
              checked={scope === chosen}
              onChange={() => setChosen(scope)}
              className="peer sr-only"
            />
            <span
              aria-hidden
              className="grid size-4 shrink-0 place-items-center rounded-full border border-input transition-colors duration-150 ease-out-strong peer-checked:border-foreground"
            >
              <span className="size-2 scale-50 rounded-full bg-foreground opacity-0 transition-[scale,opacity] duration-150 ease-out-strong group-has-checked:scale-100 group-has-checked:opacity-100 motion-reduce:scale-100" />
            </span>
            <span className="flex min-w-0 flex-col">
              <span className="text-sm font-medium">{LABELS[scope]}</span>
              <span className="truncate text-xs text-muted-foreground">
                {copy.hints[scope]}
              </span>
            </span>
          </label>
        ))}
      </div>

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button
          type="button"
          variant="outline"
          size="lg"
          className="h-11 rounded-lg px-4 sm:h-10"
          onClick={() => onResolve(null)}
          {...SWIPE_IGNORE}
        >
          Cancelar
        </Button>
        <Button
          type="submit"
          variant={action === "delete" ? "destructive" : "default"}
          size="lg"
          className="h-11 rounded-lg px-4 sm:h-10"
          disabled={!chosen}
          {...SWIPE_IGNORE}
        >
          {copy.confirm}
        </Button>
      </div>
    </form>
  )
}

function Header({
  title,
  question,
  Title,
  Description,
}: {
  title: string
  question: string
  Title: (props: { className?: string; children: ReactNode }) => ReactNode
  Description: (props: { className?: string; children: ReactNode }) => ReactNode
}) {
  return (
    <div className="flex flex-col gap-1">
      <Title className="font-display text-base leading-tight font-medium tracking-tight">
        {title}
      </Title>
      <Description className="text-sm text-muted-foreground">
        {question}
      </Description>
    </div>
  )
}

/**
 * Asks which occurrences of a series an edit, move or delete reaches.
 * `useAskScope()` returns a promise that resolves with the scope, or `null`
 * when the person cancels (Esc, outside, "Cancelar"). A second question while
 * one is open settles the first with `null`.
 *
 * A compact centered dialog with a fine pointer; a bottom drawer on a finger
 * or a narrow screen. Opened by an action, so it is a deliberate pause:
 * standard dialog motion, which the primitives already reduce.
 */
export function ScopeDialogProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<Open | null>(null)
  const [open, setOpen] = useState(false)
  const resolver = useRef<((scope: SeriesScope | null) => void) | null>(null)
  const counter = useRef(0)
  const firstRef = useRef<HTMLInputElement | null>(null)

  const narrow = useIsMobile()
  const coarse = useCoarsePointer()
  const latest = useRef(narrow || coarse)
  useEffect(() => {
    latest.current = narrow || coarse
  })

  const resolve = useCallback((scope: SeriesScope | null) => {
    const pending = resolver.current
    resolver.current = null
    pending?.(scope)
    setOpen(false)
  }, [])

  const ask = useCallback<Ask>(
    ({ action, allowed = ALL_SCOPES }) =>
      new Promise<SeriesScope | null>((done) => {
        resolver.current?.(null)
        if (allowed.length === 0) {
          resolver.current = null
          done(null)
          return
        }
        resolver.current = done
        counter.current += 1
        setState({
          key: counter.current,
          action,
          allowed,
          drawer: latest.current,
        })
        setOpen(true)
      }),
    []
  )

  // Nothing is left waiting forever when the page goes away.
  useEffect(
    () => () => {
      resolver.current?.(null)
      resolver.current = null
    },
    []
  )

  const onOpenChange = useCallback(
    (next: boolean) => {
      if (!next) resolve(null)
    },
    [resolve]
  )

  const copy = state ? COPY[state.action] : null
  const body =
    state && copy ? (
      <ScopeChoices
        key={state.key}
        action={state.action}
        allowed={state.allowed}
        firstRef={firstRef}
        onResolve={resolve}
      />
    ) : null

  return (
    <AskContext.Provider value={ask}>
      {children}
      {state && copy ? (
        state.drawer ? (
          <Drawer open={open} onOpenChange={onOpenChange} showSwipeHandle>
            <DrawerContent
              initialFocus={firstRef}
              className="bg-card data-[swipe-direction=down]:rounded-t-2xl"
            >
              <div className="flex flex-col gap-4 px-4 pt-2 pb-[calc(env(safe-area-inset-bottom,0px)+1rem)]">
                <Header
                  title={copy.title}
                  question={copy.question}
                  Title={DrawerTitle}
                  Description={DrawerDescription}
                />
                {body}
              </div>
            </DrawerContent>
          </Drawer>
        ) : (
          <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent
              showCloseButton={false}
              initialFocus={firstRef}
              className="gap-4 p-4 sm:max-w-sm"
            >
              <Header
                title={copy.title}
                question={copy.question}
                Title={DialogTitle}
                Description={DialogDescription}
              />
              {body}
            </DialogContent>
          </Dialog>
        )
      ) : null}
    </AskContext.Provider>
  )
}

/** Resolves with the chosen scope, or `null` when the person backs out. */
export function useAskScope(): Ask {
  const ask = useContext(AskContext)
  if (!ask) {
    throw new Error("useAskScope must be used inside <ScopeDialogProvider>")
  }
  return ask
}
