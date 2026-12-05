import {
  createContext,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react"
import { createPortal } from "react-dom"

const HeaderSlotContext = createContext<{
  element: HTMLElement | null
  setElement: (element: HTMLElement | null) => void
} | null>(null)

function useHeaderSlot() {
  const value = useContext(HeaderSlotContext)
  if (!value) {
    throw new Error("HeaderSlot must be used inside HeaderSlotProvider")
  }
  return value
}

/**
 * Lets a page put actions in the app header. The header sits above the page's
 * own providers, so a page cannot render into it directly; it portals instead,
 * and its controls keep the context (tooltips, panels) of where they were
 * written.
 */
export function HeaderSlotProvider({ children }: { children: ReactNode }) {
  const [element, setElement] = useState<HTMLElement | null>(null)

  const value = useMemo(() => ({ element, setElement }), [element])

  return <HeaderSlotContext value={value}>{children}</HeaderSlotContext>
}

/**
 * Where the header draws what pages portal in. It collapses when empty, so
 * pages without actions leave no gap.
 */
export function HeaderSlotTarget() {
  const { setElement } = useHeaderSlot()

  return (
    <div ref={setElement} className="flex shrink-0 items-center empty:hidden" />
  )
}

/** Renders its children in the header, between the search and the avatar. */
export function HeaderSlot({ children }: { children: ReactNode }) {
  const { element } = useHeaderSlot()

  return element ? createPortal(children, element) : null
}
