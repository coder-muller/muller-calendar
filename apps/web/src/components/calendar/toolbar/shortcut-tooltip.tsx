import type { ReactElement } from "react"

import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@workspace/ui/components/tooltip"

/**
 * A tooltip that names the action and, when there is one, its key. The
 * child is the trigger itself (no wrapper element), so layout and focus stay
 * as they were. Touch never hovers, so phones never see these.
 */
export function ShortcutTooltip({
  label,
  shortcut,
  side = "bottom",
  children,
}: {
  label: string
  /** Shown as a key cap: "T", "←", "⌘B". */
  shortcut?: string
  side?: "top" | "bottom" | "left" | "right"
  children: ReactElement
}) {
  return (
    <Tooltip>
      <TooltipTrigger render={children} />
      <TooltipContent side={side}>
        {label}
        {shortcut ? (
          <kbd className="rounded-[4px] bg-background/20 px-1.5 py-px font-mono text-[11px] leading-4">
            {shortcut}
          </kbd>
        ) : null}
      </TooltipContent>
    </Tooltip>
  )
}
