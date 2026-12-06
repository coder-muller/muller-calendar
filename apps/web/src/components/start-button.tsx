import { Link } from "@tanstack/react-router"

import { buttonVariants } from "@workspace/ui/components/button"
import { cn } from "@workspace/ui/lib/utils"

import { LogoMark } from "@/components/logo"

/**
 * The landing's call to action, in the hero and at the close: a link to /sign-in carrying the brand mark.
 * On hover the mark's now line runs through the circle, so "Começar agora"
 * reads as the moment starting. A plain `<a>` styled as a button (no
 * `role="button"`); `buttonVariants` supplies the `group/button` class the
 * mark relies on, and the press scale is explicit because the base variant
 * only matches `:enabled:active`, which a link never gets.
 */
export function StartButton({ className }: { className?: string }) {
  return (
    <Link
      to="/sign-in"
      className={cn(
        buttonVariants({ size: "lg" }),
        "gap-2 pr-5 pl-4 active:scale-[0.96]",
        className
      )}
    >
      <LogoMark interactive className="size-[18px]" />
      Começar agora
    </Link>
  )
}
