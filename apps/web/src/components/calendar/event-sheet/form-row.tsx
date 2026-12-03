import type { ReactNode } from "react"

import { cn } from "@workspace/ui/lib/utils"

/**
 * A section of the form: a quiet icon in a fixed gutter and the content
 * beside it, so every section starts on the same vertical line.
 */
export function FormRow({
  icon,
  children,
  className,
}: {
  icon: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <div
      className={cn(
        "grid grid-cols-[1.25rem_minmax(0,1fr)] gap-x-3",
        className
      )}
    >
      {/* Centred on the first 44px field (36px on a desk). */}
      <span className="mt-3 flex size-5 items-center justify-center text-muted-foreground pointer-fine:md:mt-2">
        {icon}
      </span>
      <div className="min-w-0">{children}</div>
    </div>
  )
}
