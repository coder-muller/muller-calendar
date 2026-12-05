import { cn } from "@workspace/ui/lib/utils"

/**
 * A key cap: neutral, decorative (the button it sits in carries
 * `aria-keyshortcuts`) and hidden where there is no keyboard to press it on.
 */
export function Kbd({
  children,
  className,
}: {
  children: string
  className?: string
}) {
  return (
    <kbd
      aria-hidden
      className={cn(
        "inline-flex h-5 min-w-5 items-center justify-center rounded-[5px] border border-border bg-muted/60 px-1 font-sans text-[11px] leading-none font-medium text-muted-foreground pointer-coarse:hidden",
        className
      )}
    >
      {children}
    </kbd>
  )
}
