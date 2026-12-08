import { createContext, type ComponentType, type ReactNode } from "react"

/**
 * The drawer's title and close button, handed down by the phone frame (the
 * only code that imports the drawer) to the sheet's cards. `null` on a desk,
 * where the sheet's own are used.
 */
export type PhoneParts = {
  Title: ComponentType<{ className?: string; children?: ReactNode }>
  Close: ComponentType<{ render?: React.ReactElement; children?: ReactNode }>
}

export const PhonePartsContext = createContext<PhoneParts | null>(null)
