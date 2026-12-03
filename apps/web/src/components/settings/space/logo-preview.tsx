import { AnimatePresence, m, useReducedMotion } from "motion/react"

import { cn } from "@workspace/ui/lib/utils"

import { SpaceLogo } from "@/components/spaces/space-logo"
import { EASE_OUT_STRONG } from "@/lib/motion"

/**
 * The logo as it will look. `drawKey` changes only on "Sortear logo": the old logo
 * stays underneath while the new one fades in over it (opacity only, 220ms),
 * so the draw reads as one image turning into another. Typing in the URL
 * field swaps the image in place, without any motion.
 */
export function LogoPreview({
  name,
  logo,
  drawKey,
  size = "xl",
}: {
  name: string
  logo: string | null
  drawKey: number
  /** "lg" sits in a settings row; "xl" leads a form. */
  size?: "lg" | "xl"
}) {
  const reduce = useReducedMotion() ?? false

  return (
    <div
      className={cn("relative shrink-0", size === "xl" ? "size-14" : "size-10")}
    >
      <AnimatePresence initial={false}>
        <m.div
          key={drawKey}
          className="absolute inset-0"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{
            duration: reduce ? 0.12 : 0.22,
            ease: EASE_OUT_STRONG,
          }}
        >
          <SpaceLogo name={name} logo={logo} size={size} />
        </m.div>
      </AnimatePresence>
    </div>
  )
}
