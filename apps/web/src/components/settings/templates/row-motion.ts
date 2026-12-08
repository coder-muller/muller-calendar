import type { Variants } from "motion/react"

import { EASE_OUT_STRONG } from "@/lib/motion"

/**
 * A row that arrives grows in height and fades in, 180ms ease-out, while the
 * rows below make room; one that leaves fades (and shrinks 2%) in 160ms while
 * it is taken out of the flow (`AnimatePresence mode="popLayout"`) and its
 * siblings slide into the gap. `custom` is `true` while the search filters the
 * list, where rows must vanish at once. Reduced motion: opacity only.
 */
export function templateRowVariants(reduce: boolean): Variants {
  return {
    hidden: reduce ? { opacity: 0 } : { opacity: 0, height: 0 },
    show: {
      opacity: 1,
      height: "auto",
      transition: { duration: 0.18, ease: "easeOut" },
    },
    exit: (instant: boolean) =>
      instant
        ? { opacity: 0, transition: { duration: 0 } }
        : {
            opacity: 0,
            ...(reduce ? {} : { scale: 0.98 }),
            transition: { duration: 0.16, ease: EASE_OUT_STRONG },
          },
  }
}
