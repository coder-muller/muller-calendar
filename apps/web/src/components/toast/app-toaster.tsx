import { useEffect } from "react"
import { Toaster } from "sonner"

import { useTheme } from "@/components/theme-provider"

import "./toast.css"

const BOTTOM = "var(--toast-bottom)"
const SIDE = {
  left: "max(0.75rem, env(safe-area-inset-left))",
  right: "max(0.75rem, env(safe-area-inset-right))",
}

/**
 * The one toaster. Toasts draw themselves (`ToastCard`), so Sonner adds no
 * styles or icons: a 356px column in the corner on a desktop, the full width
 * above the "Novo evento" button on a phone (`--toast-bottom` in toast.css).
 */
export function AppToaster() {
  const { theme } = useTheme()

  // Sonner pauses its timer while the page is away; the ring follows.
  useEffect(() => {
    const root = document.documentElement
    const sync = () => root.toggleAttribute("data-page-hidden", document.hidden)
    sync()
    document.addEventListener("visibilitychange", sync)
    return () => {
      document.removeEventListener("visibilitychange", sync)
      root.removeAttribute("data-page-hidden")
    }
  }, [])

  return (
    <Toaster
      theme={theme}
      position="bottom-right"
      containerAriaLabel="Avisos"
      visibleToasts={3}
      gap={12}
      offset={{ bottom: BOTTOM, right: 24 }}
      mobileOffset={{ bottom: BOTTOM, ...SIDE }}
      // Unstyled toasts get no width from Sonner on a desktop (up to 600px it
      // spans the screen itself), so each one takes the stack's width.
      toastOptions={{ unstyled: true, className: "min-[601px]:w-(--width)" }}
    />
  )
}
