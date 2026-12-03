/**
 * The one style of the date and time buttons of a row: a quiet grey pill that
 * darkens on hover, presses in, and turns ink-ish while its popup is open.
 */
export const PILL =
  "inline-flex h-8 items-center justify-center rounded-md border-0 bg-muted px-2.5 text-sm font-medium text-foreground outline-none select-none transition-[background-color,scale] duration-150 ease-out-strong hover:bg-foreground/[0.07] focus-visible:ring-3 focus-visible:ring-ring/50 active:scale-[0.97] aria-expanded:bg-foreground/10 pointer-coarse:h-9"

/** Width of a time pill; the collapsing column is this plus its 8px gap. */
export const TIME_PILL_WIDTH = "w-[4.75rem]"
