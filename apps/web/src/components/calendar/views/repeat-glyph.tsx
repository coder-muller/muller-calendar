import { IconRepeat } from "@tabler/icons-react"

import { cn } from "@workspace/ui/lib/utils"

/**
 * Marks an occurrence of a repeating event. Fixed size and `shrink-0`, so the
 * title is laid out the same on first paint and never truncates differently.
 */
export function RepeatGlyph({ className }: { className?: string }) {
  return (
    <IconRepeat
      aria-label="Repete"
      className={cn("size-3 shrink-0 text-muted-foreground", className)}
    />
  )
}
