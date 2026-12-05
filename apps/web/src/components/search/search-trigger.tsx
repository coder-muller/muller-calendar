import { IconSearch } from "@tabler/icons-react"

import { useIsMobile } from "@workspace/ui/hooks/use-mobile"

import { IS_MAC, MOD } from "@/components/search/modifier"
import { useSearchPalette } from "@/components/search/search-provider"

/**
 * The header's way into the search: a muted pill beside the avatar on a desk
 * (up to 260px wide), a 40px icon button on a phone.
 */
export function SearchTrigger() {
  const { open, triggerRef } = useSearchPalette()
  const phone = useIsMobile()

  if (phone) {
    return (
      <button
        ref={triggerRef}
        type="button"
        aria-label="Pesquisar eventos"
        aria-haspopup="dialog"
        onClick={open}
        className="grid size-10 shrink-0 place-items-center rounded-lg text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
      >
        <IconSearch aria-hidden className="size-5" stroke={1.75} />
      </button>
    )
  }

  return (
    <button
      ref={triggerRef}
      type="button"
      aria-haspopup="dialog"
      aria-keyshortcuts={IS_MAC ? "Meta+K" : "Control+K"}
      onClick={open}
      className="flex h-8 w-full max-w-[260px] items-center gap-2 rounded-lg bg-muted/70 px-2.5 text-[13px] text-muted-foreground transition-colors duration-150 outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
    >
      <IconSearch aria-hidden className="size-4 shrink-0" stroke={1.75} />
      <span className="min-w-0 flex-1 truncate text-left">Pesquisar</span>
      <span aria-hidden className="shrink-0 text-xs text-muted-foreground/70">
        {MOD}K
      </span>
    </button>
  )
}
