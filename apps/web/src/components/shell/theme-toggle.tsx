import { useSyncExternalStore } from "react"
import { IconBrightness } from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"

import { useTheme } from "@/components/theme-provider"

function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange)
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["class"],
  })
  return () => observer.disconnect()
}

/** What is on screen now, whether chosen or inherited from the system. */
function useIsDark() {
  return useSyncExternalStore(
    subscribe,
    () => document.documentElement.classList.contains("dark"),
    () => false
  )
}

/**
 * Light or dark in one press. It flips what is on screen; the first press
 * turns a "system" theme into an explicit choice, which is what someone
 * reaching for the switch means.
 */
export function ThemeToggle() {
  const { setTheme } = useTheme()
  const dark = useIsDark()

  return (
    <Button
      variant="ghost"
      size="icon"
      className="rounded-lg text-muted-foreground hover:text-foreground max-sm:size-11"
      aria-label={dark ? "Usar tema claro" : "Usar tema escuro"}
      onClick={() => setTheme(dark ? "light" : "dark")}
    >
      <IconBrightness aria-hidden className="size-[18px]" />
    </Button>
  )
}
