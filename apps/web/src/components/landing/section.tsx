import type { ReactNode } from "react"

import { cn } from "@workspace/ui/lib/utils"

/**
 * One chapter of the page: a heading, a line of context and the demo. No
 * entrance of its own: the demos move when the visitor uses them, so the
 * page never makes anyone wait for it to finish performing.
 */
export function Section({
  id,
  title,
  body,
  align = "split",
  children,
}: {
  id: string
  title: string
  body: ReactNode
  /** "split": heading and text side by side; "center": stacked, centred. */
  align?: "split" | "center"
  children: ReactNode
}) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className="scroll-mt-20 px-[max(1rem,env(safe-area-inset-left))] py-20 pr-[max(1rem,env(safe-area-inset-right))] sm:py-28"
    >
      <div className="mx-auto max-w-[1080px]">
        <header
          className={cn(
            align === "center"
              ? "mx-auto flex max-w-[38rem] flex-col items-center gap-4 text-center"
              : "grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)] md:items-end md:gap-12"
          )}
        >
          <h2
            id={`${id}-title`}
            className="font-display text-[clamp(2rem,4.6vw,3.25rem)] leading-[1.06] font-semibold tracking-[-0.025em] text-balance [overflow-wrap:anywhere]"
          >
            {title}
          </h2>
          <p className="max-w-[30rem] text-base leading-relaxed text-pretty text-muted-foreground sm:text-[17px]">
            {body}
          </p>
        </header>
        <div className="mt-10 sm:mt-14">{children}</div>
      </div>
    </section>
  )
}

/** The demos' shared frame: a white card lifted off the page. */
export const DEMO_CARD =
  "rounded-[16px] border border-border bg-card text-card-foreground shadow-[0_1px_2px_rgb(0_0_0/0.04),0_8px_24px_-8px_rgb(0_0_0/0.08),0_32px_64px_-24px_rgb(0_0_0/0.12)]"
