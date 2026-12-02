import { AnimatePresence, m, useReducedMotion } from "motion/react"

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
}: {
  name: string
  logo: string | null
  drawKey: number
}) {
  const reduce = useReducedMotion() ?? false

  return (
    <div className="relative size-14 shrink-0">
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
          <SpaceLogo name={name} logo={logo} size="xl" />
        </m.div>
      </AnimatePresence>
    </div>
  )
}
