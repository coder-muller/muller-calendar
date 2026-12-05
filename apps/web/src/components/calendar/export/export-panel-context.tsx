import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react"

type ExportPanelContextValue = {
  open: boolean
  setOpen: (open: boolean) => void
  /** The toolbar icon, the phone sidebar row and the "E" key all call this. */
  openPanel: () => void
}

const ExportPanelContext = createContext<ExportPanelContextValue | null>(null)

/**
 * Holds only whether the export panel is open, so every way of opening it
 * (and the one panel mounted in the page) share one switch.
 */
export function ExportPanelProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const openPanel = useCallback(() => setOpen(true), [])
  const value = useMemo(() => ({ open, setOpen, openPanel }), [open, openPanel])

  return (
    <ExportPanelContext.Provider value={value}>
      {children}
    </ExportPanelContext.Provider>
  )
}

export function useExportPanel(): ExportPanelContextValue {
  const context = useContext(ExportPanelContext)
  if (!context) {
    throw new Error(
      "useExportPanel must be used within an ExportPanelProvider."
    )
  }
  return context
}
