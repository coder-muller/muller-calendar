import {
  createContext,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react"

import { useIsMobile } from "@workspace/ui/hooks/use-mobile"

import {
  LazyScopePopup,
  loadScopePopup,
} from "@/components/calendar/event-sheet/lazy-parts"
import type {
  ScopeAction,
  ScopeQuestion,
} from "@/components/calendar/event-sheet/scope-popup"
import { useCoarsePointer } from "@/components/calendar/event-sheet/use-coarse-pointer"
import type { SeriesScope } from "@/lib/calendar/types"

type ScopeRequest = {
  action: ScopeAction
  /** The scopes on offer, in order; the first is chosen and focused. */
  allowed?: SeriesScope[]
}

type Ask = (request: ScopeRequest) => Promise<SeriesScope | null>

const ALL_SCOPES: SeriesScope[] = ["this", "following", "all"]

const AskContext = createContext<Ask | null>(null)

/**
 * Asks which occurrences of a series an edit, move or delete reaches.
 * `useAskScope()` returns a promise that resolves with the scope, or `null`
 * when the person cancels (Esc, outside, "Cancelar"). A second question while
 * one is open settles the first with `null`.
 *
 * A compact centered dialog with a fine pointer; a bottom drawer on a finger
 * or a narrow screen (`ScopePopup`, loaded apart). Opened by an action, so it
 * is a deliberate pause: standard dialog motion, which the primitives already
 * reduce.
 */
export function ScopeDialogProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<ScopeQuestion | null>(null)
  const [open, setOpen] = useState(false)
  const resolver = useRef<((scope: SeriesScope | null) => void) | null>(null)
  const counter = useRef(0)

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
        // The dialog mounts open the moment its code is here (as the bundled
        // one did). If the code cannot be fetched (a stale chunk after a
        // deploy) the question is answered as cancelled, not left waiting.
        const key = counter.current
        loadScopePopup().catch(() => {
          if (resolver.current !== done) return
          resolve(null)
          setState((current) => (current?.key === key ? null : current))
        })
      }),
    [resolve]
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

  return (
    <AskContext.Provider value={ask}>
      {children}
      {state ? (
        <Suspense fallback={null}>
          <LazyScopePopup
            question={state}
            open={open}
            onOpenChange={onOpenChange}
            onResolve={resolve}
          />
        </Suspense>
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
