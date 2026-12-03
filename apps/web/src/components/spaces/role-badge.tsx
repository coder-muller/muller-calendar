import { Badge } from "@workspace/ui/components/badge"
import { cn } from "@workspace/ui/lib/utils"

/**
 * The role of a member or invitation. The owner is the only filled badge, so
 * who holds the space stands out without any colour.
 */
export function RoleBadge({
  label,
  isOwner = false,
  className,
}: {
  label: string
  isOwner?: boolean
  className?: string
}) {
  return (
    <Badge
      variant={isOwner ? "default" : "secondary"}
      className={cn("max-w-40 min-w-0", className)}
    >
      <span className="truncate">{label}</span>
    </Badge>
  )
}
