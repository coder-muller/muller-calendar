import { useId, type ReactNode } from "react"
import { AnimatePresence, m } from "motion/react"
import { IconChevronDown } from "@tabler/icons-react"

import { cn } from "@workspace/ui/lib/utils"

import { EASE_OUT_STRONG } from "@/lib/motion"

/**
 * One folding group of the calendar list. The header is a button (inside its
 * heading) that opens and closes the body; `action` sits beside it, never
 * inside. The body is the lead of the motion: height and opacity, 220ms open
 * and 180ms close. Rows ride along with no entrance of their own (the rows'
 * `AnimatePresence initial={false}` is mounted with the body).
 */
export function CalendarGroup({
  label,
  icon,
  count,
  collapsed,
  reduce,
  onToggle,
  action,
  listLabel,
  children,
}: {
  label: string
  icon?: ReactNode
  count: number
  collapsed: boolean
  reduce: boolean
  onToggle: () => void
  action?: ReactNode
  listLabel: string
  children: ReactNode
}) {
  const listId = useId()
  const hidden = reduce ? { opacity: 0 } : { opacity: 0, height: 0 }

  return (
    <div className="flex flex-col">
      <div className="flex h-8 items-center pointer-coarse:h-11">
        <h2 className="min-w-0 flex-1 text-xs font-medium">
          <button
            type="button"
            aria-expanded={!collapsed}
            aria-controls={collapsed ? undefined : listId}
            onClick={onToggle}
            className="flex h-8 w-full items-center gap-1.5 rounded-lg pr-1.5 pl-2 text-left text-muted-foreground transition-colors duration-150 outline-none select-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:h-11"
          >
            {icon}
            {label}
            <IconChevronDown
              aria-hidden
              className={cn(
                "size-3.5 shrink-0 opacity-70 transition-transform ease-[var(--ease-out-strong)] motion-reduce:transition-none",
                collapsed ? "-rotate-90 duration-[180ms]" : "duration-[220ms]"
              )}
            />
            {/* Pinned to the far end, so label and chevron never move when
                the count fades in or out. */}
            <AnimatePresence initial={false}>
              {collapsed ? (
                <m.span
                  key="count"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.15 }}
                  className="ml-auto font-normal text-muted-foreground/70 tabular-nums"
                >
                  {count}
                </m.span>
              ) : null}
            </AnimatePresence>
          </button>
        </h2>
        {action}
      </div>

      <AnimatePresence initial={false}>
        {collapsed ? null : (
          <m.div
            key="body"
            id={listId}
            initial={hidden}
            animate={{
              opacity: 1,
              ...(reduce ? {} : { height: "auto" }),
              transition: { duration: 0.22, ease: EASE_OUT_STRONG },
            }}
            exit={{
              ...hidden,
              // Reduced motion: no height to animate, so leave at once
              // instead of holding the space through a fade.
              transition: {
                duration: reduce ? 0 : 0.18,
                ease: EASE_OUT_STRONG,
              },
            }}
            // Focus rings of the rows need room inside the clip.
            className="-mx-1 overflow-hidden px-1"
          >
            <ul aria-label={listLabel} className="relative flex flex-col">
              {children}
            </ul>
          </m.div>
        )}
      </AnimatePresence>
    </div>
  )
}
