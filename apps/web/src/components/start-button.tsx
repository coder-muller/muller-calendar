import type { ComponentProps } from "react"

import { Button } from "@workspace/ui/components/button"
import { cn } from "@workspace/ui/lib/utils"

import { LogoMark } from "@/components/logo.tsx"

/**
 * The page's one call to action, carrying the brand mark: on hover its now line
 * runs through the circle, so "Começar agora" reads as the moment starting.
 */
export function StartButton({
  className,
  ...props
}: ComponentProps<typeof Button>) {
  return (
    <Button size="lg" className={cn("gap-2 pr-5 pl-4", className)} {...props}>
      <LogoMark interactive className="size-[18px]" />
      Começar agora
    </Button>
  )
}
