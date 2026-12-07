import { LazyMotion, domAnimation } from "motion/react"

import { Bento } from "./bento"
import { Devices } from "./devices"
import { LandingCta } from "./landing-cta"
import { LandingHero } from "./landing-hero"
import { LandingNav } from "./landing-nav"

/**
 * The guest home, four beats with four different shapes: the hero with the
 * week playing a scene, the features as a bento of small films, the desktop
 * and the phone in sync, and one closing call to action. Scoped LazyMotion
 * keeps the animation features out of the rest of the app's bundle.
 */
export function LandingPage() {
  return (
    <LazyMotion features={domAnimation} strict>
      <div className="min-h-dvh overflow-x-clip bg-background text-foreground">
        <LandingNav />
        <main>
          <LandingHero />
          <Bento />
          <Devices />
          <LandingCta />
        </main>
      </div>
    </LazyMotion>
  )
}
