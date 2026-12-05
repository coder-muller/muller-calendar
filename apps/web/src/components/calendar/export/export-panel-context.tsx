import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react"

type ExportActions = {
  setOpen: (open: boolean) => void
  /** The toolbar icon and the "E" key call this. */
  openPanel: () => void
  /**
   * Opens the panel once another overlay (the phone sidebar drawer) has had
   * `delayMs` to leave, so two modal drawers never overlap.
   */
  openPanelAfter: (delayMs: number) => void
  /** Drops an `openPanelAfter` that has not fired yet. */
  cancelPendingOpen: () => void
}

/**
 * Two contexts on purpose: the actions never change, so the calendar grid,
 * the toolbar and the shortcuts that only open the panel do not re-render
 * when it opens or closes. Only the panel itself reads `open`.
 */
const ExportActionsContext = createContext<ExportActions | null>(null)
const ExportOpenContext = createContext<boolean | null>(null)

/**
 * Holds only whether the export panel is open, so every way of opening it
 * (and the one panel mounted in the page) share one switch.
 */
export function ExportPanelProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const timer = useRef<number | undefined>(undefined)

  const cancelPending = useCallback(
    () => window.clearTimeout(timer.current),
    []
  )
  // The delayed opening must not outlive the page.
  useEffect(() => cancelPending, [cancelPending])

  const actions = useMemo<ExportActions>(
    () => ({
      setOpen,
      openPanel: () => {
        cancelPending()
        setOpen(true)
      },
      openPanelAfter: (delayMs) => {
        cancelPending()
        timer.current = window.setTimeout(() => setOpen(true), delayMs)
      },
      cancelPendingOpen: cancelPending,
    }),
    [cancelPending]
  )

  return (
    <ExportActionsContext.Provider value={actions}>
      <ExportOpenContext.Provider value={open}>
        {children}
      </ExportOpenContext.Provider>
    </ExportActionsContext.Provider>
  )
}

/** Stable: reading it never re-renders on the panel opening or closing. */
export function useExportActions(): ExportActions {
  const context = useContext(ExportActionsContext)
  if (!context) {
    throw new Error(
      "useExportActions must be used within an ExportPanelProvider."
    )
  }
  return context
}

/** Only the panel itself needs this. */
export function useExportOpen(): boolean {
  const open = useContext(ExportOpenContext)
  if (open === null) {
    throw new Error("useExportOpen must be used within an ExportPanelProvider.")
  }
  return open
}
