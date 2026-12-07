import { LazyMotion, domAnimation } from "motion/react"

import { LandingCta } from "./landing-cta"
import { LandingHero } from "./landing-hero"
import { LandingNav } from "./landing-nav"

/**
 * The guest home, kept to two beats: the hero with the product window, then
 * one closing call to action. Scoped LazyMotion keeps the animation features
 * out of the rest of the app's bundle.
 */
export function LandingPage() {
  return (
    <LazyMotion features={domAnimation} strict>
      <div className="min-h-dvh overflow-x-clip bg-background text-foreground">
        <LandingNav />
        <main>
          <LandingHero />
          <LandingCta />
        </main>
      </div>
    </LazyMotion>
  )
}
