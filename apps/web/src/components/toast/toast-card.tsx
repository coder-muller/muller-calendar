import { IconX } from "@tabler/icons-react"
import { toast as sonner } from "sonner"

import { cn } from "@workspace/ui/lib/utils"

export type ToastKind = "default" | "success" | "warning" | "error"

export type ToastAction = { label: string; onClick: () => void }

/**
 * Every toast of the app. Sonner keeps the stack, the swipe and the timer;
 * this is only what a toast looks like: the kind's mark, the words, the
 * action as a full-height segment, and a close button pinned to the corner
 * whose ring counts the time left. An error is a `role="alert"` (announced
 * at once); the rest are polite `status` notices.
 */
export function ToastCard({
  id,
  kind,
  title,
  description,
  action,
  duration,
  stamp,
}: {
  id: string | number
  kind: ToastKind
  title: string
  description?: string | undefined
  action?: ToastAction | undefined
  /** The toast's time on screen, in ms. */
  duration: number
  /** Changes on every show, so an update restarts the ring. */
  stamp: number
}) {
  return (
    <div
      role={kind === "error" ? "alert" : "status"}
      aria-atomic="true"
      className={cn(
        "toast-card relative flex w-full items-stretch rounded-xl bg-popover text-popover-foreground",
        "shadow-[0_0_0_1px_oklch(0_0_0/0.06),0_1px_2px_oklch(0_0_0/0.06),0_10px_28px_-8px_oklch(0_0_0/0.18)]",
        "dark:shadow-[0_0_0_1px_oklch(1_0_0/0.1),0_10px_28px_-8px_oklch(0_0_0/0.6)]"
      )}
    >
      <div className="flex min-w-0 flex-1 items-center gap-2.5 px-3.5 py-3">
        <KindMark kind={kind} />
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="line-clamp-4 text-[13px] leading-snug font-medium [overflow-wrap:anywhere]">
            {title}
          </span>
          {description ? (
            <span className="line-clamp-4 text-xs leading-snug [overflow-wrap:anywhere] text-muted-foreground">
              {description}
            </span>
          ) : null}
        </div>
      </div>
      {action ? (
        <button
          type="button"
          onClick={() => {
            action.onClick()
            sonner.dismiss(id)
          }}
          className="group/action flex shrink-0 items-center justify-center rounded-r-xl border-l px-4 text-[13px] font-medium whitespace-nowrap transition-colors duration-150 outline-none hover:bg-muted/60 focus-visible:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset active:bg-muted"
        >
          <span className="transition-transform duration-150 ease-out-strong group-active/action:scale-[0.96]">
            {action.label}
          </span>
        </button>
      ) : null}
      <button
        type="button"
        aria-label="Fechar aviso"
        onClick={() => sonner.dismiss(id)}
        className={cn(
          "absolute -top-2 -right-2 grid size-6 place-items-center rounded-full bg-popover text-muted-foreground transition-[scale,color] duration-150 ease-out-strong outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.96] pointer-coarse:after:absolute pointer-coarse:after:-inset-2.5",
          "shadow-[0_0_0_1px_oklch(0_0_0/0.06),0_2px_6px_-1px_oklch(0_0_0/0.14)] dark:shadow-[0_0_0_1px_oklch(1_0_0/0.1),0_2px_6px_-1px_oklch(0_0_0/0.5)]"
        )}
      >
        <TimeRing key={stamp} duration={duration} />
        <IconX aria-hidden className="size-3.5" />
      </button>
    </div>
  )
}

/** The time left, drawn around the close button. */
function TimeRing({ duration }: { duration: number }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 28 28"
      className="pointer-events-none absolute inset-0 -rotate-90"
    >
      <circle
        cx="14"
        cy="14"
        r="13"
        pathLength={1}
        style={{ animationDuration: `${duration}ms` }}
        className="toast-timer fill-none stroke-foreground/30 [stroke-width:1.5] [stroke-dasharray:1] [stroke-linecap:round]"
      />
    </svg>
  )
}

function KindMark({ kind }: { kind: ToastKind }) {
  if (kind === "default") return null
  return (
    <span
      aria-hidden
      className={cn(
        "grid size-5 shrink-0 place-items-center rounded-full text-white",
        kind === "success" && "bg-emerald-600",
        kind === "warning" && "bg-amber-500",
        kind === "error" && "bg-destructive"
      )}
    >
      <svg
        viewBox="0 0 24 24"
        className="size-3 fill-none stroke-current [stroke-width:3.2] [stroke-linecap:round] [stroke-linejoin:round]"
      >
        {kind === "success" ? (
          <path
            d="M5 12.5l4.2 4.2L19 7"
            pathLength={1}
            className="toast-draw [stroke-dasharray:1]"
          />
        ) : (
          <>
            <path d="M12 6.5v7" />
            <circle
              cx="12"
              cy="17.5"
              r="1.7"
              className="fill-current stroke-none"
            />
          </>
        )}
      </svg>
    </span>
  )
}
