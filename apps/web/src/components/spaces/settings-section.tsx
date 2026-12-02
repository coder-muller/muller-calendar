import { useId, type ReactNode } from "react"

import { cn } from "@workspace/ui/lib/utils"

/**
 * One block of a settings screen: a title and what it controls, then the
 * controls. The footer holds the section's save action, on the trailing
 * side. `tone="danger"` is for irreversible actions only; it tints the
 * hairline, never the whole card.
 */
export function SettingsSection({
  title,
  description,
  footer,
  tone = "default",
  className,
  children,
}: {
  title: ReactNode
  description?: ReactNode
  footer?: ReactNode
  tone?: "default" | "danger"
  className?: string
  children?: ReactNode
}) {
  const titleId = useId()

  return (
    <section
      aria-labelledby={titleId}
      className={cn(
        "overflow-hidden rounded-xl border bg-card text-card-foreground",
        tone === "danger" && "border-destructive/30",
        className
      )}
    >
      <div className="flex flex-col gap-1 p-4 sm:p-6">
        <h2
          id={titleId}
          className={cn(
            "text-base font-medium",
            tone === "danger" && "text-destructive"
          )}
        >
          {title}
        </h2>
        {description ? (
          <p className="max-w-prose text-sm text-pretty text-muted-foreground">
            {description}
          </p>
        ) : null}
      </div>
      {children ? (
        <div className="px-4 pb-4 sm:px-6 sm:pb-6">{children}</div>
      ) : null}
      {footer ? (
        <div
          className={cn(
            "flex flex-wrap items-center justify-end gap-3 border-t bg-muted/40 px-4 py-3 sm:px-6",
            tone === "danger" && "border-destructive/30"
          )}
        >
          {footer}
        </div>
      ) : null}
    </section>
  )
}
