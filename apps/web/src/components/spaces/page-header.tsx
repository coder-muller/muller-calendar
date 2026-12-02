import type { ReactNode } from "react"

import { cn } from "@workspace/ui/lib/utils"

/**
 * The top of a screen: the page's one `h1`, a short line saying what the page
 * is for, and its primary action on the trailing side. On a phone the action
 * drops below, full width of its content, so it stays a 44px target.
 */
export function PageHeader({
  title,
  description,
  actions,
  className,
}: {
  title: ReactNode
  description?: ReactNode
  actions?: ReactNode
  className?: string
}) {
  return (
    <header
      className={cn(
        "flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between",
        className
      )}
    >
      <div className="flex min-w-0 flex-col gap-1.5">
        <h1 className="text-2xl font-semibold text-balance [overflow-wrap:anywhere]">
          {title}
        </h1>
        {description ? (
          <p className="max-w-prose text-sm text-pretty text-muted-foreground">
            {description}
          </p>
        ) : null}
      </div>
      {actions ? (
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {actions}
        </div>
      ) : null}
    </header>
  )
}
