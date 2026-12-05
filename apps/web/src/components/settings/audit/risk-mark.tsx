import type { AuditRisk } from "api/audit-shared"

import { cn } from "@workspace/ui/lib/utils"

import { RISK_LABELS } from "@/lib/audit/copy"

/**
 * The one place the log uses color, and only for what deserves a look: high
 * is the soft coral of the calendar's now line, medium the amber event
 * pastel. Low stays a quiet grey. The words stay ink or muted.
 */
const RISK_DOT: Record<AuditRisk, string> = {
  low: "bg-muted-foreground/40",
  medium: "bg-event-amber",
  high: "bg-calendar-now",
}

export function RiskDot({
  risk,
  className,
}: {
  risk: AuditRisk
  className?: string
}) {
  return (
    <span
      aria-hidden
      className={cn("size-2 shrink-0 rounded-full", RISK_DOT[risk], className)}
    />
  )
}

/** A dot and the level's name. */
export function RiskMark({
  risk,
  className,
}: {
  risk: AuditRisk
  className?: string
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 text-xs whitespace-nowrap",
        risk === "high" ? "text-foreground" : "text-muted-foreground",
        className
      )}
    >
      {/* 12px lowercase text sits low in its line box: 1px down centres the dot on it. */}
      <RiskDot risk={risk} className="translate-y-px" />
      {RISK_LABELS[risk]}
    </span>
  )
}
