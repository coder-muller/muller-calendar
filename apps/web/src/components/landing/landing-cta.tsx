import { Link } from "@tanstack/react-router"
import { m, useReducedMotion } from "motion/react"

import { StartButton } from "@/components/start-button"
import { EASE_OUT_STRONG } from "@/lib/motion"

/**
 * Closing call to action. The whole block enters as one fade + rise when it
 * scrolls into view, with no child stagger: it is a single beat, not a list.
 */
export function LandingCta() {
  const reduce = useReducedMotion() ?? false

  return (
    <section className="border-t border-border px-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))]">
      <m.div
        initial={{ opacity: 0, y: reduce ? 0 : 16 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, margin: "-80px" }}
        transition={{
          duration: reduce ? 0.15 : 0.6,
          ease: EASE_OUT_STRONG,
        }}
        className="mx-auto flex max-w-[40rem] flex-col items-center py-24 text-center sm:py-32"
      >
        <h2 className="font-display text-[clamp(2rem,5vw,3rem)] leading-[1.08] font-semibold tracking-[-0.02em] text-balance [overflow-wrap:anywhere]">
          Comece a organizar a agenda hoje.
        </h2>
        <p className="mt-4 max-w-[28rem] text-base text-pretty text-muted-foreground">
          Crie o espaço da sua equipe e convide quem faz parte dele.
        </p>
        <StartButton
          className="mt-8 min-h-11"
          nativeButton={false}
          render={<Link to="/sign-in" />}
        />
      </m.div>
    </section>
  )
}
